/**
 * Drops the body of a response that will not be used (an answer to a search that a newer one replaced). A body nobody reads
 * keeps the request open as far as the browser's network activity goes, so a page never becomes "idle".
 */
export async function discardBody(...responses: Array<Response | null | undefined>): Promise<void> {
  await Promise.all(responses.map((r) => r?.body?.cancel().catch(() => {})));
}
