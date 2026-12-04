import { describe, expect, it } from "vitest";
import { is } from "drizzle-orm";
import { getTableConfig, MySqlTable } from "drizzle-orm/mysql-core";
import * as schema from "@/db/schema";
import { SEED_WIPE_TABLES } from "@/lib/seed-data";

describe("seed wipe list", () => {
  const schemaTables = (Object.values(schema) as unknown[])
    .filter((v): v is MySqlTable => is(v, MySqlTable))
    .map((t) => getTableConfig(t).name);

  it("covers every table of the schema, so a reseed never leaves rows pointing at wiped ones", () => {
    expect([...SEED_WIPE_TABLES].sort()).toEqual([...schemaTables].sort());
  });

  it("has no table twice", () => {
    expect(new Set(SEED_WIPE_TABLES).size).toBe(SEED_WIPE_TABLES.length);
  });
});
