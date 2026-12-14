import { beforeAll, describe, expect, it } from "vitest";
import { Client, USERS, employeeIdByEmail, loginAs, reseed } from "./helpers";
import { docBytes, docxBytes, pdfBytes, pngBytes } from "../fixtures/documents";

/** The potential assessment attached to a profile: one PDF or Word file per person. */

let admin: Client, hr: Client, sarah: Client, marcus: Client, alex: Client, priya: Client;
let alexId: number;
const path = () => `/api/employees/${alexId}/potential-assessment`;

const form = (bytes: Buffer, name: string, type = "application/octet-stream") => {
  const f = new FormData();
  f.append("file", new Blob([new Uint8Array(bytes)], { type }), name);
  return f;
};

beforeAll(async () => {
  await reseed();
  [admin, hr, sarah, marcus, alex, priya] = await Promise.all(
    [USERS.admin, USERS.hr, USERS.sarah, USERS.marcus, USERS.alex, USERS.priya].map(loginAs)
  );
  alexId = await employeeIdByEmail(admin, USERS.alex);
});

describe("potential assessment", () => {
  it("starts empty", async () => {
    expect((await alex.get(`${path()}?info=1`)).body).toEqual({ file: null });
    expect((await alex.download(path())).status).toBe(404);
  });

  it("is attached by the person, and each kind of file is accepted", async () => {
    for (const [bytes, name, mime] of [
      [pdfBytes(), "valutazione.pdf", "application/pdf"],
      [docBytes(), "valutazione.doc", "application/msword"],
      [docxBytes(), "Valutazione 2026.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    ] as const) {
      const res = await alex.upload(path(), form(bytes, name));
      expect(res.status).toBe(200);
      expect(res.body.file).toMatchObject({ fileName: name, mimeType: mime, size: bytes.length });
    }
  });

  it("keeps one file per person: the new one replaces the old one", async () => {
    await alex.upload(path(), form(pdfBytes(3000), "prima.pdf"));
    await alex.upload(path(), form(pdfBytes(4000), "seconda.pdf"));
    const info = await alex.get(`${path()}?info=1`);
    expect(info.body.file).toMatchObject({ fileName: "seconda.pdf" });
  });

  it("downloads exactly the file, as an attachment, with the type decided by the server", async () => {
    const original = docxBytes(5000);
    // the browser says it is a PDF: it is not believed
    await alex.upload(path(), form(original, "x.docx", "application/pdf"));
    const got = await alex.download(path());
    expect(got.status).toBe(200);
    expect(Buffer.from(got.bytes).equals(original)).toBe(true);
    expect(got.headers.get("content-type")).toBe("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    expect(got.headers.get("content-disposition")).toMatch(/^attachment; filename="x\.docx"/);
    expect(got.headers.get("cache-control")).toContain("no-store");
  });

  it("refuses other formats, wrong extensions, empty files and files over 5 MB", async () => {
    const bad = async (bytes: Buffer, name: string, status: number, code: string) => {
      const res = await alex.upload(path(), form(bytes, name));
      expect(res.status, name).toBe(status);
      expect(res.body.code, name).toBe(code);
    };
    await bad(pngBytes(), "foto.png", 400, "file_type_not_allowed");
    await bad(pngBytes(), "finta.pdf", 400, "file_type_not_allowed"); // named .pdf, is not
    await bad(pdfBytes(), "finta.docx", 400, "file_type_not_allowed"); // a PDF named .docx
    await bad(Buffer.from("<script>alert(1)</script>"), "x.pdf", 400, "file_type_not_allowed");
    await bad(Buffer.alloc(0), "vuoto.pdf", 400, "file_empty");
    await bad(pdfBytes(5 * 1024 * 1024 + 10), "grande.pdf", 413, "file_too_large");
    const noFile = await alex.upload(path(), new FormData());
    expect(noFile.status).toBe(400);
    expect(noFile.body.code).toBe("file_missing");
  });

  it("is visible to the person, their manager, HR and administrators, and to nobody else", async () => {
    await alex.upload(path(), form(pdfBytes(), "visibile.pdf"));
    for (const who of [alex, sarah, hr, admin]) {
      expect((await who.get(`${path()}?info=1`)).status).toBe(200);
      expect((await who.download(path())).status).toBe(200);
    }
    for (const who of [marcus, priya]) {
      expect((await who.get(`${path()}?info=1`)).status).toBe(403);
      expect((await who.download(path())).status).toBe(403);
    }
    expect((await new Client().get(`${path()}?info=1`)).status).toBe(401);
  });

  it("can be attached or removed by the person, HR and administrators, not by the manager or others", async () => {
    for (const who of [sarah, marcus, priya]) {
      expect((await who.upload(path(), form(pdfBytes(), "no.pdf"))).status).toBe(403);
      expect((await who.delete(path())).status).toBe(403);
    }
    expect((await hr.upload(path(), form(pdfBytes(), "da-hr.pdf"))).status).toBe(200);
    expect((await admin.upload(path(), form(pdfBytes(), "da-admin.pdf"))).status).toBe(200);
    expect((await alex.get(`${path()}?info=1`)).body.file.fileName).toBe("da-admin.pdf");
  });

  it("can be removed, and removing twice is a 404", async () => {
    expect((await alex.delete(path())).status).toBe(200);
    expect((await alex.get(`${path()}?info=1`)).body).toEqual({ file: null });
    expect((await alex.delete(path())).status).toBe(404);
  });

  it("leaves a trace in the audit log, without the file", async () => {
    await alex.upload(path(), form(pdfBytes(), "traccia.pdf"));
    const { body } = await admin.get("/api/admin/audit?action=potential_assessment.upload&limit=5");
    const rows = (body.entries ?? body) as any[];
    const row = rows.find((r) => r.action === "potential_assessment.upload");
    expect(row).toBeTruthy();
    expect(JSON.stringify(row)).not.toContain("%PDF");
  });

  it("rejects a bad employee id", async () => {
    expect((await alex.get("/api/employees/abc/potential-assessment?info=1")).status).toBe(400);
    expect((await admin.get("/api/employees/999999/potential-assessment?info=1")).status).toBe(404);
  });
});
