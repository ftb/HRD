import { expect, test } from "@playwright/test";
import { PASSWORD, USERS } from "../api/helpers";
import { docxBytes, pdfBytes, pngBytes } from "../fixtures/documents";

// The potential assessment in the corporate CV: the person attaches a PDF or Word file, replaces and removes it;
// the manager and HR can download it from the staff directory.

test.use({ viewport: { width: 1280, height: 900 } });

const signIn = (page: import("@playwright/test").Page, email: string) =>
  page.request.post("/api/auth/login", { data: { email, password: PASSWORD } });

/** Alex's id, found as HR; any file left by an earlier run is removed so each test starts without one. */
async function cleanSlate(page: import("@playwright/test").Page): Promise<number> {
  await signIn(page, USERS.hr);
  const list = await (await page.request.get("/api/employees")).json();
  const id = list.find((e: { email: string }) => e.email === USERS.alex).id as number;
  await page.request.delete(`/api/employees/${id}/potential-assessment`);
  return id;
}

test("attach, replace, download and remove from the profile; wrong files are refused", async ({ page }) => {
  await cleanSlate(page);
  await signIn(page, USERS.alex);
  await page.goto("/profile");
  const panel = page.getByTestId("potential-assessment");
  await expect(panel).toBeVisible();
  await expect(page.getByTestId("potential-none")).toBeVisible();

  // not a PDF or Word file: refused before anything is sent
  await page.getByTestId("potential-input").setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: pngBytes() });
  await expect(page.getByTestId("potential-message")).toBeVisible();
  await expect(page.getByTestId("potential-none")).toBeVisible();

  await page.getByTestId("potential-input").setInputFiles({ name: "valutazione.pdf", mimeType: "application/pdf", buffer: pdfBytes() });
  await expect(page.getByTestId("potential-file-name")).toHaveText("valutazione.pdf");

  const download = page.waitForEvent("download");
  await page.getByTestId("potential-download").click();
  expect((await download).suggestedFilename()).toBe("valutazione.pdf");

  // replace with a Word file
  await page.getByTestId("potential-input").setInputFiles({ name: "nuova.docx", mimeType: "application/octet-stream", buffer: docxBytes() });
  await expect(page.getByTestId("potential-file-name")).toHaveText("nuova.docx");

  // still there after a reload
  await page.reload();
  await expect(page.getByTestId("potential-file-name")).toHaveText("nuova.docx");

  page.once("dialog", (d) => d.accept());
  await page.getByTestId("potential-remove").click();
  await expect(page.getByTestId("potential-none")).toBeVisible();
});

test("HR sees, downloads and can replace it from the staff directory", async ({ page, browser }) => {
  // Alex attaches a file
  const alexId = await cleanSlate(page);
  await signIn(page, USERS.alex);
  await page.goto("/profile");
  await page.getByTestId("potential-input").setInputFiles({ name: "per-il-manager.pdf", mimeType: "application/pdf", buffer: pdfBytes() });
  await expect(page.getByTestId("potential-file-name")).toHaveText("per-il-manager.pdf");

  // HR opens Alex's CV in the directory: can download, can replace
  const hrContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const hr = await hrContext.newPage();
  await hr.request.post("/api/auth/login", { data: { email: USERS.hr, password: PASSWORD } });
  await hr.goto("/");
  await hr.getByTestId("nav-tab-employees").click();
  await hr.getByTestId(`cv-${alexId}`).click();
  await expect(hr.getByTestId("potential-assessment")).toBeVisible();
  await expect(hr.getByTestId("potential-download")).toBeVisible();
  await expect(hr.getByTestId("potential-upload")).toBeVisible();
  await hrContext.close();

  // clean up (Alex is signed in again in the main page)
  await page.request.delete(`/api/employees/${alexId}/potential-assessment`);
});
