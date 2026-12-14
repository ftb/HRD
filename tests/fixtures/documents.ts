// Small stand-ins for real documents: they have the bytes the app looks at (the file signature) and nothing more.

export const pdfBytes = (size = 2000) =>
  Buffer.concat([Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n"), Buffer.alloc(size, 0x20), Buffer.from("\n%%EOF\n")]);

/** An old Word file (.doc): an OLE container that has a "WordDocument" stream. */
export const docBytes = (size = 2000) =>
  Buffer.concat([
    Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
    Buffer.alloc(512, 0),
    Buffer.from("WordDocument", "utf16le"),
    Buffer.alloc(size, 0),
  ]);

/** A Word file (.docx): a zip archive with word/document.xml. */
export const docxBytes = (size = 2000) =>
  Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x03, 0x04]),
    Buffer.from("[Content_Types].xml"),
    Buffer.alloc(size, 0),
    Buffer.from("word/document.xml"),
  ]);

/** An Excel-like OLE container (same header as .doc, no Word stream). */
export const oleOtherBytes = () => Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(900, 0), Buffer.from("Workbook", "utf16le")]);

export const pngBytes = () => Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
