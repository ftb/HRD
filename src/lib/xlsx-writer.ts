import { strToU8, zipSync } from "fflate";

/**
 * Minimal .xlsx writer: one or more sheets of text and numbers, a styled header row, column widths, a frozen
 * header, a filter, and drop-down lists on columns. Enough for the import/export of the catalogs, with no
 * dependency beyond the zip library.
 */

/**
 * A cell: text, number or empty.
 */
export type XlsxCell = string | number | null | undefined;

/**
 * A column: its title, width in characters and, optionally, the allowed values as a drop-down list.
 */
export interface XlsxColumn {
  header: string;
  width: number;
  /** Drop-down list of the allowed values (a comma-separated list in Excel: no commas or quotes inside, 255 characters in all). */
  list?: string[];
}

/**
 * A sheet to write: name, columns and rows, plus the optional range of the drop-down lists and whether the first row is styled as a header.
 */
export interface XlsxSheet {
  name: string;
  columns: XlsxColumn[];
  rows: XlsxCell[][];
  /** Rows with a drop-down list reach down to this row (default 1000), so rows added later are covered too. */
  validationRows?: number;
  /** Style the first row as a header, freeze it and add a filter (default true). */
  header?: boolean;
}

const NS_MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const NS_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS_PKG_REL = "http://schemas.openxmlformats.org/package/2006/relationships";
const DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

// Characters XML 1.0 cannot carry at all.
const INVALID_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;

/**
 * Escapes text for XML: drops the characters XML 1.0 cannot carry and escapes & < > and quotes.
 */
export function escapeXml(value: string): string {
  return value
    .replace(INVALID_XML, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** 0 -> A, 25 -> Z, 26 -> AA. */
export function columnLetter(index: number): string {
  let n = index;
  let out = "";
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

// Excel limits for a sheet name.
function sheetName(name: string, used: Set<string>): string {
  const base = name.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 31) || "Sheet";
  let candidate = base;
  for (let i = 2; used.has(candidate.toLowerCase()); i++) candidate = `${base.slice(0, 28)} ${i}`;
  used.add(candidate.toLowerCase());
  return candidate;
}

const STYLE_BODY = 1; // wrapped text, top aligned
const STYLE_HEADER = 2; // bold white on indigo

function stylesXml(): string {
  return (
    DECL +
    `<styleSheet xmlns="${NS_MAIN}">` +
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>' +
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF4F46E5"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="3">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>' +
    "</cellXfs>" +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
    "</styleSheet>"
  );
}

function cellXml(ref: string, value: XlsxCell, style: number): string {
  if (value === null || value === undefined || value === "") return `<c r="${ref}" s="${style}"/>`;
  if (typeof value === "number" && Number.isFinite(value)) return `<c r="${ref}" s="${style}"><v>${value}</v></c>`;
  // Text is always written as a string, never as a formula: "=1+1" stays text for Excel.
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(String(value))}</t></is></c>`;
}

function sheetXml(sheet: XlsxSheet, selected: boolean): string {
  const hasHeader = sheet.header !== false;
  const cols = sheet.columns.length;
  const dataRows = sheet.rows.length;
  const lastRow = dataRows + (hasHeader ? 1 : 0);
  const rows: string[] = [];
  let rowNumber = 1;

  if (hasHeader) {
    const cells = sheet.columns.map((c, i) => cellXml(`${columnLetter(i)}1`, c.header, STYLE_HEADER)).join("");
    rows.push(`<row r="1" ht="32" customHeight="1">${cells}</row>`);
    rowNumber = 2;
  }
  for (const row of sheet.rows) {
    const cells = sheet.columns.map((_, i) => cellXml(`${columnLetter(i)}${rowNumber}`, row[i], STYLE_BODY)).join("");
    rows.push(`<row r="${rowNumber}">${cells}</row>`);
    rowNumber++;
  }

  const pane = hasHeader
    ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/>'
    : "";
  const colsXml = sheet.columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"/>`).join("");

  let validations = "";
  const lists = sheet.columns.flatMap((c, i) => (c.list && c.list.length ? [{ i, list: c.list }] : []));
  if (lists.length) {
    const to = Math.max(sheet.validationRows ?? 1000, lastRow);
    validations =
      `<dataValidations count="${lists.length}">` +
      lists
        .map(
          ({ i, list }) =>
            `<dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="${columnLetter(i)}2:${columnLetter(i)}${to}">` +
            `<formula1>"${escapeXml(list.join(","))}"</formula1></dataValidation>`
        )
        .join("") +
      "</dataValidations>";
  }

  const filter = hasHeader && cols > 0 ? `<autoFilter ref="A1:${columnLetter(cols - 1)}${Math.max(lastRow, 1)}"/>` : "";

  return (
    DECL +
    `<worksheet xmlns="${NS_MAIN}">` +
    `<sheetViews><sheetView workbookViewId="0"${selected ? ' tabSelected="1"' : ""}>${pane}</sheetView></sheetViews>` +
    '<sheetFormatPr defaultRowHeight="15"/>' +
    `<cols>${colsXml}</cols>` +
    `<sheetData>${rows.join("")}</sheetData>` +
    filter +
    validations +
    "</worksheet>"
  );
}

/** Builds the .xlsx file (the first sheet is the one shown when it opens). */
export function buildXlsx(sheets: XlsxSheet[]): Uint8Array {
  if (sheets.length === 0) throw new Error("A workbook needs at least one sheet");
  const used = new Set<string>();
  const names = sheets.map((s) => sheetName(s.name, used));

  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(
      DECL +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        sheets
          .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
          .join("") +
        "</Types>"
    ),
    "_rels/.rels": strToU8(
      DECL +
        `<Relationships xmlns="${NS_PKG_REL}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`
    ),
    "xl/workbook.xml": strToU8(
      DECL +
        `<workbook xmlns="${NS_MAIN}" xmlns:r="${NS_REL}"><sheets>` +
        names.map((n, i) => `<sheet name="${escapeXml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") +
        "</sheets></workbook>"
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      DECL +
        `<Relationships xmlns="${NS_PKG_REL}">` +
        sheets
          .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
          .join("") +
        `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        "</Relationships>"
    ),
    "xl/styles.xml": strToU8(stylesXml()),
  };
  sheets.forEach((s, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(s, i === 0));
  });
  return zipSync(files, { level: 6 });
}

/**
 * The MIME type of an .xlsx download.
 */
export const XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
