import { NextRequest } from "next/server";
import { exportCatalog } from "@/lib/catalog-routes";

/**
 * GET /api/competencies/export — downloads the competency catalog as an Excel file (see exportCatalog in catalog-routes.ts).
 *
 * Access: administrators, HR and HR Development (requirePrivileged); others get 403.
 * Query: `lang` — the language of the headers (en, it, es, fr, de; English when absent or unknown);
 * `template=1` — an empty template with the titles only, without the status columns.
 * Effects: audit `competency.export` with the number of rows (not for the template).
 * Returns: 200, the .xlsx file as an attachment, never cached.
 * Errors: 401 not signed in; 403 not privileged; 500 unexpected failure.
 */
export const GET = (req: NextRequest) => exportCatalog(req, "competencies");
