import { beforeAll, describe, expect, it } from "vitest";
import { buildCatalogWorkbook, parseCatalogSheet } from "@/lib/catalog-excel";
import { readFirstSheet } from "@/lib/xlsx-reader";
import { buildXlsx } from "@/lib/xlsx-writer";
import { Client, loginAs, reseed, USERS } from "./helpers";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

let admin: Client, hr: Client, sarah: Client, alex: Client, anonymous: Client;

beforeAll(async () => {
  await reseed();
  [admin, hr, sarah, alex] = await Promise.all([USERS.admin, USERS.hr, USERS.sarah, USERS.alex].map((u) => loginAs(u)));
  anonymous = new Client();
});

const auditActions = async (action: string) =>
  ((await admin.get(`/api/admin/audit?action=${action}&limit=5`)).body.entries as { action: string }[]).map((e) => e.action);

const file = (bytes: Uint8Array, name = "catalog.xlsx") => {
  const form = new FormData();
  form.set("file", new File([bytes as BlobPart], name, { type: XLSX }));
  return form;
};

const sheet = (titles: readonly string[], rows: (string | number | null)[][]) =>
  buildXlsx([{ name: "S", columns: titles.map((header) => ({ header, width: 20 })), rows }]);

describe.each([
  { kind: "competencies", base: "/api/competencies", titles: ["Name", "Category", "Description"] },
  { kind: "courses", base: "/api/courses", titles: ["Title", "Provider", "Category"] },
] as const)("$kind: permissions", ({ base, titles }) => {
  it("export and import are for administrators and HR only", async () => {
    expect((await anonymous.download(`${base}/export`)).status).toBe(401);
    for (const who of [sarah, alex]) {
      expect((await who.download(`${base}/export`)).status).toBe(403);
      expect((await who.upload(`${base}/import`, file(sheet(titles, [])))).status).toBe(403);
      expect((await who.upload(`${base}/import?apply=1`, file(sheet(titles, [["A", "B", "C"]])))).status).toBe(403);
    }
    expect((await anonymous.upload(`${base}/import`, file(sheet(titles, [])))).status).toBe(401);
    for (const who of [admin, hr]) expect((await who.download(`${base}/export`)).status).toBe(200);
  });
});

describe("export", () => {
  it("downloads the whole catalog as an .xlsx in the requested language", async () => {
    const res = await hr.download("/api/competencies/export?lang=it");
    expect(res.headers.get("content-type")).toBe(XLSX);
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="competenze-\d{4}-\d{2}-\d{2}\.xlsx"$/);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const cells = await readFirstSheet(res.bytes);
    expect(cells[0]).toEqual(["Nome", "Categoria", "Descrizione", "Indicatori di livello (1-5)", "Attivo", "Valido dal", "Valido fino al", "Stato"]);
    const api = (await hr.get<any[]>("/api/competencies")).body;
    expect(cells.length - 1).toBe(api.length);
    expect(cells.slice(1).map((r) => r[0]).sort()).toEqual(api.map((c) => c.name).sort());
  });

  it("says whether each item is in use: switch, validity days and status in words", async () => {
    const make = async (extra: Record<string, unknown>, name: string) =>
      (await admin.post("/api/competencies", { name, category: "Technical", description: "d", ...extra })).body;
    await make({ active: false }, "Excel status off");
    await make({ validFrom: "2099-01-01" }, "Excel status later");
    await make({ validFrom: "2019-01-01", validTo: "2020-01-31" }, "Excel status over");
    await make({}, "Excel status on");

    const rowsOf = async (lang: string) => {
      const cells = await readFirstSheet((await hr.download(`/api/competencies/export?lang=${lang}`)).bytes);
      return Object.fromEntries(cells.slice(1).map((r) => [r[0], r.slice(4)]));
    };
    const it = await rowsOf("it");
    expect(it["Excel status off"]).toEqual(["No", null, null, "Non attivo"]);
    expect(it["Excel status later"]).toEqual(["Sì", "2099-01-01", null, "Programmato"]);
    expect(it["Excel status over"]).toEqual(["Sì", "2019-01-01", "2020-01-31", "Scaduto"]);
    expect(it["Excel status on"]).toEqual(["Sì", null, null, "In uso"]);
    expect((await rowsOf("en"))["Excel status over"]).toEqual(["Yes", "2019-01-01", "2020-01-31", "Expired"]);

    // courses have the same four columns, at the end
    const course = (await admin.post("/api/courses", { title: "Excel status course", provider: "Acme", active: false })).body;
    const cells = await readFirstSheet((await hr.download("/api/courses/export?lang=en")).bytes);
    expect(cells[0].slice(-4)).toEqual(["Active", "Valid from", "Valid until", "Status"]);
    expect(cells.find((r) => r[0] === "Excel status course")!.slice(-4)).toEqual(["No", null, null, "Inactive"]);
    await admin.delete(`/api/courses/${course.id}`);
  });

  it("falls back to English for an unknown language and serves a title-only template", async () => {
    const cells = await readFirstSheet((await hr.download("/api/courses/export?lang=xx")).bytes);
    expect(cells[0][0]).toBe("Title");
    const template = await hr.download("/api/courses/export?template=1&lang=en");
    expect(template.headers.get("content-disposition")).toMatch(/courses-template\.xlsx/);
    const templateCells = await readFirstSheet(template.bytes);
    expect(templateCells).toHaveLength(1);
    expect(templateCells[0]).not.toContain("Status"); // the template has no status columns
  });

  it("an unchanged export imports as 'nothing to do', for both catalogs", async () => {
    for (const base of ["/api/competencies", "/api/courses"]) {
      const exported = await admin.download(`${base}/export?lang=de`);
      const preview = await admin.upload(`${base}/import`, file(exported.bytes));
      expect(preview.status).toBe(200);
      expect(preview.body.errors).toEqual([]);
      expect(preview.body.summary).toMatchObject({ create: 0, update: 0 });
      expect(preview.body.summary.unchanged).toBeGreaterThan(0);
      expect(preview.body.canImport).toBe(false);
    }
  });

  it("is recorded in the audit log", async () => {
    await hr.download("/api/competencies/export");
    expect(await auditActions("competency.export")).toContain("competency.export");
  });
});

describe("import of competencies", () => {
  const titles = ["Nome", "Categoria", "Descrizione"];
  const list = async () => (await hr.get<any[]>("/api/competencies")).body;

  it("a preview changes nothing and says what would happen", async () => {
    const before = (await list()).length;
    const existing = (await list())[0];
    const res = await hr.upload(
      "/api/competencies/import",
      file(sheet(titles, [["Brand new skill", "Technical", "Something"], [existing.name, existing.category, "Changed description"]]))
    );
    expect(res.status).toBe(200);
    expect(res.body.summary).toEqual({ create: 1, update: 1, unchanged: 0, total: 2 });
    expect(res.body.items).toEqual([
      { row: 2, action: "create", label: "Brand new skill", changed: expect.any(Array) },
      { row: 3, action: "update", label: existing.name, changed: ["description"] },
    ]);
    expect(res.body.canImport).toBe(true);
    expect((await list()).length).toBe(before);
  });

  it("applies: creates and updates, keeps what is not in the file, writes an audit entry", async () => {
    const before = await list();
    const existing = before[0];
    const res = await hr.upload(
      "/api/competencies/import?apply=1",
      file(sheet(titles, [["Imported skill", "Execution", "From Excel"], [` ${existing.name.toUpperCase()} `, existing.category, "Updated from Excel"]]))
    );
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ applied: true, summary: { create: 1, update: 1, unchanged: 0, total: 2 } });

    const after = await list();
    expect(after.length).toBe(before.length + 1);
    expect(after.find((c) => c.name === "Imported skill")).toMatchObject({ category: "Execution", description: "From Excel" });
    const updated = after.find((c) => c.id === existing.id);
    expect(updated.description).toBe("Updated from Excel");
    expect(updated.name).toBe(existing.name); // matched case-insensitively, the stored name is kept
    expect(updated.benchmarks).toBe(existing.benchmarks); // the column is not in the file
    // everything else untouched
    for (const c of before.filter((b) => b.id !== existing.id)) expect(after.find((a) => a.id === c.id)).toMatchObject({ name: c.name, description: c.description });

    expect(await auditActions("competency.import")).toContain("competency.import");
  });

  it("is all or nothing: a file with a problem changes nothing (422, with the rows to fix)", async () => {
    const before = await list();
    const res = await hr.upload(
      "/api/competencies/import?apply=1",
      file(sheet(titles, [["Valid but not imported", "Technical", "Fine"], ["", "Technical", "No name"], ["Dup", "x", "y"], ["dup", "x", "y"]]))
    );
    expect(res.status).toBe(422);
    expect(res.body.error).toBe("validation_failed");
    expect(res.body.errors).toEqual([
      { row: 3, column: "Nome", code: "required" },
      { row: 5, column: "Name", code: "duplicate_in_file", detail: "4" },
    ]);
    expect(await list()).toHaveLength(before.length);
    expect((await list()).some((c) => c.name === "Valid but not imported")).toBe(false);
  });

  it("applying twice is harmless: the second time there is nothing to do", async () => {
    const rows = [["Idempotent skill", "Strategic", "Same each time"]];
    expect((await hr.upload("/api/competencies/import?apply=1", file(sheet(titles, rows)))).body.summary.create).toBe(1);
    const again = await hr.upload("/api/competencies/import?apply=1", file(sheet(titles, rows)));
    expect(again.body.summary).toEqual({ create: 0, update: 0, unchanged: 1, total: 1 });
    expect((await list()).filter((c) => c.name === "Idempotent skill")).toHaveLength(1);
  });
});

describe("import of courses", () => {
  const titles = ["Titolo", "Ente erogatore", "Livello", "Tipo di apprendimento (70-20-10)", "Durata (ore)", "Costo", "Certificazione", "Link"];
  const list = async () => (await hr.get<any[]>("/api/courses")).body;

  it("creates a course with defaults and understands the labels of the sheet", async () => {
    const res = await hr.upload(
      "/api/courses/import?apply=1",
      file(sheet(titles, [["Excel course", "ACME", "Avanzato", "Sociale (20%)", 16, "1200", "No", "https://example.com/x"]]))
    );
    expect(res.status).toBe(200);
    const course = (await list()).find((c) => c.title === "Excel course");
    expect(course).toMatchObject({
      provider: "ACME",
      level: "Advanced",
      frameworkCategory: "social_20",
      durationHours: 16,
      cost: 1200,
      certificationOffered: false,
      url: "https://example.com/x",
      category: "Leadership", // default
    });
  });

  it("matches on title + provider: the same title from another provider is a different course", async () => {
    const res = await hr.upload(
      "/api/courses/import?apply=1",
      file(sheet(["Title", "Provider", "Cost"], [["Excel course", "ACME", 999], ["Excel course", "Other school", 50]]))
    );
    expect(res.body.summary).toEqual({ create: 1, update: 1, unchanged: 0, total: 2 });
    const all = (await list()).filter((c) => c.title === "Excel course");
    expect(all.find((c) => c.provider === "ACME")).toMatchObject({ cost: 999, level: "Advanced" }); // level kept
    expect(all.find((c) => c.provider === "Other school")).toMatchObject({ cost: 50, level: "Intermediate" });
  });

  it("refuses unsafe links and bad numbers, naming the row and column", async () => {
    const res = await hr.upload(
      "/api/courses/import?apply=1",
      file(sheet(["Title", "Provider", "Cost", "Link"], [["Bad", "P", "free", "javascript:alert(1)"]]))
    );
    expect(res.status).toBe(422);
    expect(res.body.errors).toEqual([
      { row: 2, column: "Cost", code: "invalid_number" },
      { row: 2, column: "Link", code: "invalid_url" },
    ]);
    expect((await list()).some((c) => c.title === "Bad")).toBe(false);
  });
});

describe("what is accepted as a file", () => {
  it("rejects a missing file, a file that is not an .xlsx, an empty sheet and a missing column", async () => {
    expect((await hr.upload("/api/courses/import", new FormData())).status).toBe(400);
    const notXlsx = await hr.upload("/api/courses/import", file(new TextEncoder().encode("name,category\na,b"), "x.xlsx"));
    expect(notXlsx.status).toBe(400);
    expect(notXlsx.body.error).toBe("invalid_file");

    const empty = await hr.upload("/api/courses/import", file(buildCatalogWorkbook("courses", "en")));
    expect(empty.body.errors).toEqual([{ row: 0, code: "no_rows" }]);
    expect(empty.body.canImport).toBe(false);

    const missing = await hr.upload("/api/courses/import", file(sheet(["Title"], [["x"]])));
    expect(missing.body.errors).toEqual([{ row: 1, column: "Provider", code: "missing_column" }]);
  });

  it("rejects a file over 2 MB", async () => {
    const big = new Uint8Array(2 * 1024 * 1024 + 1);
    expect((await hr.upload("/api/competencies/import", file(big))).status).toBe(413);
  });

  it("the template downloaded from the app can be filled in and imported", async () => {
    const template = await readFirstSheet((await hr.download("/api/competencies/export?template=1&lang=it")).bytes);
    const filled = buildXlsx([
      { name: "S", columns: template[0].map((h) => ({ header: String(h), width: 20 })), rows: [["From template", "Technical", "Filled in", ""]] },
    ]);
    const res = await hr.upload("/api/competencies/import?apply=1", file(filled));
    expect(res.status).toBe(200);
    expect(parseCatalogSheet("competencies", [["Name", "Category", "Description"]]).errors[0].code).toBe("no_rows");
    expect((await hr.get<any[]>("/api/competencies")).body.some((c) => c.name === "From template")).toBe(true);
  });
});
