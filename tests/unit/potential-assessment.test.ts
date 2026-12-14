import { describe, expect, it } from "vitest";
import { MAX_ASSESSMENT_BYTES, checkAssessmentFile, cleanFileName, sniffKind } from "@/lib/potential-assessment";
import { docBytes, docxBytes, oleOtherBytes, pdfBytes, pngBytes } from "../fixtures/documents";

describe("potential assessment file", () => {
  it("recognises PDF, .doc and .docx by their content", () => {
    expect(sniffKind(pdfBytes())).toBe("pdf");
    expect(sniffKind(docBytes())).toBe("doc");
    expect(sniffKind(docxBytes())).toBe("docx");
  });

  it("refuses everything else, whatever the name says", () => {
    expect(sniffKind(pngBytes())).toBeNull();
    expect(sniffKind(oleOtherBytes())).toBeNull(); // an Excel file has the same header as a .doc
    expect(sniffKind(Buffer.from("<script>alert(1)</script>"))).toBeNull();
    expect(sniffKind(Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]))).toBeNull(); // a zip that is not Word
    expect("problem" in checkAssessmentFile("valutazione.pdf", pngBytes())).toBe(true);
  });

  it("wants the extension to agree with the content", () => {
    expect(checkAssessmentFile("v.pdf", pdfBytes())).toMatchObject({ kind: "pdf", mimeType: "application/pdf" });
    expect(checkAssessmentFile("v.DOC", docBytes())).toMatchObject({ kind: "doc", fileName: "v.doc" });
    expect(checkAssessmentFile("v.docx", docxBytes())).toMatchObject({ kind: "docx" });
    expect(checkAssessmentFile("v.docx", pdfBytes())).toEqual({ problem: "file_type_not_allowed" });
    expect(checkAssessmentFile("v.exe", pdfBytes())).toEqual({ problem: "file_type_not_allowed" });
    expect(checkAssessmentFile("v", pdfBytes())).toEqual({ problem: "file_type_not_allowed" });
  });

  it("refuses an empty file and one over the limit", () => {
    expect(checkAssessmentFile("v.pdf", Buffer.alloc(0))).toEqual({ problem: "file_empty" });
    expect(checkAssessmentFile("v.pdf", pdfBytes(MAX_ASSESSMENT_BYTES))).toEqual({ problem: "file_too_large" });
  });

  it("cleans the stored name: no path, no odd characters, the right extension", () => {
    expect(cleanFileName("C:\\Users\\x\\Valutazione 2026.PDF", "pdf")).toBe("Valutazione 2026.pdf");
    expect(cleanFileName("../../etc/passwd.pdf", "pdf")).toBe("passwd.pdf");
    expect(cleanFileName('a"b<c>.docx', "docx")).toBe("abc.docx");
    expect(cleanFileName(".pdf", "pdf")).toBe("valutazione-potenziale.pdf");
    expect(cleanFileName("x".repeat(400) + ".doc", "doc").length).toBeLessThanOrEqual(194);
  });
});
