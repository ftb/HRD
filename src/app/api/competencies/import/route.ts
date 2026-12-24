import { NextRequest } from "next/server";
import { importCatalog } from "@/lib/catalog-routes";

/**
 * POST /api/competencies/import — imports the competency catalog from an Excel file (see importCatalog in catalog-routes.ts).
 *
 * Access: administrators, HR and HR Development (requirePrivileged); others get 403.
 * Query / Body: multipart form with the field `file` (.xlsx, up to MAX_IMPORT_BYTES); `apply=1` applies the file,
 * otherwise it is only checked.
 * Effects: with `apply=1`, in one transaction, creates and updates the items (all or nothing); audit `competency.import`.
 * Returns: 200, the preview `{ summary, items, itemsTruncated, errors, errorCount, canImport }`, or with
 * `apply=1` `{ applied: true, summary }`.
 * Errors: 400 `file_required` or `invalid_file`; 403 not privileged; 413 `file_too_large`; 422 `validation_failed`
 * when the file has problems (nothing is changed); 500 unexpected failure.
 */
export const POST = (req: NextRequest) => importCatalog(req, "competencies");
