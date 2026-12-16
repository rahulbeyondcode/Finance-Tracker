import { readFile } from "node:fs/promises";
import { devices, expect, test } from "@playwright/test";
import { STORAGE_KEY } from "../../src/workspace.js";

const sample = await readFile(new URL("./fixtures/statement.pdf", import.meta.url));
const parserCode = (await readFile(new URL("./fixtures/statementParser.js", import.meta.url), "utf8"))
  .replace("export function", "function").trim();
const primaryIssuer = "Ledger Sample Bank";
const otherIssuer = "Other Example Bank";
const protectedPdf = Buffer.from(
  await readFile(new URL("./fixtures/protected.pdf.base64", import.meta.url), "utf8"),
  "base64",
);
const previewTransactions = [
  ["2026-09-03", "Salary credit", "55000.00", "credit", "65000.00"],
  ["2026-09-05", "Fresh Market", "1250.00", "debit", "63750.00"],
  ["2026-09-09", "Mobile bill", "799.00", "debit", "62951.00"],
  ["2026-09-12", "Metro card top-up", "320.00", "debit", "62631.00"],
  ["2026-09-15", "Online purchase refund", "499.00", "credit", "63130.00"],
  ["2026-09-18", "Electricity bill", "2200.00", "debit", "60930.00"],
].map(([date, description, amount, direction, balance]) => ({
  date, description, amount, direction, balance,
  currency: "INR",
  parserId: null,
  parserName: "Main bank",
  sourceFile: "statement.pdf",
}));

function button(container, name) {
  return container.getByRole("button", { name, exact: true });
}

function library(page) {
  return page.getByRole("region", { name: "Parsers", exact: true });
}

async function addParserForm(page) {
  await pageLink(page, "Parser Library").click();
  await button(library(page), "Add parser").click();
  return page.getByRole("region", { name: "Add a parser" });
}

function pageLink(page, name) {
  return page.getByRole("navigation", { name: "Workspace" }).getByRole("link", { name, exact: true });
}

function review(page) {
  return page.getByRole("region", { name: "Preview transactions" });
}

function saved(page) {
  return page.getByRole("region", { name: "Saved transactions" });
}

function storedWorkspace(page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORAGE_KEY);
}

function transactionRows(section) {
  return section.getByRole("table").locator("tbody tr");
}

function uploadPdf(page, name, buffer, mimeType = "application/pdf") {
  return page.locator('input[type="file"]').setInputFiles({ name, mimeType, buffer });
}

function sampleWithText(oldText, newText) {
  // Preserve the PDF stream length and byte offsets while changing test data.
  if (oldText.length !== newText.length || !sample.includes(oldText)) {
    throw new Error(`Invalid PDF substitution: ${oldText} -> ${newText}`);
  }
  return Buffer.from(sample.toString("latin1").replace(oldText, newText), "latin1");
}

async function addParser(page, name, code = parserCode) {
  const form = await addParserForm(page);
  await form.getByLabel("Parser name").fill(name);
  await form.getByLabel("Parser function", { exact: true }).fill(code);
  await button(form, "Save parser").click();
  await expect(library(page).getByText(`Saved parser “${name}”.`, { exact: true })).toBeVisible();
}

async function previewStatement(page) {
  await button(page, "Preview transactions").click();
  await expect(review(page)).toBeVisible();
}

async function saveNewParser(page, name, issuer = primaryIssuer) {
  await addParser(page, name, parserCode.replaceAll(primaryIssuer, issuer));
  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "statement.pdf", sampleWithText(primaryIssuer, issuer));
  await previewStatement(page);
  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toHaveText(`Saved 6 transactions under ${name}.`);
}

async function dropPdfs(page, names, size) {
  const files = await page.evaluateHandle(({ names, size }) => {
    const transfer = new DataTransfer();
    for (const name of names) {
      transfer.items.add(new File([new Uint8Array(size)], name, { type: "application/pdf" }));
    }
    return transfer;
  }, { names, size });
  try {
    await page.locator(".drop-zone").dispatchEvent("drop", { dataTransfer: files });
  } finally {
    await files.dispose();
  }
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("previews all six exact transactions locally without sample or parser selection controls", async ({ page, context }) => {
  const unexpectedRequests = [];
  const appOrigin = new URL(page.url()).origin;
  context.on("request", (request) => {
    const url = new URL(request.url());
    const local = url.protocol === "blob:" || url.origin === appOrigin;
    if (!local || request.method() !== "GET") {
      unexpectedRequests.push(`${request.method()} ${request.url()}`);
    }
  });

  await expect(page.getByRole("link", { name: "Download sample PDF" })).toHaveCount(0);
  await expect(button(page, "Use sample PDF")).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Parser option" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "How matching works" })).toHaveCount(0);
  await addParser(page, "Main bank");
  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "statement.pdf", sample);
  await previewStatement(page);
  await expect(transactionRows(review(page))).toHaveCount(6);
  await expect(review(page).getByRole("cell", { name: "−₹1,250.00" })).toBeVisible();
  await button(review(page), "JSON").click();
  const workspace = await storedWorkspace(page);
  expect(JSON.parse(await review(page).getByLabel("Transaction JSON").innerText()))
    .toEqual(previewTransactions.map((row) => ({ ...row, parserId: workspace.parsers[0].id })));

  await expect(saved(page)).toHaveCount(0);
  expect(workspace.imports).toEqual([]);
  expect(unexpectedRequests).toEqual([]);
  await pageLink(page, "Parser Library").click();
  await expect(library(page).getByRole("article", { name: "Main bank" })).toBeVisible();
  await pageLink(page, "Statement imports").click();
  await expect(review(page)).toBeVisible();
});

test("creates and reuses named parsers, then filters and exports persisted JSON", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  await saveNewParser(page, "Household bank", otherIssuer);

  await page.goto("/#transactions");
  await page.reload();
  await expect(transactionRows(saved(page))).toHaveCount(12);
  await expect(button(page, "Choose PDF")).toHaveCount(0);
  await pageLink(page, "Statement imports").click();

  const chooserEvent = page.waitForEvent("filechooser");
  await button(page, "Choose PDF").click();
  const chooser = await chooserEvent;
  await chooser.setFiles({
    name: "second-statement.pdf",
    mimeType: "application/pdf",
    buffer: sampleWithText("Fresh Market", "Corner Store"),
  });
  await button(page, "Preview transactions").click();
  await expect(review(page).getByRole("cell", { name: "Corner Store" })).toBeVisible();
  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toHaveText("Saved 6 transactions under Main bank.");
  await expect(review(page)).toHaveCount(0);
  await expect(saved(page)).toHaveCount(0);

  await page.reload();
  await pageLink(page, "Parser Library").click();
  await library(page).getByRole("link", { name: "Main bank 12 transactions" }).click();
  await expect(transactionRows(saved(page))).toHaveCount(12);
  await expect(saved(page).getByRole("cell", { name: "Corner Store" })).toBeVisible();

  await page.getByLabel("Filter by parser").selectOption({ label: "All parsers" });
  await expect(transactionRows(saved(page))).toHaveCount(18);
  await page.getByLabel("Filter by parser").selectOption({ label: "Household bank" });
  await expect(transactionRows(saved(page))).toHaveCount(6);
  await button(saved(page), "JSON").click();
  const downloadEvent = page.waitForEvent("download");
  await button(saved(page), "Download JSON").click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe("transactions.json");
  const exported = JSON.parse(await readFile(await download.path(), "utf8"));
  const { parserId } = exported[0];
  expect(parserId).toEqual(expect.any(String));
  expect(parserId).not.toBe("");
  expect(exported).toEqual(previewTransactions.map((row) => ({
    ...row, parserId, parserName: "Household bank",
  })));
  expect(JSON.parse(await saved(page).getByLabel("Transaction JSON").innerText())).toEqual(exported);
});

test("validates the file and requires a saved function before opening a preview", async ({ page }) => {
  await button(page, "Preview transactions").click();
  await expect(page.getByRole("alert")).toContainText("Choose a statement PDF first");
  await uploadPdf(page, "statement.pdf", sample);
  await button(page, "Preview transactions").click();
  await expect(page.getByRole("alert")).toContainText("Add a parser function in Parser Library");

  await uploadPdf(page, "notes.txt", Buffer.from("This is not a PDF"), "text/plain");
  await expect(page.getByRole("alert")).toHaveText("Choose a PDF statement.");
  await dropPdfs(page, ["large.pdf"], 25 * 1024 * 1024 + 1);
  await expect(page.getByRole("alert")).toHaveText("Choose a PDF that is 25 MB or smaller.");
  await dropPdfs(page, ["first.pdf", "second.pdf"], 1);
  await expect(page.getByRole("alert")).toHaveText("Choose one statement at a time.");
  await expect(review(page)).toHaveCount(0);
  expect(await storedWorkspace(page)).toBeNull();
});

const rejectedPdfs = [
  ["a broken PDF", Buffer.from("not a valid PDF"), "This PDF could not be opened"],
  ["an unsupported layout", sampleWithText(primaryIssuer, otherIssuer), "No saved parser matched this PDF"],
  [
    "a PDF without selectable text",
    Buffer.from(sample.toString("latin1").replace(/^BT .* ET$/gm, (command) => " ".repeat(command.length)), "latin1"),
    "No selectable text was found",
  ],
  ["a password-protected PDF", protectedPdf, "This PDF is password-protected"],
];

for (const [scenario, buffer, message] of rejectedPdfs) {
  test(`rejects ${scenario} without saving anything`, async ({ page }) => {
    await addParser(page, "Main bank");
    await pageLink(page, "Statement imports").click();
    await uploadPdf(page, "statement.pdf", buffer);
    await button(page, "Preview transactions").click();

    await expect(page.getByRole("alert")).toContainText(message);
    await expect(review(page)).toHaveCount(0);
    expect((await storedWorkspace(page)).imports).toEqual([]);
  });
}

test("shows the readable rows but does not let an incomplete import save", async ({ page }) => {
  await addParser(page, "Main bank");
  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "bad-date.pdf", sampleWithText("05/09/2026", "35/09/2026"));
  await previewStatement(page);

  await expect(review(page).getByRole("alert")).toContainText("Page 1, table row 2");
  await expect(transactionRows(review(page))).toHaveCount(5);
  await expect(button(review(page), "Save transactions")).toBeDisabled();
  expect((await storedWorkspace(page)).imports).toEqual([]);
});

test("duplicates are rejected by parser name or PDF content, even if the PDF was renamed", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  await uploadPdf(page, "renamed.pdf", sample);
  await button(page, "Preview transactions").click();
  await expect(page.getByRole("alert")).toContainText("This PDF has already been imported.");

  const form = await addParserForm(page);
  await form.getByLabel("Parser name").fill(" ＭＡＩＮ ＢＡＮＫ ");
  await form.getByLabel("Parser function", { exact: true }).fill(parserCode);
  await button(form, "Save parser").click();
  await expect(page.getByRole("alert")).toContainText("parser name is already in use");
  expect((await storedWorkspace(page)).imports).toHaveLength(1);
});

test("discards the import without saving and clears the preview when the file changes", async ({ page }) => {
  await addParser(page, "Main bank");
  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "statement.pdf", sample);
  await previewStatement(page);
  await expect(review(page).getByRole("heading")).toBeFocused();
  await button(review(page), "Discard import").click();
  await expect(review(page)).toHaveCount(0);
  await expect(button(page, "Preview transactions")).toBeFocused();
  await expect(button(page, "Choose PDF")).toBeVisible();
  expect((await storedWorkspace(page)).imports).toEqual([]);

  await uploadPdf(page, "statement.pdf", sample);
  await previewStatement(page);
  await uploadPdf(page, "changed.pdf", sample);
  await expect(review(page)).toHaveCount(0);
  expect((await storedWorkspace(page)).imports).toEqual([]);
});

test("keeps the preview on a storage error and allows a clean retry", async ({ page }) => {
  await addParser(page, "Main bank");
  await pageLink(page, "Statement imports").click();
  await page.evaluate((key) => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key) throw new DOMException("Storage is full", "QuotaExceededError");
      return original.call(this, name, value);
    };
    window.restoreStorage = () => { Storage.prototype.setItem = original; };
  }, STORAGE_KEY);

  await uploadPdf(page, "statement.pdf", sample);
  await previewStatement(page);
  await button(review(page), "Save transactions").click();
  await expect(review(page).getByRole("alert")).toContainText("The import could not be saved");
  await expect(transactionRows(review(page))).toHaveCount(6);
  expect((await storedWorkspace(page)).imports).toEqual([]);

  await page.evaluate(() => window.restoreStorage());
  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toHaveText("Saved 6 transactions under Main bank.");
  await pageLink(page, "Parser Library").click();
  await expect(library(page).getByRole("link", { name: "Main bank 6 transactions" })).toHaveCount(1);
});

test("simultaneous saves with different parsers create just one import of a PDF", async ({ page, context }) => {
  await addParser(page, "Main bank");
  await addParser(page, "Second parser");
  await pageLink(page, "Statement imports").click();
  const other = await context.newPage();
  await other.goto("/");
  await Promise.all([page, other].map((tab) => uploadPdf(tab, "statement.pdf", sample)));
  await Promise.all([[page, "Main bank"], [other, "Second parser"]].map(async ([tab, name]) => {
    await button(tab, "Preview transactions").click();
    await button(tab.getByRole("region", { name: "Choose a parser" }), name).click();
    await expect(review(tab)).toBeVisible();
  }));
  await Promise.all([
    button(review(page), "Save transactions").click(),
    button(review(other), "Save transactions").click(),
  ]);

  await expect.poll(async () => {
    const alerts = await Promise.all(
      [page, other].map((tab) => tab.getByRole("alert").allTextContents()),
    );
    return alerts.flat();
  }).toEqual([expect.stringContaining("This PDF has already been imported.")]);
  const workspace = await storedWorkspace(page);
  expect(workspace.imports).toHaveLength(1);
  const winner = workspace.parsers.find(({ id }) => id === workspace.imports[0].parserId);
  for (const tab of [page, other]) {
    await tab.goto("/#transactions");
    await expect(transactionRows(saved(tab))).toHaveCount(6);
    await pageLink(tab, "Parser Library").click();
    await expect(library(tab).getByRole("link", { name: `${winner.name} 6 transactions` })).toHaveCount(1);
  }
});

test("accepts a dropped PDF on a narrow viewport without widening the page", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 750 });
  await addParser(page, "Mobile bank");
  await pageLink(page, "Statement imports").click();
  const file = await page.evaluateHandle((contents) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([contents], "dropped.pdf", { type: "application/pdf" }));
    return transfer;
  }, sample.toString("ascii"));
  try {
    await page.locator(".drop-zone").dispatchEvent("drop", { dataTransfer: file });
  } finally {
    await file.dispose();
  }

  await previewStatement(page);
  await expect(transactionRows(review(page))).toHaveCount(6);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toHaveText("Saved 6 transactions under Mobile bank.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("opens all workspace pages from the navigation at mobile width and restores direct links", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 750 });
  for (const [name, empty] of [
    ["Expenses", "No saved expenses yet"],
    ["Merchants", "No merchants yet"],
    ["Categories & Tags", "No categories yet."],
    ["Parser Library", "No saved parsers yet"],
    ["Statement imports", "Import a statement"],
  ]) {
    const link = pageLink(page, name);
    await link.click();
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
    await expect(page.getByText(empty, { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  }
  await page.goto("/#merchants");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Merchants" })).toBeVisible();
  await expect(button(page, "Choose PDF")).toHaveCount(0);
});

test.describe("touch layout", () => {
  const { deviceScaleFactor, hasTouch, isMobile, userAgent } = devices["Pixel 7"];
  test.use({ deviceScaleFactor, hasTouch, isMobile, userAgent, viewport: { width: 320, height: 750 } });

  async function expectNoHorizontalScrolling(page, width) {
    expect(await page.evaluate(() => ({
      pageWidth: document.documentElement.scrollWidth,
      overflowing: [...document.querySelectorAll(".table-scroll, .json-output, .expense-filters, .parser-editor")]
        .filter((element) => element.clientWidth > 0 && element.scrollWidth > element.clientWidth)
        .map((element) => element.className),
    }))).toEqual({ pageWidth: width, overflowing: [] });
  }

  test("keeps the parser editor, PDF review, archive, expenses and merchants usable on a phone", async ({ page }) => {
    const name = "MainCheckingAccountForGroceriesTravelBillsAndHouseholdCosts";
    const filename = `${"SeptemberCheckingStatement".repeat(4)}.pdf`;
    const navigation = page.getByRole("navigation", { name: "Workspace" });
    const links = navigation.getByRole("link");
    await expect.poll(() => links.evaluateAll((items) =>
      items.every((item) => item.getBoundingClientRect().height >= 44),
    )).toBe(true);
    expect(await navigation.evaluate((element) => getComputedStyle(element).position)).toBe("fixed");

    const form = await addParserForm(page);
    await expect(form.getByRole("heading", { name: "Add a parser" })).toBeFocused();
    await form.getByText("View Claude prompt", { exact: true }).tap();
    await expect(form.getByRole("textbox", { name: "Claude prompt" })).toBeVisible();
    await expectNoHorizontalScrolling(page, 320);
    const nameInput = form.getByLabel("Parser name");
    await expect(nameInput).toHaveCSS("font-size", "16px");
    await nameInput.fill(name);
    await form.getByLabel("Parser function", { exact: true }).fill(parserCode);
    await button(form, "Save parser").tap();
    const parser = library(page).getByRole("article", { name });
    await parser.getByText("View parser code", { exact: true }).tap();
    await expect(parser.getByLabel(`Parser source for ${name}`)).toBeVisible();
    await expectNoHorizontalScrolling(page, 320);

    await pageLink(page, "Statement imports").tap();
    await expect(page.getByText("Select a statement PDF", { exact: true })).toBeVisible();
    const chooserEvent = page.waitForEvent("filechooser");
    await button(page, "Choose PDF").tap();
    await (await chooserEvent).setFiles({ name: filename, mimeType: "application/pdf", buffer: sample });
    await expect(page.getByText(filename, { exact: true })).toBeVisible();
    await button(page, "Preview transactions").tap();
    await expect(transactionRows(review(page))).toHaveCount(6);
    const previewHeading = review(page).getByRole("heading");
    await expect(previewHeading).toBeFocused();
    expect((await previewHeading.boundingBox()).y).toBeLessThan(100);
    await expect(transactionRows(review(page)).first()).toHaveCSS("display", "grid");
    await expect(transactionRows(review(page)).first().getByText("Balance", { exact: true })).toBeVisible();
    await button(review(page), "JSON").tap();
    await expect(review(page).getByLabel("Transaction JSON")).toContainText(filename);
    await expectNoHorizontalScrolling(page, 320);
    await button(review(page), "Save transactions").tap();
    await expect(page.getByRole("status")).toHaveText(`Saved 6 transactions under ${name}.`);
    await pageLink(page, "Parser Library").tap();
    await parser.getByRole("link", { name: `${name} 6 transactions` }).tap();
    await expect(transactionRows(saved(page))).toHaveCount(6);
    await expectNoHorizontalScrolling(page, 320);
    const downloaded = page.waitForEvent("download");
    await button(saved(page), "Download JSON").tap();
    expect((await downloaded).suggestedFilename()).toBe("transactions.json");

    await pageLink(page, "Expenses").tap();
    const expenses = page.getByRole("region", { name: "Expenses table" });
    await expect(transactionRows(expenses)).toHaveCount(4);
    const month = page.getByRole("combobox", { name: "Month", exact: true });
    await month.selectOption({ label: "September 2026" });
    const firstExpense = transactionRows(expenses).first();
    await expect(firstExpense.getByText(filename, { exact: true })).toHaveCount(0);
    await firstExpense.getByRole("button", { name: /^Show details for/ }).tap();
    await expect(firstExpense.getByText("Statement:", { exact: true })).toBeVisible();
    await expect(firstExpense.getByText(filename, { exact: true })).toBeVisible();
    await expectNoHorizontalScrolling(page, 320);

    await pageLink(page, "Merchants").tap();
    const merchants = page.getByRole("region", { name: "Merchant directory" });
    const market = button(merchants, "Show details for Fresh Market");
    await expect(transactionRows(merchants).first()).toHaveCSS("display", "grid");
    expect((await market.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await expectNoHorizontalScrolling(page, 320);
    await market.tap();
    await merchants.getByRole("region", { name: "Details for Fresh Market" }).getByRole("link", { name: "View expenses" }).tap();
    await expect(transactionRows(expenses)).toHaveCount(1);

    for (const width of [390, 720, 768, 1024]) {
      await page.setViewportSize({ width, height: 820 });
      await expect(transactionRows(expenses).first()).toBeVisible();
      await expectNoHorizontalScrolling(page, width);
    }
  });
});

test("lists all saved debits as expenses and leaves credits in the transaction archive", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  await saveNewParser(page, "Household bank", otherIssuer);
  await pageLink(page, "Expenses").click();

  const expenses = page.getByRole("region", { name: "All expenses" });
  await expect(transactionRows(expenses)).toHaveCount(8);
  await expect(expenses.getByText("₹9,138.00", { exact: true })).toBeVisible();
  await expect(expenses.getByRole("cell", { name: "Salary credit" })).toHaveCount(0);
  await expect(expenses.getByRole("cell", { name: "Online purchase refund" })).toHaveCount(0);
  await expect(expenses.getByRole("columnheader", { name: "Statement", exact: true })).toHaveCount(0);
  await expect(expenses.getByRole("columnheader", { name: "Parser", exact: true })).toHaveCount(0);
  await expect(transactionRows(expenses).first()).toContainText("Electricity bill");

  const rows = transactionRows(expenses);
  const bands = await rows.evaluateAll((items) => items.map((row) => getComputedStyle(row).backgroundColor));
  const [firstBand, , secondBand] = bands;
  expect(firstBand).not.toBe(secondBand);
  expect(bands).toEqual([firstBand, firstBand, secondBand, secondBand, firstBand, firstBand, secondBand, secondBand]);
  const stripedRow = rows.nth(2);
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 750 });
    const collapsedHeight = (await stripedRow.boundingBox()).height;
    await stripedRow.getByRole("button", { name: /^Show details for/ }).click();
    const details = stripedRow.getByRole("region", { name: /^Details for/ });
    await expect(details).toBeVisible();
    await expect(details.locator("dd")).toContainText(["statement.pdf", /Main bank|Household bank/]);
    await expect(details.locator("hr")).toBeVisible();
    await expect(details.locator("dl").first()).toHaveCSS("display", "grid");
    const source = details.locator(".merchant-source-values");
    const sourceBox = await source.boundingBox();
    const statementLabel = await source.getByText("Statement:", { exact: true }).boundingBox();
    const statementValue = await source.locator("dd").first().boundingBox();
    const parserLabel = await source.getByText("Parser:", { exact: true }).boundingBox();
    expect(statementLabel.x).toBeCloseTo(sourceBox.x, 0);
    expect(statementValue.x).toBeGreaterThan(statementLabel.x + statementLabel.width);
    expect(statementValue.y).toBeLessThan(statementLabel.y + statementLabel.height);
    if (width === 1280) {
      expect(parserLabel.y).toBe(statementLabel.y);
      expect(parserLabel.x - statementValue.x - statementValue.width).toBeCloseTo(40, 0);
    } else {
      expect(parserLabel.y).toBeGreaterThan(statementValue.y + statementValue.height);
      expect(parserLabel.x).toBe(statementLabel.x);
    }
    const edit = await button(stripedRow, "Edit expense").boundingBox();
    const remove = await button(stripedRow, "Delete expense").boundingBox();
    const amount = await stripedRow.locator(".amount").evaluate((cell) => {
      const range = document.createRange();
      range.selectNodeContents(cell);
      return range.getBoundingClientRect().toJSON();
    });
    expect(edit.y).toBe(remove.y);
    expect(Math.abs(edit.y + edit.height / 2 - amount.y - amount.height / 2)).toBeLessThan(2);
    expect(edit.x - amount.right).toBeGreaterThanOrEqual(44);
    await expect(rows).toHaveCount(8);
    await expect(stripedRow).toHaveCSS("background-color", secondBand);
    await expect(details).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(details).toHaveCSS("border-radius", "10px");
    const expandedRow = await stripedRow.boundingBox();
    const panel = await details.boundingBox();
    expect(expandedRow.height).toBeGreaterThan(collapsedHeight);
    expect(panel.width).toBeGreaterThan(expandedRow.width - 56);
    const startInset = panel.x - expandedRow.x;
    const endInset = expandedRow.x + expandedRow.width - panel.x - panel.width;
    expect(startInset).toBeGreaterThan(endInset);
    await stripedRow.getByRole("button", { name: /^Hide details for/ }).click();
    await expect(details).toHaveCount(0);
  }
  await expect(rows.nth(1)).toHaveCSS("background-color", firstBand);
  await expect(rows.nth(2)).toHaveCSS("background-color", secondBand);
  await expect(rows.nth(2)).toHaveCSS("margin-top", "14px");

  await page.goto("/#transactions");
  await expect(transactionRows(saved(page))).toHaveCount(12);
  await expect(saved(page).getByRole("cell", { name: "Salary credit" })).toHaveCount(2);
});

test("counts exact overlaps one-to-one in spending and preserves all statement rows", async ({ page }) => {
  await addParser(page, "Main bank", `${parserCode.replace("function parseStatement(", "function parseFixture(")}
    function parseStatement(pages) {
      const statement = parseFixture(pages);
      if (!statement) return null;
      const row = statement.transactions.find(({ description }) => description === "Fresh Market");
      const exact = { ...row, time: "09:30:00", reference: "000123" };
      const marker = statement.transactions[2].description;
      const transactions = marker === "Mobile Bill"
        ? [exact, exact, { ...exact, time: "16:45:00" }, { ...exact, reference: "000456" },
          { ...exact, balance: "60000.00" }, row]
        : marker === "MOBILE BILL" ? [exact] : [exact, row];
      return { ...statement, accountId: marker === "MOBILE BILL" ? "test-account-02" : "test-account-01", transactions };
    }
  `);
  await pageLink(page, "Statement imports").click();

  for (const [name, pdf, rowCount] of [
    ["first.pdf", sample, 2],
    ["overlap.pdf", sampleWithText("Mobile bill", "Mobile Bill"), 6],
    ["other-account.pdf", sampleWithText("Mobile bill", "MOBILE BILL"), 1],
  ]) {
    await uploadPdf(page, name, pdf);
    await previewStatement(page);
    await expect(transactionRows(review(page))).toHaveCount(rowCount);
    await button(review(page), "Save transactions").click();
    await expect(page.getByRole("status")).toContainText(`Saved ${rowCount} transaction`);
  }

  const { imports } = await storedWorkspace(page);
  expect(imports.map(({ transactions }) => transactions.length)).toEqual([1, 6, 2]);
  expect(imports[1].transactions[0]).toMatchObject({ time: "09:30:00", reference: "000123" });
  expect(imports[1].transactions[0]).toEqual(imports[1].transactions[1]);

  await pageLink(page, "Expenses").click();
  await page.reload();
  const expenses = page.getByRole("region", { name: "All expenses" });
  await expect(transactionRows(expenses)).toHaveCount(8);
  await expect(expenses.getByText("₹10,000.00", { exact: true })).toBeVisible();
  await expect(expenses.getByText("16:45:00", { exact: true })).toHaveCount(1);

  await pageLink(page, "Merchants").click();
  const market = page.getByRole("row", { name: /Fresh Market/ });
  await expect(market.getByRole("cell", { name: "8", exact: true })).toBeVisible();
  await expect(market.getByRole("cell", { name: "₹10,000.00" })).toBeVisible();

  await page.goto("/#transactions");
  await expect(transactionRows(saved(page))).toHaveCount(9);
});

test("searches expense descriptions, parser names and PDFs, and sorts by date and amount", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  await pageLink(page, "Expenses").click();

  const expenses = page.getByRole("region", { name: "All expenses" });
  const search = expenses.getByRole("searchbox", { name: "Search expenses" });
  await search.fill("  fReSh   MARKET  ");
  await expect(transactionRows(expenses)).toHaveCount(1);
  await expect(expenses.getByRole("cell", { name: "Fresh Market" })).toBeVisible();
  await expect(expenses.getByText("₹1,250.00", { exact: true })).toBeVisible();
  await expect(search).toBeFocused();

  for (const value of ["MAIN bank", "statement.pdf"]) {
    await search.fill(value);
    await expect(transactionRows(expenses)).toHaveCount(4);
  }
  await search.fill("no matching text");
  await expect(expenses.getByText("No matching expenses")).toBeVisible();
  await expect(expenses.getByText("Total spent")).toHaveCount(0);
  await button(expenses, "Reset").click();
  await expect(search).toHaveValue("");
  await expect(transactionRows(expenses)).toHaveCount(4);

  const sort = expenses.getByRole("combobox", { name: "Sort by" });
  for (const [label, first, last] of [
    ["Oldest first", "Fresh Market", "Electricity bill"],
    ["Highest amount", "Electricity bill", "Metro card top-up"],
    ["Lowest amount", "Metro card top-up", "Electricity bill"],
    ["Newest first", "Electricity bill", "Fresh Market"],
  ]) {
    await sort.selectOption({ label });
    await expect(transactionRows(expenses).first()).toContainText(first);
    await expect(transactionRows(expenses).last()).toContainText(last);
  }
});

test("filters by transaction month, parser and merchant and recalculates spending", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  await addParser(page, "Household bank", parserCode.replaceAll(primaryIssuer, otherIssuer));
  await pageLink(page, "Statement imports").click();
  const october = sample.toString("ascii")
    .replaceAll("/09/2026", "/10/2026")
    .replace("30/10/2026", "31/10/2026")
    .replace("Fresh Market", "Corner Store")
    .replace(primaryIssuer, otherIssuer);
  await uploadPdf(page, "october.pdf", Buffer.from(october));
  await previewStatement(page);
  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toHaveText("Saved 6 transactions under Household bank.");
  await page.setViewportSize({ width: 320, height: 750 });
  await pageLink(page, "Expenses").click();

  const filters = page.getByRole("group", { name: "Expense filters" });
  const month = filters.getByRole("combobox", { name: "Month" });
  const parser = filters.getByRole("combobox", { name: "Parser" });
  const merchant = filters.getByRole("combobox", { name: "Merchant" });
  const table = page.getByRole("region", { name: "Expenses table" });
  await expect(month.getByRole("option")).toHaveText(["All months", "October 2026", "September 2026"]);
  await month.selectOption({ label: "September 2026" });
  await expect(transactionRows(table)).toHaveCount(4);
  await expect(table.getByRole("cell", { name: "Fresh Market" })).toBeVisible();
  await expect(table.getByRole("cell", { name: "Corner Store" })).toHaveCount(0);
  await expect(page.getByText("₹4,569.00", { exact: true })).toBeVisible();

  await month.selectOption({ label: "October 2026" });
  await parser.selectOption({ label: "Main bank" });
  await expect(page.getByText("No matching expenses")).toBeVisible();
  await parser.selectOption({ label: "Household bank" });
  await merchant.selectOption({ label: "Corner Store" });
  await expect(transactionRows(table)).toHaveCount(1);
  await expect(page.getByText("₹1,250.00", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await page.reload();
  await expect(month).toHaveValue("2026-10");
  await expect(merchant).toHaveValue("corner store");
  await expect(transactionRows(table)).toHaveCount(1);
  await button(filters, "Reset").click();
  await expect(transactionRows(table)).toHaveCount(8);
  await expect(page.getByText("₹9,138.00", { exact: true })).toBeVisible();
});

test("groups merchant descriptions, sums spending, and opens the linked expenses", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  await uploadPdf(page, "next.pdf", sampleWithText("Fresh Market", "FRESH MARKET"));
  await button(page, "Preview transactions").click();
  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toHaveText("Saved 6 transactions under Main bank.");
  await pageLink(page, "Merchants").click();

  const directory = page.getByRole("region", { name: "Merchant directory" });
  await expect(transactionRows(directory)).toHaveCount(4);
  const market = directory.getByRole("row", { name: /fresh market/i });
  await expect(market.getByRole("cell", { name: "2", exact: true })).toBeVisible();
  await expect(market.getByRole("cell", { name: "₹2,500.00" })).toBeVisible();
  await market.getByRole("cell", { name: "2", exact: true }).click();
  const details = market.getByRole("region", { name: "Details for Fresh Market" });
  await expect(details).toBeVisible();
  await expect(transactionRows(directory)).toHaveCount(4);
  await details.getByRole("link", { name: "View expenses" }).click();
  await expect(page).toHaveURL(/#expenses\?merchant=fresh%20market$/);
  const expenses = page.getByRole("region", { name: /expenses at fresh market/i });
  await expect(transactionRows(expenses)).toHaveCount(2);
  await page.reload();
  await expect(transactionRows(expenses)).toHaveCount(2);
  await page.getByRole("link", { name: "Show all expenses" }).click();
  await expect(transactionRows(page.getByRole("region", { name: "All expenses" }))).toHaveCount(8);
});

test("expands and edits shared merchant details in modal forms on both pages", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  await uploadPdf(page, "second.pdf", sampleWithText("Mobile bill", "MOBILE BILL"));
  await previewStatement(page);
  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toHaveText("Saved 6 transactions under Main bank.");
  await page.setViewportSize({ width: 320, height: 750 });
  await pageLink(page, "Merchants").click();
  const directory = page.getByRole("region", { name: "Merchant directory" });

  const market = directory.getByRole("row", { name: /Fresh Market/ });
  const collapsedHeight = (await market.boundingBox()).height;
  await expect(market.getByTitle("Additional merchant details")).toHaveCount(0);
  await button(market, "Show details for Fresh Market").click();
  let details = market.getByRole("region", { name: "Details for Fresh Market" });
  await expect(details.locator("dl")).toHaveText("TitleFresh Market");
  await expect(transactionRows(directory)).toHaveCount(4);
  expect((await market.boundingBox()).height).toBeGreaterThan(collapsedHeight);
  await button(market, "Edit merchant").click();
  const modal = page.getByRole("dialog", { name: "Edit merchant" });
  const form = modal.getByRole("form", { name: "Edit merchant" });
  expect(await modal.evaluate((dialog) => dialog.matches(":modal"))).toBe(true);
  await expect(form.getByLabel("Title", { exact: true })).toBeFocused();
  await expect(form.getByLabel("Title", { exact: true })).toHaveValue("Fresh Market");
  await expect(form.getByLabel("Nickname (optional)")).toHaveValue("");
  await form.getByLabel("Title", { exact: true }).fill("Fresh Market India");
  await form.getByLabel("Nickname (optional)").fill("Groceries");
  await button(form, "Add field").click();
  await form.getByLabel("Field name 1").fill("Location");
  await form.getByLabel("Field value 1").fill("Kochi");
  await button(form, "Add field").click();
  await form.getByLabel("Field name 2").fill("Department");
  await form.getByLabel("Field value 2").fill("Food");
  await button(form, "Save merchant").click();
  await expect(modal).toHaveCount(0);

  details = directory.getByRole("region", { name: "Details for Groceries" });
  await expect(details.locator("dl")).toHaveCount(1);
  await expect(details.locator(".merchant-values dt")).toHaveText(["Title", "Merchant", "Location", "Department"]);
  await expect(details.locator("dd")).toHaveText(["Groceries", "Fresh Market India", "Kochi", "Food"]);
  const fieldPositions = await details.locator(".merchant-values > div").evaluateAll((fields) => fields.map((field) => ({
    label: field.querySelector("dt").getBoundingClientRect().toJSON(),
    value: field.querySelector("dd").getBoundingClientRect().toJSON(),
    labelWeight: getComputedStyle(field.querySelector("dt")).fontWeight,
    valueWeight: getComputedStyle(field.querySelector("dd")).fontWeight,
  })));
  for (const { label, value, labelWeight, valueWeight } of fieldPositions) {
    expect(value.x).toBe(label.x);
    expect(value.top).toBeGreaterThan(label.bottom);
    expect(labelWeight).toBe("700");
    expect(valueWeight).toBe("400");
  }
  expect(fieldPositions[1].label.x).toBeGreaterThan(fieldPositions[0].label.x);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await button(directory, "Hide details for Groceries").click();
  await expect(details).toHaveCount(0);
  await expect(button(directory, "Show details for Groceries").getByTitle("Additional merchant details")).toBeVisible();

  await page.reload();
  await button(directory, "Show details for Groceries").click();
  await details.getByRole("link", { name: "View expenses" }).click();
  const expenses = page.getByRole("region", { name: "Expenses at Groceries" });
  await expect(button(expenses, "Show details for Groceries")).toHaveCount(2);
  await expect(expenses.getByTitle("Additional merchant details")).toHaveCount(2);
  await expect(page).toHaveURL(/merchant=fresh%20market$/);
  const expenseRow = transactionRows(expenses).first();
  await expenseRow.getByRole("cell", { name: "−₹1,250.00" }).click();
  const expenseDetails = expenses.getByRole("region", { name: "Details for Groceries" });
  const expenseFields = expenseDetails.locator("dl").first().locator("dd");
  await expect(expenseFields).toHaveText(["Groceries", "Fresh Market India", "Kochi", "Food"]);
  await expect(expenseDetails.getByText("Statement description:", { exact: true })).toBeVisible();
  await expect(expenseDetails.getByText("Fresh Market", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 750 });
  const amountCell = await expenseRow.locator(".amount").boundingBox();
  const editIcon = await button(expenseRow, "Edit expense").boundingBox();
  expect(editIcon.x - amountCell.x - amountCell.width).toBeGreaterThanOrEqual(24);
  expect((await expenseDetails.getByText("Department", { exact: true }).boundingBox()).x).toBeGreaterThan(amountCell.x);
  await page.setViewportSize({ width: 320, height: 750 });

  await button(expenseRow, "Edit expense").click();
  const expenseModal = page.getByRole("dialog", { name: "Edit expense" });
  const expenseForm = expenseModal.getByRole("form", { name: "Edit expense" });
  expect(await expenseModal.evaluate((dialog) => dialog.matches(":modal"))).toBe(true);
  const beforeCancel = await storedWorkspace(page);
  await expenseForm.getByLabel("Nickname (optional)").fill("Unsaved nickname");
  await button(expenseForm, "Remove field 2").click();
  await button(expenseForm, "Cancel").click();
  await expect(expenseModal).toHaveCount(0);
  await expect(button(expenseRow, "Edit expense")).toBeFocused();
  expect(await storedWorkspace(page)).toEqual(beforeCancel);
  await expect(expenseFields).toHaveText(["Groceries", "Fresh Market India", "Kochi", "Food"]);

  await button(expenseRow, "Edit expense").click();
  await expenseForm.getByLabel("Nickname (optional)").fill("Weekly shop");
  await expenseForm.getByLabel("Field value 1").fill("Ernakulam");
  await button(expenseForm, "Save expense").click();
  const renamedExpenses = page.getByRole("region", { name: "Expenses at Weekly shop" });
  await expect(button(renamedExpenses, "Hide details for Weekly shop")).toBeVisible();
  await expect(button(renamedExpenses, "Show details for Weekly shop")).toBeVisible();
  await expect(renamedExpenses.getByRole("region", { name: "Details for Weekly shop" }).locator("dl").first().locator("dd"))
    .toHaveText(["Weekly shop", "Fresh Market India", "Ernakulam", "Food"]);

  await pageLink(page, "Merchants").click();
  await button(directory, "Show details for Weekly shop").click();
  details = directory.getByRole("region", { name: "Details for Weekly shop" });
  const renamedMerchant = directory.getByRole("row", { name: /Weekly shop/ });
  await button(renamedMerchant, "Edit merchant").click();
  await expect(form.getByLabel("Field value 1")).toHaveValue("Ernakulam");
  await form.getByLabel("Title", { exact: true }).fill("Unsaved title");
  await modal.press("Escape");
  await expect(modal).toHaveCount(0);
  await expect(details.locator("dd")).toHaveText(["Weekly shop", "Fresh Market India", "Ernakulam", "Food"]);
  await button(renamedMerchant, "Edit merchant").click();
  await form.getByLabel("Nickname (optional)").clear();
  await button(form, "Remove field 2").click();
  await button(form, "Save merchant").click();
  details = directory.getByRole("region", { name: "Details for Fresh Market India" });
  await expect(details.locator("dt")).toHaveText(["Title", "Location"]);
  await expect(button(directory, "Hide details for Fresh Market India")).toBeVisible();

  await button(directory.getByRole("row", { name: /Fresh Market India/ }), "Edit merchant").click();
  for (const [index, name] of ["Payment", "Time", "Order", "Item"].entries()) {
    await button(form, "Add field").click();
    await form.getByLabel(`Field name ${index + 2}`).fill(name);
  }
  const body = modal.locator(".merchant-modal-body");
  expect(await body.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
  const addField = await button(form, "Add field").boundingBox();
  const saveMerchant = await button(form, "Save merchant").boundingBox();
  const cancel = await button(form, "Cancel").boundingBox();
  expect(addField.y + addField.height).toBeLessThan(saveMerchant.y);
  expect(saveMerchant.y).toBe(cancel.y);
  await body.evaluate((element) => { element.scrollTop = 0; });
  expect(await button(form, "Add field").boundingBox()).toEqual(addField);
  await button(form, "Save merchant").click();
  await expect(details.locator("dt")).toHaveCount(6);

  for (const [width, expectedRows] of [[1280, [5, 1]], [320, [2, 2, 2]]]) {
    await page.setViewportSize({ width, height: 750 });
    const fieldsPerRow = await details.locator(".merchant-values > div").evaluateAll((fields) => {
      const rows = new Map();
      for (const field of fields) {
        const { top } = field.getBoundingClientRect();
        rows.set(top, (rows.get(top) ?? 0) + 1);
      }
      return [...rows.values()];
    });
    expect(fieldsPerRow).toEqual(expectedRows);
  }
});

test("confirms bulk deletion across all parsers and keeps parsers and merchant details", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  await saveNewParser(page, "Household bank", otherIssuer);
  await pageLink(page, "Merchants").click();
  await button(page, "Show details for Fresh Market").click();
  await button(page.getByRole("row", { name: /Fresh Market/ }), "Edit merchant").click();
  const form = page.getByRole("form", { name: "Edit merchant" });
  await form.getByLabel("Nickname (optional)").fill("Groceries");
  await button(form, "Save merchant").click();
  await expect(button(page, "Hide details for Groceries")).toBeVisible();
  const before = await storedWorkspace(page);

  await pageLink(page, "Statement imports").click();
  await page.getByRole("link", { name: "Manage saved statements" }).click();
  await page.getByLabel("Filter by parser").selectOption({ label: "Main bank" });
  await expect(transactionRows(saved(page))).toHaveCount(6);

  const deleteAll = button(saved(page), "Delete all imported statements");
  const confirm = page.getByRole("dialog", { name: "Delete all imported statements?" });
  await deleteAll.click();
  await expect(confirm).toBeVisible();
  await expect(button(confirm, "Cancel")).toBeFocused();
  await button(confirm, "Cancel").click();
  expect(await storedWorkspace(page)).toEqual(before);

  await deleteAll.click();
  await button(confirm, "Delete all statements").click();
  await expect(saved(page).getByRole("status")).toHaveText("All imported statements deleted.");
  await expect(saved(page).getByText("No transactions to show")).toBeVisible();
  await expect(deleteAll).toBeDisabled();
  expect(await storedWorkspace(page)).toEqual({ ...before, imports: [] });

  await pageLink(page, "Expenses").click();
  await expect(page.getByText("No saved expenses yet")).toBeVisible();
  await pageLink(page, "Merchants").click();
  await expect(page.getByText("No merchants yet")).toBeVisible();
  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "statement.pdf", sample);
  await previewStatement(page);
});

test("creates, assigns, edits and deletes categories and coloured tags", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  await pageLink(page, "Categories & Tags").click();
  const categories = page.getByRole("region", { name: "Categories", exact: true });
  const tags = page.getByRole("region", { name: "Tags", exact: true });
  await button(categories, "Add category").click();
  let dialog = page.getByRole("dialog", { name: "Add category", exact: true });
  await dialog.getByLabel("Category title").fill("Everyday");
  await button(dialog, "Save category").click();
  await expect(categories.getByText("Everyday", { exact: true })).toBeVisible();

  await button(tags, "Add tag").click();
  dialog = page.getByRole("dialog", { name: "Add tag", exact: true });
  await dialog.getByLabel("Tag name").fill("Recurring");
  await dialog.getByLabel("Tag colour").fill("#14866d");
  await button(dialog, "Save tag").click();
  await expect(tags.getByText("Recurring", { exact: true })).toBeVisible();

  await pageLink(page, "Merchants").click();
  const merchant = page.getByRole("row", { name: /Fresh Market/ });
  await button(merchant, "Edit merchant").click();
  const editor = page.getByRole("dialog", { name: "Edit merchant", exact: true });
  const categoryPicker = editor.getByRole("combobox", { name: "Category", exact: true });
  const tagPicker = editor.getByRole("combobox", { name: "Tags", exact: true });
  await expect(editor.getByRole("button", { name: /^(Add|New) (category|tag)/ })).toHaveCount(0);
  await categoryPicker.fill("day");
  await expect(editor.getByRole("option", { name: "Everyday" })).toBeVisible();
  await expect(editor.getByRole("button", { name: /^Add category/ })).toHaveCount(0);
  await categoryPicker.press("ArrowDown");
  await categoryPicker.press("Enter");
  await expect(categoryPicker).toHaveValue("Everyday");
  await tagPicker.fill("curr");
  await editor.getByRole("option", { name: "Recurring" }).click();
  await tagPicker.fill("Recurring");
  await expect(editor.getByRole("button", { name: /^Add tag/ })).toHaveCount(0);
  await expect(editor.getByText("Matching tags are already selected.")).toBeVisible();
  await categoryPicker.fill("Groceries");
  await button(editor, "Add category “Groceries”").click();
  await expect(categoryPicker).toHaveValue("Groceries");
  await categoryPicker.click();
  await expect(editor.getByRole("listbox", { name: "Matching categories" }).getByRole("option"))
    .toHaveText(["Everyday", "Groceries"]);
  await button(editor, "Clear category").click();
  await expect(categoryPicker).toHaveValue("");
  await categoryPicker.click();
  await editor.getByRole("option", { name: "Groceries", exact: true }).click();
  await expect(categoryPicker).toHaveValue("Groceries");
  await tagPicker.fill("Voucher");
  await expect(editor.getByLabel("Tag colour")).toHaveCount(0);
  await button(editor, "Add tag “Voucher”").click();
  const tagControl = editor.locator(".label-control").filter({ has: page.getByRole("combobox", { name: "Tags", exact: true }) });
  await expect(tagControl.locator(".tag-pill")).toHaveText(["Recurring", "Voucher"]);
  await expect(tagControl.locator(".tag-pill").filter({ hasText: "Voucher" })).toHaveCSS("--tag-color", "#6043cd");
  await button(tagControl, "Remove tag Recurring").click();
  await expect(tagControl.locator(".tag-pill")).toHaveText(["Voucher"]);
  await tagPicker.fill("curr");
  await editor.getByRole("option", { name: "Recurring" }).click();
  await expect(tagControl.locator(".tag-pill")).toHaveText(["Recurring", "Voucher"]);
  await button(editor, "Save merchant").click();
  await expect(editor).toHaveCount(0);

  await expect(button(merchant, "Show details for Fresh Market").getByTitle("Additional merchant details")).toBeVisible();
  await button(merchant, "Show details for Fresh Market").click();
  const details = merchant.getByRole("region", { name: "Details for Fresh Market" });
  await expect(details.locator("dl").first().locator("dt")).toHaveText(["Title", "Category", "Tags"]);
  await expect(details.locator("dl").first()).toContainText("Groceries");
  await expect(details.locator("dl").first()).not.toContainText("Everyday");
  await expect(details.locator(".tag-pill")).toHaveText(["Recurring", "Voucher"]);

  await pageLink(page, "Categories & Tags").click();
  await button(categories, "Edit category Groceries").click();
  dialog = page.getByRole("dialog", { name: "Edit category", exact: true });
  await dialog.getByLabel("Category title").fill("Food");
  await button(dialog, "Save category").click();
  await button(tags, "Edit tag Voucher").click();
  dialog = page.getByRole("dialog", { name: "Edit tag", exact: true });
  await dialog.getByLabel("Tag name").fill("Coupon");
  await dialog.getByLabel("Tag colour").fill("#224466");
  await button(dialog, "Save tag").click();
  await expect(tags.getByText("Coupon", { exact: true })).toBeVisible();

  await pageLink(page, "Merchants").click();
  await button(merchant, "Show details for Fresh Market").click();
  await expect(merchant.getByText("Food", { exact: true })).toBeVisible();
  const coupon = merchant.locator(".tag-pill").filter({ hasText: "Coupon" });
  await expect(coupon).toHaveCSS("--tag-color", "#224466");

  await pageLink(page, "Categories & Tags").click();
  await button(tags, "Delete tag Coupon").click();
  dialog = page.getByRole("dialog", { name: "Delete tag “Coupon”?" });
  await button(dialog, "Cancel").click();
  await expect(tags.getByText("Coupon", { exact: true })).toBeVisible();
  await button(tags, "Delete tag Coupon").click();
  await button(dialog, "Delete tag").click();
  await button(categories, "Delete category Food").click();
  dialog = page.getByRole("dialog", { name: "Delete category “Food”?" });
  await button(dialog, "Delete category").click();

  await pageLink(page, "Merchants").click();
  await button(merchant, "Show details for Fresh Market").click();
  await expect(merchant.getByText("Food", { exact: true })).toHaveCount(0);
  await expect(merchant.locator(".tag-pill")).toHaveText(["Recurring"]);
});

test("snapshots merchant defaults only for new expenses and keeps individual edits separate", async ({ page }) => {
  const code = `${parserCode.replace("function parseStatement(", "function parseFixture(")}
    function parseStatement(pages) {
      const statement = parseFixture(pages);
      if (!statement) return null;
      const debit = statement.transactions.find(({ description }) => description === "Fresh Market");
      const marker = statement.transactions[2].description;
      const count = marker === "Mobile Bill" ? 2 : marker === "MOBILE BILL" ? 3 : 1;
      return {
        ...statement,
        accountId: "inheritance-test",
        transactions: Array.from({ length: count }, (_, index) => ({ ...debit, reference: String(index + 1) })),
      };
    }
  `;
  await addParser(page, "Main bank", code);

  async function importStatement(name, pdf, count) {
    await pageLink(page, "Statement imports").click();
    await uploadPdf(page, name, pdf);
    await previewStatement(page);
    await expect(transactionRows(review(page))).toHaveCount(count);
    await button(review(page), "Save transactions").click();
    await expect(page.getByRole("status")).toContainText(`Saved ${count} transaction`);
  }

  async function addLabels(editor, category, tag) {
    await editor.getByRole("combobox", { name: "Category", exact: true }).fill(category);
    await button(editor, `Add category “${category}”`).click();
    await editor.getByRole("combobox", { name: "Tags", exact: true }).fill(tag);
    await button(editor, `Add tag “${tag}”`).click();
  }

  const merchant = page.getByRole("row", { name: /Fresh Market/ });
  const merchantEditor = page.getByRole("dialog", { name: "Edit merchant" });
  const expenseEditor = page.getByRole("dialog", { name: "Edit expense" });
  const expense = (reference) => page.getByRole("row", { name: new RegExp(`Ref: ${reference}\\b`) });

  await importStatement("first.pdf", sample, 1);
  await pageLink(page, "Merchants").click();
  await button(merchant, "Edit merchant").click();
  await addLabels(merchantEditor, "Groceries", "Weekly");
  await button(merchantEditor, "Save merchant").click();
  await expect(merchantEditor).toHaveCount(0);
  const { merchantDetails } = await storedWorkspace(page);

  await importStatement("overlap.pdf", sampleWithText("Mobile bill", "Mobile Bill"), 2);
  await pageLink(page, "Expenses").click();
  await button(expense(1), "Edit expense").click();
  await expect(expenseEditor.getByRole("combobox", { name: "Category", exact: true })).toHaveValue("");
  await expect(expenseEditor.locator(".tag-pill")).toHaveCount(0);
  await addLabels(expenseEditor, "Personal", "Review later");
  await button(expenseEditor, "Save expense").click();
  await expect(expenseEditor).toHaveCount(0);
  expect((await storedWorkspace(page)).merchantDetails).toEqual(merchantDetails);

  await pageLink(page, "Merchants").click();
  await button(merchant, "Edit merchant").click();
  await button(merchantEditor, "Remove tag Weekly").click();
  await addLabels(merchantEditor, "Work", "Future");
  await button(merchantEditor, "Save merchant").click();
  await expect(merchantEditor).toHaveCount(0);

  await importStatement("latest.pdf", sampleWithText("Mobile bill", "MOBILE BILL"), 3);
  await pageLink(page, "Expenses").click();
  await page.reload();
  for (const [reference, category, tag] of [
    [1, "Personal", "Review later"],
    [2, "Groceries", "Weekly"],
    [3, "Work", "Future"],
  ]) {
    const row = expense(reference);
    await button(row, "Show details for Fresh Market").click();
    const details = row.getByRole("region", { name: "Details for Fresh Market" });
    await expect(details.locator("dl").first().locator("dd")).toHaveText(["Fresh Market", category, tag]);
  }
});

test("confirms row deletions and preserves imported statement rows", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  const before = await storedWorkspace(page);
  await pageLink(page, "Expenses").click();
  const expense = page.getByRole("row", { name: /Fresh Market/ });
  await button(expense, "Delete expense").click();
  let dialog = page.getByRole("dialog", { name: "Delete expense?" });
  await button(dialog, "Cancel").click();
  await expect(expense).toBeVisible();
  await button(expense, "Delete expense").click();
  await button(dialog, "Delete expense").click();
  await expect(expense).toHaveCount(0);

  await pageLink(page, "Merchants").click();
  const merchant = page.getByRole("row", { name: /Mobile bill/ });
  await button(merchant, "Delete merchant").click();
  dialog = page.getByRole("dialog", { name: "Delete merchant?" });
  await button(dialog, "Delete merchant").click();
  await expect(merchant).toHaveCount(0);
  await page.reload();
  await expect(merchant).toHaveCount(0);

  await pageLink(page, "Expenses").click();
  await expect(page.getByRole("row", { name: /Mobile bill/ })).toBeVisible();
  await expect(expense).toHaveCount(0);
  await page.goto("/#transactions");
  await expect(transactionRows(saved(page))).toHaveCount(6);
  expect((await storedWorkspace(page)).imports).toEqual(before.imports);
});

test("selects visible expenses and applies bulk labels, exports and confirmed deletion", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await saveNewParser(page, "Main bank");
  const originalImports = (await storedWorkspace(page)).imports;
  await page.evaluate((key) => {
    const workspace = JSON.parse(localStorage.getItem(key));
    workspace.categories = ["Bills", "Dining", "Fuel", "Health", "Travel"].map((title) => ({ id: title, title }));
    localStorage.setItem(key, JSON.stringify(workspace));
  }, STORAGE_KEY);
  await page.reload();
  await page.setViewportSize({ width: 320, height: 750 });
  await pageLink(page, "Expenses").click();
  const expenses = page.getByRole("region", { name: "All expenses" });
  const selectAll = expenses.getByRole("checkbox", { name: "Select all visible expenses" });
  const selectedRows = expenses.getByRole("checkbox", { name: /^Select expense for /, checked: true });
  const fresh = expenses.getByRole("checkbox", { name: /Select expense for Fresh Market/ });
  const metro = expenses.getByRole("checkbox", { name: /Select expense for Metro card top-up/ });

  await fresh.check();
  await expect(selectAll).toHaveJSProperty("indeterminate", true);
  await expect(expenses.getByRole("region", { name: "Details for Fresh Market" })).toHaveCount(0);
  await selectAll.check();
  await expect(selectedRows).toHaveCount(4);
  await selectAll.uncheck();
  await expect(selectedRows).toHaveCount(0);

  const search = expenses.getByRole("searchbox", { name: "Search expenses" });
  await search.fill("Fresh Market");
  await selectAll.check();
  await expect(selectedRows).toHaveCount(1);
  await search.clear();
  await expect(selectedRows).toHaveCount(0);

  await button(expenses.getByRole("row", { name: /Fresh Market/ }), "Edit expense").click();
  const editor = page.getByRole("dialog", { name: "Edit expense" });
  await editor.getByRole("combobox", { name: "Tags" }).fill("Existing tag");
  await button(editor, "Add tag “Existing tag”").click();
  await button(editor, "Save expense").click();

  await fresh.check();
  await metro.check();
  await expect(expenses.getByText("2 selected", { exact: true })).toBeVisible();
  await expect(button(expenses, "Unassign category")).toHaveCount(0);
  await expect(button(expenses, "Unassign tags")).toHaveCount(0);
  await button(expenses, "Change category").click();
  const category = page.getByRole("dialog", { name: "Change category" });
  await expect(button(category, "Unassign category")).toHaveCount(0);
  await expect(button(category, "Apply to 2 expenses")).toBeDisabled();
  await category.getByRole("combobox", { name: "Category" }).fill("Household");
  await button(category, "Add category “Household”").click();
  await button(category, "Apply to 2 expenses").click();
  await expect(expenses.getByRole("status")).toHaveText("Updated 2 expenses.");
  await expect(selectedRows).toHaveCount(2);

  await button(expenses, "Assign tags").click();
  const tags = page.getByRole("dialog", { name: "Assign tags" });
  await tags.getByRole("combobox", { name: "Tags" }).fill("Reviewed");
  await button(tags, "Add tag “Reviewed”").click();
  await button(tags, "Apply to 2 expenses").click();
  await expect(tags).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await expenses.getByText("Advanced", { exact: true }).click();
  await button(expenses, "Copy JSON format").click();
  await expect(expenses.getByRole("status")).toHaveText("Copied 2 expenses as JSON.");
  const records = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
  expect(records.map(({ description, category, tags }) => ({ description, category, tags: tags.map(({ name }) => name) })))
    .toEqual([
      { description: "Metro card top-up", category: "Household", tags: ["Reviewed"] },
      { description: "Fresh Market", category: "Household", tags: ["Existing tag", "Reviewed"] },
    ]);
  expect(records.every(({ expenseKey }) => expenseKey === undefined)).toBe(true);

  const downloadEvent = page.waitForEvent("download");
  await button(expenses, "Export as PDF").click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe("expenses.pdf");
  const pdf = await readFile(await download.path());
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");

  const { categories, tags: tagLibrary, expenseAssignments } = await storedWorkspace(page);
  await metro.uncheck();
  await button(expenses, "Change category").click();
  const categoryInput = category.getByRole("combobox", { name: "Category" });
  const categoryOptions = category.getByRole("listbox");
  const unassignCategory = categoryOptions.getByRole("option", { name: "Unassign category", exact: true });
  const applyCategory = button(category, "Apply to 1 expense");
  await expect(categoryInput).not.toBeFocused();
  await expect(categoryOptions).toBeHidden();
  await page.keyboard.press("Tab");
  await expect(categoryInput).toBeFocused();
  await expect(categoryOptions).toBeHidden();
  await categoryInput.press("ArrowDown");
  await expect(categoryOptions).toBeVisible();
  await categoryInput.press("Escape");
  await expect(categoryOptions).toBeHidden();
  const categoryBox = await category.boundingBox();
  const categoryFooter = await applyCategory.boundingBox();
  expect(categoryBox.height).toBeLessThan(300);
  expect(categoryBox.y + categoryBox.height / 2).toBeLessThan(page.viewportSize().height / 2);
  await categoryInput.click();
  await expect(categoryOptions).toBeVisible();
  const optionsBox = await categoryOptions.boundingBox();
  const categoryInputBox = await categoryInput.boundingBox();
  expect(optionsBox.y).toBeGreaterThan(categoryInputBox.y + categoryInputBox.height);
  expect(optionsBox.y + optionsBox.height).toBeGreaterThan(categoryBox.y + categoryBox.height);
  expect(await category.boundingBox()).toEqual(categoryBox);
  expect(await applyCategory.boundingBox()).toEqual(categoryFooter);
  await categoryOptions.getByRole("option", { name: "Bills" }).click();
  await expect(categoryInput).toHaveValue("Bills");
  await categoryInput.click();
  await unassignCategory.click();
  await expect(categoryInput).toHaveValue("Unassign category");
  await expect(applyCategory).toBeEnabled();
  expect((await storedWorkspace(page)).expenseAssignments).toEqual(expenseAssignments);
  await button(category, "Cancel").click();

  await button(expenses, "Change category").click();
  await expect(applyCategory).toBeDisabled();
  expect((await storedWorkspace(page)).expenseAssignments).toEqual(expenseAssignments);
  await categoryInput.focus();
  await categoryInput.press("ArrowDown");
  await categoryInput.press("Enter");
  await expect(categoryInput).toHaveValue("Unassign category");
  await applyCategory.click();
  await expect(expenses.getByRole("status")).toHaveText("Removed categories from 1 expense.");
  await metro.check();
  await button(expenses, "Copy JSON format").click();
  await expect(expenses.getByRole("status")).toHaveText("Copied 2 expenses as JSON.");
  const withoutCategory = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
  expect(withoutCategory.map(({ category, tags }) => [category, tags.length])).toEqual([["Household", 1], [null, 2]]);

  await button(expenses, "Assign tags").click();
  const tagInput = tags.getByRole("combobox", { name: "Tags" });
  const tagOptions = tags.getByRole("listbox");
  await expect(tagInput).not.toBeFocused();
  await expect(tagOptions).toBeHidden();
  const tagsBox = await tags.boundingBox();
  expect(tagsBox.height).toBeLessThan(300);
  await tagInput.click();
  await expect(tagOptions).toBeVisible();
  const tagOptionsBox = await tagOptions.boundingBox();
  const tagInputBox = await tagInput.boundingBox();
  expect(tagOptionsBox.y).toBeGreaterThan(tagInputBox.y + tagInputBox.height);
  expect(await tags.boundingBox()).toEqual(tagsBox);
  await tagInput.press("Escape");
  await button(tags, "Unassign tags").click();
  await expect(expenses.getByRole("status")).toHaveText("Removed tags from 2 expenses.");
  await button(expenses, "Copy JSON format").click();
  await expect(expenses.getByRole("status")).toHaveText("Copied 2 expenses as JSON.");
  const withoutTags = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
  expect(withoutTags.map(({ category, tags }) => [category, tags])).toEqual([["Household", []], [null, []]]);
  expect(await storedWorkspace(page)).toMatchObject({ categories, tags: tagLibrary });

  await button(expenses, "Delete").click();
  const confirm = page.getByRole("dialog", { name: "Delete 2 expenses?" });
  await button(confirm, "Cancel").click();
  await expect(selectedRows).toHaveCount(2);
  await button(expenses, "Delete").click();
  await button(confirm, "Delete selected expenses").click();
  await expect(expenses.getByRole("status")).toHaveText("Deleted 2 expenses.");
  await expect(transactionRows(expenses)).toHaveCount(2);
  await expect(selectAll).not.toBeChecked();
  expect((await storedWorkspace(page)).imports).toEqual(originalImports);
});

test("lists the saved parser, copies its exact code, and opens its transaction archive", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await saveNewParser(page, "Main bank");
  await pageLink(page, "Parser Library").click();
  await expect(page.getByRole("link", { name: "Import a statement", exact: true })).toHaveCount(0);
  const parser = library(page).getByRole("article", { name: "Main bank" });
  await expect(parser.getByText("parseStatement(pages)", { exact: true })).toBeVisible();
  await button(parser, "Copy code").click();
  await expect(parser.getByRole("status")).toHaveText("Parser code copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(parserCode);
  await parser.getByText("View parser code", { exact: true }).click();
  const source = parser.getByLabel("Parser source for Main bank");
  await expect(source).toHaveValue(parserCode);
  await parser.getByRole("link", { name: "Main bank 6 transactions" }).click();
  await expect(transactionRows(saved(page))).toHaveCount(6);
  await expect(saved(page)).toBeFocused();
});

test("copies the parser prompt for a single PDF and offers a manual copy fallback", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const form = await addParserForm(page);
  const claude = form.getByRole("link", { name: "Open Claude" });
  await expect(claude).toHaveAttribute("href", "https://claude.ai/new?incognito=true");
  await expect(claude).toHaveAttribute("target", "_blank");

  await button(form, "Copy Claude prompt").click();
  await expect(form.getByRole("status")).toContainText("Prompt copied");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("attached statement PDF as the single example");
  expect(copied).toContain("function parseStatement(pages)");
  expect(copied).toContain("pages[pageIndex][lineIndex][itemIndex]");
  expect(copied).toContain('direction ("debit"');

  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new DOMException("Clipboard denied", "NotAllowedError"));
  });
  await button(form, "Copy Claude prompt").click();
  const prompt = form.getByRole("textbox", { name: "Claude prompt" });
  await expect(form.getByRole("status")).toContainText("Copy the selected text manually");
  await expect(prompt).toBeFocused();
  await expect(prompt).toHaveValue(copied);
  expect(await prompt.evaluate((input) => input.selectionEnd - input.selectionStart)).toBe(copied.length);
  expect(await storedWorkspace(page)).toBeNull();
});

test("saves a supplied function without a PDF and runs it after a reload", async ({ page }) => {
  const code = `function parseStatement(pages) {
    const lines = pages.flat();
    if (!lines.some((line) => line.some(({ text }) => text === "Ledger Sample Bank"))) return null;
    const row = lines.find((line) => line.some(({ text }) => text === "Fresh Market"));
    if (!row) return null;
    const [date, merchant, amount] = row.map(({ text }) => text);
    const [day, month, year] = date.split("/");
    return { currency: "INR", transactions: [{
      date: [year, month, day].join("-"), description: "Custom: " + merchant,
      amount: amount.replaceAll(",", ""), direction: "debit",
    }] };
  }`;

  const form = await addParserForm(page);
  await form.getByLabel("Parser name").fill("My PDF parser");
  await form.getByLabel("Parser function", { exact: true }).fill(`\`\`\`js\n${code}\n\`\`\``);
  await button(page, "Save parser").click();
  await expect(page.getByRole("status")).toContainText("Saved parser “My PDF parser”");
  const workspace = await storedWorkspace(page);
  expect(workspace.imports).toEqual([]);
  expect(workspace.parsers).toEqual([{ id: expect.any(String), name: "My PDF parser", code }]);

  await page.reload();
  const parser = library(page).getByRole("article", { name: "My PDF parser" });
  await parser.getByText("View parser code").click();
  await expect(parser.getByLabel("Parser source for My PDF parser")).toHaveValue(code);

  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "other-bank.pdf", sampleWithText(primaryIssuer, otherIssuer));
  await button(page, "Preview transactions").click();
  await expect(page.getByRole("alert")).toContainText("No saved parser matched this PDF");
  expect((await storedWorkspace(page)).imports).toEqual([]);

  await uploadPdf(page, "my-statement.pdf", sample);
  await button(page, "Preview transactions").click();
  await expect(transactionRows(review(page))).toHaveCount(1);
  await expect(review(page).getByRole("cell", { name: "Custom: Fresh Market" })).toBeVisible();
  await expect(review(page).getByRole("cell", { name: "−₹1,250.00" })).toBeVisible();
  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toHaveText("Saved 1 transaction under My PDF parser.");
  await pageLink(page, "Expenses").click();
  const expenses = page.getByRole("region", { name: "All expenses" });
  await page.getByRole("group", { name: "Expense filters" })
    .getByRole("combobox", { name: "Parser", exact: true }).selectOption({ label: "My PDF parser" });
  await expect(transactionRows(expenses)).toHaveCount(1);
  await button(expenses, "Show details for Custom: Fresh Market").click();
  await expect(expenses.getByRole("region", { name: "Details for Custom: Fresh Market" })
    .getByText("My PDF parser", { exact: true })).toBeVisible();
});

test("rejects missing parser functions and invalid transaction rows", async ({ page }) => {
  const form = await addParserForm(page);
  await form.getByLabel("Parser name").fill("Test parser");
  const code = form.getByLabel("Parser function", { exact: true });
  await code.fill("function wrongName() {}");
  await button(page, "Save parser").click();
  await expect(page.getByRole("alert")).toContainText("Define a JavaScript function named parseStatement");
  expect(await storedWorkspace(page)).toBeNull();

  await code.fill(`function parseStatement() {
    return { currency: "INR", transactions: [{ date: "2026-02-30" }] };
  }`);
  await button(page, "Save parser").click();
  await expect(page.getByRole("status")).toContainText("Saved parser");
  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "statement.pdf", sample);
  await button(page, "Preview transactions").click();
  await expect(page.getByRole("alert")).toContainText("Parser transaction 1 has an invalid date");
  expect((await storedWorkspace(page)).imports).toEqual([]);

  await addParser(page, "Main bank");
  await pageLink(page, "Statement imports").click();
  await previewStatement(page);
  await expect(page.getByRole("region", { name: "Choose a parser" })).toHaveCount(0);
  await expect(review(page).getByRole("cell", { name: "Main bank" })).toHaveCount(6);
});

test("blocks network requests from a custom parser and recovers when it hangs", async ({ page, context }) => {
  const probe = new URL("/parser-network-check", page.url()).href;
  let requested = false;
  await context.route(probe, (route) => {
    requested = true;
    return route.fulfill({ body: "test" });
  });

  const form = await addParserForm(page);
  await form.getByLabel("Parser name").fill("Sandbox check");
  await form.getByLabel("Parser function", { exact: true }).fill(`async function parseStatement(pages) {
    if (pages.flat(2).some(({ text }) => text === "Other Example Bank")) {
      while (true) {}
    }
    await fetch(${JSON.stringify(probe)});
    return null;
  }`);
  await button(page, "Save parser").click();
  await expect(page.getByRole("status")).toContainText("Saved parser");
  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "statement.pdf", sample);
  await button(page, "Preview transactions").click();
  await expect(page.getByRole("alert")).toContainText("Parser error: Failed to fetch");
  expect(requested).toBe(false);

  await uploadPdf(page, "timeout.pdf", sampleWithText(primaryIssuer, otherIssuer));
  await button(page, "Preview transactions").click();
  await expect(page.getByRole("alert")).toContainText("The parser timed out.", { timeout: 8_000 });
  await expect(button(page, "Preview transactions")).toBeEnabled();
  expect((await storedWorkspace(page)).imports).toEqual([]);
});

test("edits the parser name and code without changing its ID or rewriting past transactions", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  const before = await storedWorkspace(page);
  await uploadPdf(page, "next.pdf", sampleWithText("Fresh Market", "Corner Store"));
  await previewStatement(page);

  await pageLink(page, "Parser Library").click();
  await button(library(page).getByRole("article", { name: "Main bank" }), "Edit parser").click();
  const form = page.getByRole("region", { name: "Edit parser" });
  await expect(form.getByLabel("Parser name")).toHaveValue("Main bank");
  await expect(form.getByLabel("Parser function", { exact: true })).toHaveValue(parserCode);
  await form.getByLabel("Parser name").fill("Current account");
  const codeInput = form.getByLabel("Parser function", { exact: true });
  await codeInput.fill("function wrongName() {}");
  await button(form, "Save parser").click();
  await expect(form.getByRole("alert")).toContainText("Define a JavaScript function named parseStatement");
  expect(await storedWorkspace(page)).toEqual(before);

  const updatedCode = parserCode.replace("return { date, description, amount", 'return { date, description: "Edited: " + description, amount');
  await codeInput.fill(updatedCode);
  await button(form, "Save parser").click();
  await expect(library(page).getByRole("article", { name: "Current account" })).toBeVisible();
  const after = await storedWorkspace(page);
  expect(after.parsers).toEqual([{ id: before.parsers[0].id, name: "Current account", code: updatedCode }]);
  expect(after.imports).toEqual(before.imports);

  await pageLink(page, "Statement imports").click();
  await button(review(page), "Save transactions").click();
  await expect(review(page).getByRole("alert")).toContainText("Preview the PDF again before saving");
  await page.goto("/#transactions");
  await expect(saved(page).getByRole("cell", { name: "Current account" })).toHaveCount(6);
  await pageLink(page, "Statement imports").click();
  await previewStatement(page);
  await expect(review(page).getByRole("cell", { name: "Edited: Corner Store" })).toBeVisible();
  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toHaveText("Saved 6 transactions under Current account.");
});

test("lets users choose among matching parsers and previews a single match directly", async ({ page }) => {
  await addParser(page, "Main bank");
  await addParser(page, "Household bank", parserCode.replace(
    "return { date, description, amount",
    'return { date, description: "Household: " + description, amount',
  ));
  await addParser(page, "Other bank", parserCode.replaceAll(primaryIssuer, otherIssuer));

  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "statement.pdf", sample);
  await button(page, "Preview transactions").click();
  const choices = page.getByRole("region", { name: "Choose a parser" });
  await expect(choices.getByRole("heading")).toBeFocused();
  await expect(choices.getByRole("button")).toHaveText(["Main bank", "Household bank"]);
  await expect(review(page)).toHaveCount(0);

  await button(choices, "Main bank").click();
  await expect(review(page).getByRole("cell", { name: "Fresh Market", exact: true })).toBeVisible();
  await button(choices, "Household bank").click();
  await expect(review(page).getByRole("cell", { name: "Household: Fresh Market" })).toBeVisible();
  expect((await storedWorkspace(page)).imports).toEqual([]);

  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toHaveText("Saved 6 transactions under Household bank.");
  await expect(choices).toHaveCount(0);
  const { imports, parsers } = await storedWorkspace(page);
  expect(imports).toHaveLength(1);
  expect(imports[0].parserId).toBe(parsers.find(({ name }) => name === "Household bank").id);
  expect(imports[0].transactions[1].description).toBe("Household: Fresh Market");

  await uploadPdf(page, "statement.pdf", sample);
  await button(page, "Preview transactions").click();
  await expect(page.getByRole("alert")).toContainText("This PDF has already been imported.");
  await expect(choices).toHaveCount(0);
  await expect(review(page)).toHaveCount(0);
  expect((await storedWorkspace(page)).imports).toEqual(imports);

  await uploadPdf(page, "other.pdf", sampleWithText(primaryIssuer, otherIssuer));
  await previewStatement(page);
  await expect(choices).toHaveCount(0);
  await expect(review(page).getByRole("cell", { name: "Other bank" })).toHaveCount(6);
});

test("keeps imported rows for a retired built-in parser and lets the user replace its function", async ({ page }) => {
  await saveNewParser(page, "Old parser");
  const before = await storedWorkspace(page);
  await page.evaluate(({ key, workspace }) => {
    const [{ id, name }] = workspace.parsers;
    workspace.parsers = [{ id, name, engineId: "sample-statement-v1" }];
    localStorage.setItem(key, JSON.stringify(workspace));
  }, { key: STORAGE_KEY, workspace: before });
  await page.goto("/#transactions");
  await page.reload();
  await expect(saved(page).getByRole("cell", { name: "Old parser" })).toHaveCount(6);

  await pageLink(page, "Parser Library").click();
  const parser = library(page).getByRole("article", { name: "Old parser" });
  await expect(parser.getByText("Add a function to use this parser for new imports.")).toBeVisible();
  await button(parser, "Edit parser").click();
  const form = page.getByRole("region", { name: "Edit parser" });
  await form.getByLabel("Parser function", { exact: true }).fill(parserCode);
  await button(form, "Save parser").click();
  await expect(library(page).getByText("Saved parser “Old parser”.")).toBeVisible();
  expect(await storedWorkspace(page)).toEqual(before);
});
