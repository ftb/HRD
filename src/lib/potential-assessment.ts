/**
 * The potential assessment ("valutazione del potenziale"): one document per person, PDF or Word, kept in the database.
 * What the browser says about the file (its type, its name) is not trusted: the kind is decided from the content and
 * has to agree with the extension.
 */
export const MAX_ASSESSMENT_BYTES = 5 * 1024 * 1024;
/** Accepted extensions, for the file picker and the messages. */
export const ASSESSMENT_ACCEPT = ".pdf,.doc,.docx";

/**
 * The document kinds accepted for the potential assessment.
 */
export type AssessmentKind = "pdf" | "doc" | "docx";

/**
 * The MIME type each kind is stored and served with.
 */
export const ASSESSMENT_MIME: Record<AssessmentKind, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

/**
 * What can be wrong with an uploaded assessment file (the `code` of a 400 answer).
 */
export type AssessmentProblem = "file_missing" | "file_empty" | "file_too_large" | "file_type_not_allowed";

/**
 * The message of each AssessmentProblem, as returned by the API.
 */
export const ASSESSMENT_PROBLEM_MESSAGES: Record<AssessmentProblem, string> = {
  file_missing: "Attach a file in the field \"file\".",
  file_empty: "The file is empty.",
  file_too_large: "The file is larger than 5 MB.",
  file_type_not_allowed: "Only PDF and Word documents (.pdf, .doc, .docx) are accepted.",
};

const OLE_HEADER = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const ZIP_HEADER = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
// "WordDocument" in UTF-16: the stream every .doc has in its OLE directory (a .xls or .ppt has other streams).
const WORD_STREAM = Buffer.from("WordDocument", "utf16le");

/** The kind of document the bytes really are, or null when they are none of the three. */
export function sniffKind(content: Buffer): AssessmentKind | null {
  if (content.subarray(0, 1024).includes("%PDF-")) return "pdf";
  if (content.subarray(0, 8).equals(OLE_HEADER) && content.includes(WORD_STREAM)) return "doc";
  if (content.subarray(0, 4).equals(ZIP_HEADER) && content.includes("word/document.xml")) return "docx";
  return null;
}

/** The part after the last dot, lower case ("Report.PDF" → "pdf"), or "". */
function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot < 0 ? "" : fileName.slice(dot + 1).trim().toLowerCase();
}

/** A name that is safe to store and to put in a header: no path, no control characters, at most 200 characters. */
export function cleanFileName(raw: string, kind: AssessmentKind): string {
  const base = raw.split(/[\\/]/).pop() ?? "";
  const cleaned = base.replace(/[\u0000-\u001f\u007f"<>:|?*]/g, "").trim();
  const withoutExt = extensionOf(cleaned) === kind ? cleaned.slice(0, cleaned.length - kind.length - 1) : cleaned;
  const stem = withoutExt.replace(/\.+$/, "").trim().slice(0, 190) || "valutazione-potenziale";
  return `${stem}.${kind}`;
}

/**
 * Checks an upload: not empty, within MAX_ASSESSMENT_BYTES, a real PDF / .doc / .docx by content whose extension agrees. Returns the kind, MIME type and a cleaned file name, or the problem.
 */
export function checkAssessmentFile(
  fileName: string,
  content: Buffer
): { problem: AssessmentProblem } | { kind: AssessmentKind; mimeType: string; fileName: string } {
  if (content.length === 0) return { problem: "file_empty" };
  if (content.length > MAX_ASSESSMENT_BYTES) return { problem: "file_too_large" };
  const kind = sniffKind(content);
  if (!kind || extensionOf(fileName) !== kind) return { problem: "file_type_not_allowed" };
  return { kind, mimeType: ASSESSMENT_MIME[kind], fileName: cleanFileName(fileName, kind) };
}
