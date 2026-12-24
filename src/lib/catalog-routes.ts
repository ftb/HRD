import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { competencies, trainingCourses } from "@/db/schema";
import { auditFromRequest } from "@/lib/audit";
import { requirePrivileged } from "@/lib/auth-check";
import {
  buildCatalogWorkbook,
  CatalogKind,
  exportFilename,
  ImportItem,
  isSupportedLocale,
  MAX_IMPORT_BYTES,
  parseCatalogSheet,
  planCatalogImport,
} from "@/lib/catalog-excel";
import { logger } from "@/lib/logger";
import { InvalidWorkbookError, readFirstSheet } from "@/lib/xlsx-reader";
import { XLSX_CONTENT_TYPE } from "@/lib/xlsx-writer";

/** Shared by the export/import routes of the competency catalog and the course catalog. */

// The table of each catalog the Excel routes work on.
const TABLES = { competencies, courses: trainingCourses } as const;
// How each catalog is named in the audit log: the entity, and the prefix of its actions (`competency.export`, `course.import`).
const AUDIT = {
  competencies: { entity: "competency", prefix: "competency" },
  courses: { entity: "course", prefix: "course" },
} as const;

// Every row of a catalog in the order of the export; `runner` is the transaction when the import plans inside one.
async function loadAll(kind: CatalogKind, runner: Pick<typeof db, "select"> = db) {
  return kind === "competencies"
    ? runner.select().from(competencies).orderBy(asc(competencies.category), asc(competencies.name))
    : runner.select().from(trainingCourses).orderBy(asc(trainingCourses.title));
}

/** GET .../export?lang=it (the whole catalog) or ?template=1 (titles only). Administrators and HR. */
export async function exportCatalog(req: NextRequest, kind: CatalogKind): Promise<NextResponse> {
  try {
    const auth = await requirePrivileged(req);
    if ("response" in auth) return auth.response;

    const params = new URL(req.url).searchParams;
    const lang = params.get("lang");
    const locale = isSupportedLocale(lang) ? lang : "en";
    const template = params.get("template") === "1";

    const rows = template ? [] : await loadAll(kind);
    const bytes = buildCatalogWorkbook(kind, locale, rows, !template);
    if (!template) await auditFromRequest(req, `${AUDIT[kind].prefix}.export`, AUDIT[kind].entity, null, { count: rows.length });

    const filename = template ? exportFilename(kind, locale).replace(/-\d{4}-\d{2}-\d{2}/, "-template") : exportFilename(kind, locale);
    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type": XLSX_CONTENT_TYPE,
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error: unknown) {
    logger.error(`Error exporting ${kind}`, error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

// Most rows and most errors listed in the answer of an import preview (the counts always cover everything).
const PREVIEW_ITEMS = 300;
const PREVIEW_ERRORS = 200;

// A planned row as the preview shows it: file row, create / update / unchanged, label, and the fields that change.
const describe = (item: ImportItem) => ({ row: item.row, action: item.action, label: item.label, changed: Object.keys(item.data) });

/**
 * POST .../import (multipart, field "file"). Without apply=1 it only checks the file and says what would happen;
 * with apply=1 it does it, all or nothing: a file with any problem changes nothing (422). Administrators and HR.
 */
export async function importCatalog(req: NextRequest, kind: CatalogKind): Promise<NextResponse> {
  try {
    const auth = await requirePrivileged(req);
    if ("response" in auth) return auth.response;

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return NextResponse.json({ error: "file_required" }, { status: 400 });
    }
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "file_required" }, { status: 400 });
    if (file.size > MAX_IMPORT_BYTES) return NextResponse.json({ error: "file_too_large" }, { status: 413 });
    const apply = new URL(req.url).searchParams.get("apply") === "1";

    let cells: unknown[][];
    try {
      cells = await readFirstSheet(new Uint8Array(await file.arrayBuffer()));
    } catch (error) {
      if (error instanceof InvalidWorkbookError) return NextResponse.json({ error: "invalid_file" }, { status: 400 });
      throw error;
    }
    const parsed = parseCatalogSheet(kind, cells);
    const table = TABLES[kind];

    if (!apply) {
      const plan = planCatalogImport(kind, parsed, await loadAll(kind));
      return NextResponse.json({
        summary: plan.summary,
        items: plan.items.slice(0, PREVIEW_ITEMS).map(describe),
        itemsTruncated: plan.items.length > PREVIEW_ITEMS,
        errors: plan.errors.slice(0, PREVIEW_ERRORS),
        errorCount: plan.errors.length,
        canImport: plan.errors.length === 0 && plan.summary.create + plan.summary.update > 0,
      });
    }

    // Plan again against the data as it is inside the transaction, so a change made since the preview is honoured.
    const outcome = await db.transaction(async (tx) => {
      const plan = planCatalogImport(kind, parsed, await loadAll(kind, tx));
      if (plan.errors.length > 0) return { plan, applied: false };
      const creates = plan.items.filter((i) => i.action === "create");
      for (let i = 0; i < creates.length; i += 200) {
        await tx.insert(table).values(creates.slice(i, i + 200).map((c) => c.data) as never);
      }
      for (const item of plan.items.filter((i) => i.action === "update")) {
        await tx
          .update(table)
          .set({ ...item.data, updatedAt: new Date() } as never)
          .where(eqId(table, item.id!));
      }
      return { plan, applied: true };
    });

    if (!outcome.applied) {
      return NextResponse.json(
        { error: "validation_failed", errors: outcome.plan.errors.slice(0, PREVIEW_ERRORS), errorCount: outcome.plan.errors.length, summary: outcome.plan.summary },
        { status: 422 }
      );
    }
    const { create, update, unchanged } = outcome.plan.summary;
    await auditFromRequest(req, `${AUDIT[kind].prefix}.import`, AUDIT[kind].entity, null, { created: create, updated: update, unchanged });
    return NextResponse.json({ applied: true, summary: outcome.plan.summary });
  } catch (error: unknown) {
    logger.error(`Error importing ${kind}`, error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

// `id = ...` for either catalog table (the two tables have different types, so the comparison is built here).
function eqId(table: (typeof TABLES)[CatalogKind], id: number) {
  return eq(table.id, id);
}
