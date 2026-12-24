import { eq } from "drizzle-orm";
import type { AnyMySqlTable, MySqlColumn } from "drizzle-orm/mysql-core";
import { db } from "@/db";

/**
 * Write helpers for tables with an integer `id`.
 * MariaDB has no INSERT/UPDATE ... RETURNING in Drizzle, so these helpers write and then re-read the row by id
 * (two statements, not one transaction: a concurrent change in between shows in the returned row).
 */

type TableWithId = AnyMySqlTable & { id: MySqlColumn };

/** Inserts one row and returns it as stored (with generated id and defaults). */
export async function insertReturning<T extends TableWithId>(
  table: T,
  values: T["$inferInsert"]
): Promise<T["$inferSelect"]> {
  const [{ id }] = (await (db.insert(table).values(values) as any).$returningId()) as { id: number }[];
  const [row] = await (db.select().from(table as any).where(eq(table.id, id)) as any);
  return row;
}

/** Updates the row with the given id and returns it, or undefined when no such row exists. */
export async function updateReturning<T extends TableWithId>(
  table: T,
  id: number,
  values: Partial<T["$inferInsert"]>
): Promise<T["$inferSelect"] | undefined> {
  await (db.update(table).set(values as any) as any).where(eq(table.id, id));
  const [row] = await (db.select().from(table as any).where(eq(table.id, id)) as any);
  return row;
}
