import readXlsxFile from "read-excel-file/universal-single-thread";
import { unzipSync } from "fflate";

/**
 * Thrown when the file is not a usable .xlsx (not a zip, unreadable, or too large once unpacked).
 */
export class InvalidWorkbookError extends Error {}

/** An .xlsx is a zip: refuse one that would inflate to far more than a catalog can need (a "zip bomb"). */
const MAX_UNPACKED_BYTES = 40 * 1024 * 1024;

function assertReasonableArchive(bytes: Uint8Array) {
  // "PK" is the signature of every zip file.
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new InvalidWorkbookError("Not an .xlsx file");
  let total = 0;
  try {
    // The filter sees each entry's declared size and returns false, so nothing is actually inflated here.
    unzipSync(bytes, {
      filter: (entry) => {
        total += entry.originalSize;
        if (total > MAX_UNPACKED_BYTES) throw new InvalidWorkbookError("The workbook is too large once unpacked");
        return false;
      },
    });
  } catch (error) {
    if (error instanceof InvalidWorkbookError) throw error;
    throw new InvalidWorkbookError("Not a valid .xlsx file");
  }
}

/** The cells of the first sheet of an .xlsx file (row 0 = the title row). Throws InvalidWorkbookError for anything else. */
export async function readFirstSheet(file: ArrayBuffer | Uint8Array): Promise<unknown[][]> {
  const bytes = file instanceof Uint8Array ? file : new Uint8Array(file);
  assertReasonableArchive(bytes);
  try {
    const sheets = await readXlsxFile(bytes);
    return (sheets[0]?.data as unknown[][] | undefined) ?? [];
  } catch (error) {
    throw new InvalidWorkbookError(error instanceof Error ? error.message : "Unreadable workbook");
  }
}
