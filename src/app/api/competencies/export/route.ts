import { NextRequest } from "next/server";
import { exportCatalog } from "@/lib/catalog-routes";

export const GET = (req: NextRequest) => exportCatalog(req, "competencies");
