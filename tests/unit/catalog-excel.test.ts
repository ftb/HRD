import { describe, expect, it } from "vitest";
import {
  buildCatalogWorkbook,
  MAX_IMPORT_ROWS,
  norm,
  parseCatalogSheet,
  planCatalogImport,
} from "@/lib/catalog-excel";
import { readFirstSheet } from "@/lib/xlsx-reader";
import { buildXlsx } from "@/lib/xlsx-writer";

const header = ["Title", "Provider", "Category", "Learning type", "Hours", "Cost", "Level", "Skills", "Certification", "Link", "Description"];

describe("norm", () => {
  it("ignores case, accents, spaces and punctuation", () => {
    expect(norm("Formale (10%)")).toBe("formale10");
    expect(norm(" Débutant ")).toBe("debutant");
  });
});

describe("export and read back", () => {
  const courses = [
    {
      title: "Leadership & <Basics>",
      provider: "ACME",
      category: "Leadership",
      frameworkCategory: "social_20",
      durationHours: 12,
      cost: 450,
      level: "Advanced",
      skillsCovered: "coaching, feedback",
      certificationOffered: false,
      url: "https://example.com/c",
      description: "Line 1\nLine 2",
    },
  ];

  it("round-trips a course catalog in every language with no change", async () => {
    for (const locale of ["en", "it", "es", "fr", "de"] as const) {
      const cells = await readFirstSheet(buildCatalogWorkbook("courses", locale, courses));
      const parsed = parseCatalogSheet("courses", cells);
      expect(parsed.errors, locale).toEqual([]);
      const plan = planCatalogImport("courses", parsed, [{ id: 7, ...courses[0] }]);
      expect(plan.summary, locale).toEqual({ create: 0, update: 0, unchanged: 1, total: 1 });
    }
  });

  it("round-trips competencies, and the template has only the title row", async () => {
    const comps = [{ name: "Mentoring", category: "Leadership", description: "Coach others", benchmarks: "1: …\n5: …" }];
    const cells = await readFirstSheet(buildCatalogWorkbook("competencies", "it", comps));
    const plan = planCatalogImport("competencies", parseCatalogSheet("competencies", cells), [{ id: 1, ...comps[0] }]);
    expect(plan.summary.unchanged).toBe(1);

    const template = await readFirstSheet(buildCatalogWorkbook("competencies", "it"));
    expect(template).toHaveLength(1);
    expect(parseCatalogSheet("competencies", template).errors[0].code).toBe("no_rows");
  });

  it("the export can end with the status of each item, which the import ignores", async () => {
    const rows = [
      { name: "Mentoring", category: "Leadership", description: "Coach", benchmarks: "", active: false, validFrom: null, validTo: null },
      { name: "Delegation", category: "Leadership", description: "Hand over", benchmarks: "", active: true, validFrom: "2099-01-01", validTo: "2099-12-31" },
    ];
    const cells = await readFirstSheet(buildCatalogWorkbook("competencies", "en", rows, true));
    expect(cells[0]).toEqual(["Name", "Category", "Description", "Level guidelines (1-5)", "Active", "Valid from", "Valid until", "Status"]);
    expect(cells[1].slice(4)).toEqual(["No", null, null, "Inactive"]);
    expect(cells[2].slice(4)).toEqual(["Yes", "2099-01-01", "2099-12-31", "Scheduled"]);

    // an item without the fields (an older row) counts as active and in use
    const plain = await readFirstSheet(buildCatalogWorkbook("competencies", "de", [{ name: "A", category: "B", description: "C" }], true));
    expect(plain[1].slice(4)).toEqual(["Ja", null, null, "In Verwendung"]);

    // reading the same file back: the status columns are not fields, so nothing changes
    const parsed = parseCatalogSheet("competencies", cells);
    expect(parsed.errors).toEqual([]);
    expect(parsed.columns).not.toContain("status");
    expect(Object.keys(parsed.rows[0].data).sort()).toEqual(["benchmarks", "category", "description", "name"]);
    const plan = planCatalogImport("competencies", parsed, rows.map((r, i) => ({ id: i + 1, ...r })));
    expect(plan.summary).toEqual({ create: 0, update: 0, unchanged: 2, total: 2 });
  });

  it("without the status flag the sheet is as before", async () => {
    const cells = await readFirstSheet(buildCatalogWorkbook("courses", "en", [{ title: "T", provider: "P" }]));
    expect(cells[0]).toHaveLength(11);
  });

  it("keeps text that looks like a formula as text", async () => {
    const cells = await readFirstSheet(buildCatalogWorkbook("competencies", "en", [{ name: "=1+1", category: "@x", description: "-2", benchmarks: "" }]));
    expect(cells[1][0]).toBe("=1+1");
    expect(cells[1][1]).toBe("@x");
  });
});

describe("parseCatalogSheet", () => {
  it("accepts titles in any language, any order, and ignores unknown columns", () => {
    const parsed = parseCatalogSheet("competencies", [
      ["Descrizione", "Altro", "NOME", "categoría"],
      ["Guida gli altri", "x", "Mentoring", "Leadership"],
    ]);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows[0].data).toEqual({ description: "Guida gli altri", name: "Mentoring", category: "Leadership", });
  });

  it("reports a missing required column once, and nothing else", () => {
    const parsed = parseCatalogSheet("competencies", [["Name", "Category"], ["A", "B"]]);
    expect(parsed.errors).toEqual([{ row: 1, column: "Description", code: "missing_column" }]);
  });

  it("skips empty rows and keeps the spreadsheet row numbers", () => {
    const parsed = parseCatalogSheet("competencies", [["Name", "Category", "Description"], ["A", "B", "C"], [null, null, null], ["D", "E", "F"]]);
    expect(parsed.rows.map((r) => r.row)).toEqual([2, 4]);
  });

  it("reports every problem with its row and column", () => {
    const parsed = parseCatalogSheet("courses", [
      header,
      ["", "ACME", "", "", "abc", "-5", "Expert-ish", "", "maybe", "javascript:alert(1)", ""],
      ["Ok", "ACME", "", "Formale", "12,5", 100, "Base", "", "Sì", "https://a.b/c", ""],
    ]);
    expect(parsed.errors.map((e) => `${e.row}:${e.column}:${e.code}`)).toEqual([
      "2:Title:required",
      "2:Hours:invalid_number",
      "2:Cost:invalid_number",
      "2:Level:invalid_option",
      "2:Certification:invalid_option",
      "2:Link:invalid_url",
    ]);
    expect(parsed.rows[1].data).toMatchObject({ title: "Ok", frameworkCategory: "formal_10", durationHours: 13, cost: 100, level: "Beginner", certificationOffered: true });
  });

  it("refuses too many rows and too-long text", () => {
    const many = [["Name", "Category", "Description"], ...Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => [`n${i}`, "c", "d"])];
    expect(parseCatalogSheet("competencies", many).errors[0].code).toBe("too_many_rows");
    const long = parseCatalogSheet("competencies", [["Name", "Category", "Description"], ["x".repeat(301), "c", "d"]]);
    expect(long.errors[0]).toMatchObject({ code: "too_long", detail: "300" });
  });

  it("blank cells: free text clears, numbers/options keep or default", () => {
    const parsed = parseCatalogSheet("courses", [header, ["T", "P", "", "", "", "", "", "", "", "", ""]]);
    expect(parsed.rows[0].data).toEqual({ title: "T", provider: "P", skillsCovered: "", url: "", description: "" });
  });
});

describe("planCatalogImport", () => {
  const existing = [
    { id: 1, name: "Mentoring", category: "Leadership", description: "Coach", benchmarks: "" },
    { id: 2, name: "Strategy", category: "Strategic", description: "Plan", benchmarks: "x" },
  ];
  const parse = (rows: unknown[][]) => parseCatalogSheet("competencies", [["Name", "Category", "Description"], ...rows]);

  it("creates, updates (only what changed) and leaves the rest alone", () => {
    const plan = planCatalogImport("competencies", parse([[" mentoring ", "Leadership", "Coach people"], ["New one", "Technical", "Things"], ["Strategy", "Strategic", "Plan"]]), existing);
    expect(plan.errors).toEqual([]);
    expect(plan.summary).toEqual({ create: 1, update: 1, unchanged: 1, total: 3 });
    expect(plan.items[0]).toMatchObject({ action: "update", id: 1, data: { description: "Coach people" } });
    expect(plan.items[1]).toMatchObject({ action: "create", data: { name: "New one", benchmarks: "" } });
  });

  it("does not touch columns that are not in the file", () => {
    const plan = planCatalogImport("competencies", parse([["Strategy", "Strategic", "Plan"]]), existing);
    expect(plan.items[0].action).toBe("unchanged"); // benchmarks "x" survives: the column is absent
  });

  it("flags a duplicate in the file and an ambiguous match in the database", () => {
    const dup = planCatalogImport("competencies", parse([["A", "B", "C"], ["a ", "B", "C"]]), []);
    expect(dup.errors).toEqual([{ row: 3, column: "Name", code: "duplicate_in_file", detail: "2" }]);
    const amb = planCatalogImport("competencies", parse([["Twin", "B", "C"]]), [
      { id: 5, name: "Twin", category: "x", description: "y" },
      { id: 6, name: "twin", category: "x", description: "y" },
    ]);
    expect(amb.errors[0]).toMatchObject({ row: 2, code: "ambiguous_match", detail: "2" });
  });

  it("matches courses on title and provider together", () => {
    const parsed = parseCatalogSheet("courses", [["Title", "Provider", "Cost"], ["Python", "A", 100], ["Python", "B", 200]]);
    const plan = planCatalogImport("courses", parsed, [{ id: 9, title: "Python", provider: "A", cost: 50 }]);
    expect(plan.errors).toEqual([]);
    expect(plan.items[0]).toMatchObject({ action: "update", id: 9, data: { cost: 100 } });
    expect(plan.items[1]).toMatchObject({ action: "create", data: { title: "Python", provider: "B", cost: 200, level: "Intermediate", certificationOffered: true } });
  });
});

describe("reading untrusted files", () => {
  it("rejects what is not a workbook", async () => {
    await expect(readFirstSheet(new TextEncoder().encode("not a zip"))).rejects.toThrow();
  });

  it("reads files written by other tools (inline strings, shared strings)", async () => {
    const cells = await readFirstSheet(buildXlsx([{ name: "S", columns: [{ header: "Name", width: 10 }], rows: [["a"], [5]] }]));
    expect(cells).toEqual([["Name"], ["a"], [5]]);
  });
});
