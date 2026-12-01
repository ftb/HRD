import { eq } from "drizzle-orm";
import type { AnyMySqlTable, MySqlColumn } from "drizzle-orm/mysql-core";
import { db } from "@/db";

// MariaDB has no INSERT/UPDATE ... RETURNING in Drizzle, so these helpers write and then re-read the row by id.

type TableWithId = AnyMySqlTable & { id: MySqlColumn };

/** Inserts one row and returns it as stored (with generated id and defaults). */
export async function insertReturning<T extends TableWithId>(
  table: T,
  values: T["$inferInsert"]
): Promise<T["$inferSelect"]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [{ id }] = (await (db.insert(table).values(values) as any).$returningId()) as { id: number }[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [row] = await (db.select().from(table as any).where(eq(table.id, id)) as any);
  return row;
}

/** Updates the row with the given id and returns it, or undefined when no such row exists. */
export async function updateReturning<T extends TableWithId>(
  table: T,
  id: number,
  values: Partial<T["$inferInsert"]>
): Promise<T["$inferSelect"] | undefined> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (db.update(table).set(values as any) as any).where(eq(table.id, id));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [row] = await (db.select().from(table as any).where(eq(table.id, id)) as any);
  return row;
}
