import { expect, Page, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { PASSWORD, USERS } from "../api/helpers";
import { buildXlsx } from "../../src/lib/xlsx-writer";

// Export and import of the catalogs as Excel files, from the competency matrix and the course catalog.

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function signIn(page: Page, email: string, tab: string) {
  const res = await page.request.post("/api/auth/login", { data: { email, password: PASSWORD } });
  expect(res.ok()).toBeTruthy();
  await page.goto(`/?tab=${tab}`);
  await expect(page.getByTestId("excel-export")).toBeVisible();
}

const workbook = (titles: string[], rows: (string | number)[][]) => ({
  name: "import.xlsx",
  mimeType: XLSX,
  buffer: Buffer.from(buildXlsx([{ name: "S", columns: titles.map((header) => ({ header, width: 20 })), rows }])),
});

test("course catalog: export downloads an .xlsx; import shows the preview, then adds the course", async ({ page }) => {
  await signIn(page, USERS.hr, "catalog");

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("excel-export").click()]);
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/);
  const bytes = readFileSync((await download.path())!);
  expect(bytes.subarray(0, 2).toString()).toBe("PK"); // a zip: the .xlsx container

  const title = `E2E imported course ${Date.now()}`;
  try {
    await page.getByTestId("excel-import").click();
    const dialog = page.getByTestId("excel-import-dialog");
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId("excel-import-confirm")).toBeDisabled(); // nothing chosen yet

    // a file with a problem: every problem is listed, nothing can be imported
    await page.getByTestId("excel-import-file").setInputFiles(workbook(["Title", "Provider", "Cost"], [["", "ACME", 10], [title, "ACME", "abc"]]));
    await expect(page.getByTestId("excel-import-errors")).toBeVisible();
    await expect(page.getByTestId("excel-import-errors").locator("li")).toHaveCount(2);
    await expect(page.getByTestId("excel-import-confirm")).toBeDisabled();

    // a good file: the preview first, the import only on confirmation
    await page.getByTestId("excel-import-file").setInputFiles(workbook(["Title", "Provider", "Cost", "Level"], [[title, "ACME", 321, "Advanced"]]));
    await expect(page.getByTestId("excel-count-create")).toHaveText("1");
    await expect(page.getByTestId("excel-count-update")).toHaveText("0");
    await expect(page.getByTestId("excel-import-errors")).toHaveCount(0);
    await expect(page.getByTestId("excel-import-items")).toContainText(title);
    await expect(page.getByText(title)).toHaveCount(1); // only in the preview: nothing saved yet

    await page.getByTestId("excel-import-confirm").click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(/Import complete|Importazione completata/)).toBeVisible();
    await expect(page.getByText(title).first()).toBeVisible(); // the list reloaded
  } finally {
    const courses = (await (await page.request.get("/api/courses")).json()) as { id: number; title: string }[];
    for (const c of courses.filter((c) => c.title === title)) await page.request.delete(`/api/courses/${c.id}`);
  }
});

test("competency matrix: the same actions, and Escape closes the dialog", async ({ page }) => {
  await signIn(page, USERS.admin, "competencies");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("excel-export").click()]);
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/);

  await page.getByTestId("excel-import").click();
  await expect(page.getByTestId("excel-import-dialog")).toBeVisible();
  await expect(page.getByTestId("excel-template")).toHaveAttribute("href", /\/api\/competencies\/export\?template=1/);

  // a file that is not a workbook
  await page.getByTestId("excel-import-file").setInputFiles({ name: "x.xlsx", mimeType: XLSX, buffer: Buffer.from("name,category") });
  await expect(page.getByTestId("excel-import-failure")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByTestId("excel-import-dialog")).toHaveCount(0);
});
