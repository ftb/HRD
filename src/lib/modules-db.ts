// The optional modules (1:1 meetings, recognitions) in the database: reading the switches and refusing a module that is off. The names and the pure rules are in modules.ts.
import { NextResponse } from "next/server";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { systemSettings } from "@/db/schema";
import { MODULE_KEYS, modulesFromSettings, type ModuleName, type Modules } from "@/lib/modules";

/** Which optional modules are on. Off when the setting is missing. */
export async function readModules(): Promise<Modules> {
  const rows = await db.select().from(systemSettings).where(inArray(systemSettings.key, Object.values(MODULE_KEYS)));
  return modulesFromSettings(Object.fromEntries(rows.map((r) => [r.key, r.value])));
}

/** The answer of every endpoint of a module that is switched off. */
export function moduleOff(): NextResponse {
  return NextResponse.json({ error: "This section is not enabled.", code: "module_disabled" }, { status: 403 });
}

/** null when the module is on, otherwise the response to send. */
export async function requireModule(name: ModuleName): Promise<NextResponse | null> {
  return (await readModules())[name] ? null : moduleOff();
}
