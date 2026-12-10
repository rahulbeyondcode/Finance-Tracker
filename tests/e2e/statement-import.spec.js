import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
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

test("opens all four pages from the navigation at mobile width and restores direct links", async ({ page }) => {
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
