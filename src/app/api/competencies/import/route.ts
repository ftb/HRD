import { NextRequest } from "next/server";
import { importCatalog } from "@/lib/catalog-routes";

export const POST = (req: NextRequest) => importCatalog(req, "competencies");
