import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { oneToOnePrivateNotes } from "@/db/schema";

/** Saves the author's own private note on a meeting (one per author and meeting). */
export async function saveOwnPrivateNote(meetingId: number, authorId: number, body: string): Promise<void> {
  await db
    .insert(oneToOnePrivateNotes)
    .values({ meetingId, authorId, body })
    .onDuplicateKeyUpdate({ set: { body, updatedAt: new Date() } });
}

/**
 * Deletes the author's own private note on a meeting (nothing happens when there is none).
 */
export async function deleteOwnPrivateNote(meetingId: number, authorId: number): Promise<void> {
  await db.delete(oneToOnePrivateNotes).where(and(eq(oneToOnePrivateNotes.meetingId, meetingId), eq(oneToOnePrivateNotes.authorId, authorId)));
}
