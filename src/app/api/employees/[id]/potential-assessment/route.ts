import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { employees, potentialAssessments } from "@/db/schema";
import { isPrivilegedRole, requireSession } from "@/lib/auth-check";
import { canSeeSensitive } from "@/lib/employee-fields";
import { recordAudit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import {
  ASSESSMENT_PROBLEM_MESSAGES,
  MAX_ASSESSMENT_BYTES,
  checkAssessmentFile,
} from "@/lib/potential-assessment";

/**
 * The potential assessment of one person: a single PDF or Word document.
 *  - GET (?info=1 for the details only): the person, their manager, HR and administrators.
 *  - POST (multipart, field "file") and DELETE: the person themselves, HR and administrators.
 * Like the rest of the profile, a caller who is none of those gets 403 (so ids cannot be probed).
 */
type Ctx = { params: Promise<{ id: string }> };

const details = {
  fileName: potentialAssessments.fileName,
  mimeType: potentialAssessments.mimeType,
  size: potentialAssessments.size,
  uploadedAt: potentialAssessments.uploadedAt,
  uploadedBy: potentialAssessments.uploadedBy,
};

async function parseId(context: Ctx): Promise<number | null> {
  const { id } = await context.params;
  const n = Number(id);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function problem(code: keyof typeof ASSESSMENT_PROBLEM_MESSAGES, status: number) {
  return NextResponse.json({ error: ASSESSMENT_PROBLEM_MESSAGES[code], code }, { status });
}

export async function GET(req: NextRequest, context: Ctx) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const employeeId = await parseId(context);
    if (employeeId === null) return NextResponse.json({ error: "Invalid employee id" }, { status: 400 });

    const [emp] = await db
      .select({ id: employees.id, managerId: employees.managerId })
      .from(employees)
      .where(eq(employees.id, employeeId));
    if (!emp) return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    if (!canSeeSensitive(auth.session, emp)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    if (new URL(req.url).searchParams.get("info")) {
      const [row] = await db.select(details).from(potentialAssessments).where(eq(potentialAssessments.employeeId, employeeId));
      return NextResponse.json({ file: row ? { ...row, uploadedAt: row.uploadedAt.toISOString() } : null });
    }

    const [file] = await db.select().from(potentialAssessments).where(eq(potentialAssessments.employeeId, employeeId));
    if (!file) return NextResponse.json({ error: "No potential assessment attached" }, { status: 404 });

    const asciiName = file.fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
    return new NextResponse(new Uint8Array(file.content), {
      headers: {
        "Content-Type": file.mimeType,
        "Content-Length": String(file.content.length),
        // Always a download, never shown inside the page.
        "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    logger.error("Error reading potential assessment", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest, context: Ctx) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const { session } = auth;
    const employeeId = await parseId(context);
    if (employeeId === null) return NextResponse.json({ error: "Invalid employee id" }, { status: 400 });
    if (!isPrivilegedRole(session.role) && session.uid !== employeeId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Refuse an obviously oversized body before reading it (the form adds a little to the file itself).
    const declared = Number(req.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_ASSESSMENT_BYTES + 64 * 1024) return problem("file_too_large", 413);

    const [emp] = await db.select({ id: employees.id }).from(employees).where(eq(employees.id, employeeId));
    if (!emp) return NextResponse.json({ error: "Employee not found" }, { status: 404 });

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return problem("file_missing", 400);
    }
    const file = form.get("file");
    if (!(file instanceof File)) return problem("file_missing", 400);
    if (file.size > MAX_ASSESSMENT_BYTES) return problem("file_too_large", 413);

    const content = Buffer.from(await file.arrayBuffer());
    const checked = checkAssessmentFile(file.name, content);
    if ("problem" in checked) return problem(checked.problem, checked.problem === "file_too_large" ? 413 : 400);

    const values = {
      employeeId,
      fileName: checked.fileName,
      mimeType: checked.mimeType,
      size: content.length,
      content,
      uploadedBy: session.uid,
      uploadedAt: new Date(),
    };
    await db.insert(potentialAssessments).values(values).onDuplicateKeyUpdate({
      set: {
        fileName: values.fileName,
        mimeType: values.mimeType,
        size: values.size,
        content: values.content,
        uploadedBy: values.uploadedBy,
        uploadedAt: values.uploadedAt,
      },
    });

    await recordAudit(session, "potential_assessment.upload", "employee", employeeId, {
      fileName: checked.fileName,
      size: content.length,
    });
    return NextResponse.json({
      file: {
        fileName: values.fileName,
        mimeType: values.mimeType,
        size: values.size,
        uploadedAt: values.uploadedAt.toISOString(),
        uploadedBy: values.uploadedBy,
      },
    });
  } catch (error) {
    logger.error("Error saving potential assessment", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, context: Ctx) {
  try {
    const auth = await requireSession(req);
    if ("response" in auth) return auth.response;
    const { session } = auth;
    const employeeId = await parseId(context);
    if (employeeId === null) return NextResponse.json({ error: "Invalid employee id" }, { status: 400 });
    if (!isPrivilegedRole(session.role) && session.uid !== employeeId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const [row] = await db.select(details).from(potentialAssessments).where(eq(potentialAssessments.employeeId, employeeId));
    if (!row) return NextResponse.json({ error: "No potential assessment attached" }, { status: 404 });

    await db.delete(potentialAssessments).where(eq(potentialAssessments.employeeId, employeeId));
    await recordAudit(session, "potential_assessment.delete", "employee", employeeId, { fileName: row.fileName });
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error("Error removing potential assessment", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
