import { readFile } from "node:fs/promises";
import { devices, expect, test } from "@playwright/test";
import { jsPDF } from "jspdf";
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
const sampleToday = new Date("2026-09-20T12:00:00");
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
  await pageLink(page, "Parsers").click();
  await button(library(page), "Add parser").click();
  return page.getByRole("region", { name: "Add a parser" });
}

function pageLink(page, name) {
  return page.getByRole("navigation", { name: "Workspace" }).getByRole("link", { name, exact: true });
}

function review(page) {
  return page.getByRole("region", { name: "Preview transactions" });
}

function calendar(page) {
  return page.getByRole("region", { name: "Dates", exact: true });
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

async function openSummaryLink(page, section, name) {
  const popup = page.waitForEvent("popup");
  await section.getByRole("link", { name, exact: true }).click();
  return popup;
}

function uploadPdf(page, name, buffer, mimeType = "application/pdf") {
  return page.getByRole("region", { name: "Import a statement" }).locator('input[type="file"]').setInputFiles({ name, mimeType, buffer });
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

function acceptStatementTags(page) {
  return button(page.getByRole("dialog", { name: "Tag statement transactions" }), "Add to review").click();
}

async function previewStatement(page, replay = false) {
  await button(page, "Preview transactions").click();
  if (!replay) await acceptStatementTags(page);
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
  // Expenses and Credits open on the current month, so match the sample statement.
  await page.clock.setFixedTime(sampleToday);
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
  await expect(review(page).getByRole("cell", { name: "−Rs. 1,250.00" })).toBeVisible();
  await button(review(page), "JSON").click();
  const workspace = await storedWorkspace(page);
  expect(JSON.parse(await review(page).getByLabel("Transaction JSON").innerText()))
    .toEqual(previewTransactions.map((row) => ({
      ...row, parserId: workspace.parsers[0].id, time: "00:00", timeSource: "assumed", enriched: false,
      title: "", description: "", categoryId: "", tagIds: [workspace.tags[0].id],
      merchantAlias: row.description, merchantName: row.description, spentFrom: row.parserName,
      accountTag: row.parserName, outcome: "new",
    })));

  await expect(saved(page)).toHaveCount(0);
  expect(workspace.imports).toEqual([]);
  expect(unexpectedRequests).toEqual([]);
  await pageLink(page, "Parsers").click();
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
  await previewStatement(page);
  await expect(review(page).getByRole("cell", { name: "Corner Store" })).toBeVisible();
  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toHaveText("Saved 1 transaction under Main bank. Ignored 5 duplicates.");
  await expect(review(page)).toHaveCount(0);
  await expect(saved(page)).toHaveCount(0);

  await page.reload();
  await pageLink(page, "Parsers").click();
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

function lockedPdf(text, userPassword) {
  const pdf = new jsPDF({ encryption: { userPassword, ownerPassword: "test-owner" } });
  pdf.text(text, 20, 20);
  return Buffer.from(pdf.output("arraybuffer"));
}

test("asks for a PDF password once, then unlocks later PDFs with it", async ({ page }) => {
  await addParser(page, "Main bank");
  await pageLink(page, "Statement imports").click();
  const prompt = page.getByRole("dialog", { name: "This PDF is locked" });
  const password = prompt.getByLabel("PDF password", { exact: true });

  await uploadPdf(page, "first.pdf", lockedPdf("First", "test-user"));
  await password.fill("wrong");
  await button(prompt, "Unlock").click();
  await expect(prompt.getByRole("alert")).toContainText("That password did not work");
  expect((await storedWorkspace(page)).statementPasswords).toBeUndefined();
  await password.fill("test-user");
  await button(prompt, "Unlock").click();
  await expect(prompt).toHaveCount(0);
  await expect(page.getByText("Unlocked", { exact: true })).toBeVisible();
  expect((await storedWorkspace(page)).statementPasswords).toEqual(["test-user"]);

  await page.reload();
  await uploadPdf(page, "second.pdf", lockedPdf("Second", "test-user"));
  await expect(page.getByText("Unlocked with a saved password", { exact: true })).toBeVisible();
  await expect(prompt).toHaveCount(0);
});

test("keeps a locked PDF selected when the password prompt is cancelled", async ({ page }) => {
  await addParser(page, "Main bank");
  await pageLink(page, "Statement imports").click();
  const prompt = page.getByRole("dialog", { name: "This PDF is locked" });
  await uploadPdf(page, "statement.pdf", protectedPdf);
  await button(prompt, "Cancel").click();
  await expect(prompt).toHaveCount(0);
  await button(page, "Preview transactions").click();
  await expect(prompt).toBeVisible();
  const workspace = await storedWorkspace(page);
  expect(workspace.imports).toEqual([]);
  expect(workspace.statementPasswords).toBeUndefined();
});

test("asks for the PDF password again before asking for a parser", async ({ page }) => {
  await page.goto("/#import");
  const prompt = page.getByRole("dialog", { name: "This PDF is locked" });
  await uploadPdf(page, "statement.pdf", lockedPdf("Statement", "test-user"));
  await button(prompt, "Cancel").click();
  await button(page, "Preview transactions").click();
  await prompt.getByLabel("PDF password", { exact: true }).fill("test-user");
  await button(prompt, "Unlock").click();
  await expect(prompt).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText("Add a parser function in Parser Library");
  expect((await storedWorkspace(page)).statementPasswords).toEqual(["test-user"]);
});

test("shows the readable rows but does not let an incomplete import save", async ({ page }) => {
  await addParser(page, "Main bank");
  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "bad-date.pdf", sampleWithText("05/09/2026", "35/09/2026"));
  await previewStatement(page);

  await expect(review(page).getByRole("alert")).toContainText("Page 1, table row 2");
  await expect(transactionRows(review(page))).toHaveCount(5);
  await expect(button(review(page), "Save transactions")).toBeDisabled();
  expect((await storedWorkspace(page)).imports).toEqual([]);
  await page.reload();
  await expect(review(page).getByRole("alert")).toContainText("Page 1, table row 2");
  await expect(button(review(page), "Save transactions")).toBeDisabled();
});

test("validates and reviews generic helper JSON before enabling enrichment", async ({ page }) => {
  const upload = page.getByRole("region", { name: "Import helper data" });
  const helperReview = page.getByRole("dialog", { name: "Review helper transactions" });
  const helper = {
    date: "5 September 2026", time: "9:13 AM", spentFrom: "GoldX UPI",
    paidTo: "Fresh Market", amount: "1,250.00", transaction_type: "debit",
  };
  async function selectHelperFile(rows, file) {
    await upload.locator('input[type="file"]').setInputFiles({ name: file, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(rows)) });
  }
  const downloading = page.waitForEvent("download");
  await upload.getByRole("link", { name: "Download sample" }).click();
  const downloaded = await downloading;
  expect(downloaded.suggestedFilename()).toBe("helper-sample.json");
  const example = JSON.parse(await readFile(await downloaded.path(), "utf8"));
  expect(Object.keys(example[0])).toEqual(["date", "time", "spentFrom", "paidTo", "amount", "transaction_type"]);

  await addParser(page, "Main bank");
  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "statement.pdf", sample);
  await button(page, "Preview transactions").click();
  const tagging = page.getByRole("dialog", { name: "Tag statement transactions" });
  await tagging.getByRole("checkbox", { name: "Select all parsed rows" }).uncheck();
  await tagging.getByRole("checkbox", { name: /Fresh Market/ }).check();
  await tagging.getByRole("checkbox", { name: /Mobile bill/ }).check();
  const chips = tagging.getByRole("group", { name: "Selected row tags" });
  const tags = tagging.getByRole("combobox", { name: "Tags for selected rows" });
  await expect(chips.locator(".tag-pill")).toHaveText(["Main bank"]);
  await button(chips, "Remove tag Main bank").click();
  await expect(button(tagging, "Add to review")).toBeDisabled();
  await tags.fill("GoldX UPI");
  await tags.press("Enter");
  await tags.fill("Household");
  await button(tagging, "Add tag “Household”").click();
  await expect(chips.locator(".tag-pill")).toHaveText(["GoldX UPI", "Household"]);
  await button(tagging, "Apply tags").click();
  await expect(chips.locator(".tag-pill")).toHaveText(["GoldX UPI", "Household"]);
  for (const name of ["Fresh Market", "Mobile bill"]) {
    await expect(tagging.getByRole("row").filter({ hasText: name }).locator(".tag-pill")).toHaveText(["GoldX UPI", "Household"]);
  }
  await expect(tagging.getByRole("row").filter({ hasText: "Salary credit" }).locator(".tag-pill")).toHaveText(["Main bank"]);
  await page.setViewportSize({ width: 320, height: 750 });
  await expect(tagging.getByRole("row").filter({ hasText: "Fresh Market" })).toHaveCSS("display", "grid");
  expect(await tagging.locator(".merchant-modal-body").evaluate((body) => body.scrollWidth === body.clientWidth)).toBe(true);
  const parsedRows = tagging.getByRole("region", { name: "Parsed transaction rows" });
  await parsedRows.focus();
  await parsedRows.press("End");
  await expect.poll(() => parsedRows.evaluate((region) => region.scrollTop)).toBeGreaterThan(0);
  await expect(parsedRows.getByRole("row").filter({ hasText: "Electricity bill" })).toBeInViewport();
  await expect(button(tagging, "Add to review")).toBeInViewport();
  await acceptStatementTags(page);
  const market = transactionRows(review(page)).filter({ hasText: "Fresh Market" });
  await expect(market.getByText("GoldX UPI", { exact: true })).toBeVisible();
  await expect(market.locator(".tag-pill")).toHaveText(["Main bank", "Household"]);
  expect((await storedWorkspace(page)).tags.map(({ name }) => name)).toEqual(["Main bank"]);
  await expect(market.getByText("12:00 AM (assumed)")).toBeVisible();
  const enrich = button(review(page), "Enrich Data");
  await expect(enrich).toBeDisabled();
  const summary = review(page).getByRole("group", { name: "Import summary" });
  const newRows = await openSummaryLink(page, summary, "New: 6: Open in new tab");
  await expect(transactionRows(review(newRows))).toHaveCount(6);
  const originalSummary = newRows.url();
  await review(newRows).getByLabel("Direction").selectOption("credit");
  await expect(transactionRows(review(newRows))).toHaveCount(2);
  await button(review(newRows), "Clear filters").click();
  await expect(review(newRows).getByLabel("Review rows")).toBeFocused();
  await expect(review(newRows).getByLabel("Direction")).toHaveValue("");
  await expect(transactionRows(review(newRows))).toHaveCount(6);
  await newRows.close();

  const helperChooser = page.waitForEvent("filechooser");
  await button(review(page), "Add helper JSON").click();
  await (await helperChooser).setFiles({ name: "wrong-extension.txt", mimeType: "text/plain", buffer: Buffer.from("test") });
  await expect(upload.getByRole("alert")).toHaveText("Choose a .json file.");
  await selectHelperFile([{ ...helper, transaction_type: "refund" }], "wrong-format.json");
  await expect(upload.getByRole("alert")).toContainText("Row 1: missing or invalid transaction_type.");
  await expect(helperReview).toHaveCount(0);

  const sampleRows = Array.from({ length: 10 }, (_, index) => ({
    ...example[0], paidTo: `Sample merchant ${index + 1}`,
  }));
  await selectHelperFile(sampleRows, "sample-preview.json");
  await expect(helperReview.getByRole("columnheader")).toHaveText(["Date", "Time", "Spent from", "Paid to", "Amount", "Direction"]);
  await expect(transactionRows(helperReview)).toHaveCount(10);
  await expect(helperReview.getByRole("checkbox")).toHaveCount(0);
  const helperRows = helperReview.getByRole("region", { name: "Parsed helper rows" });
  await helperRows.focus();
  await helperRows.press("End");
  await expect.poll(() => helperRows.evaluate((region) => region.scrollTop)).toBeGreaterThan(0);
  await expect(helperRows.getByRole("row").filter({ hasText: "Sample merchant 10" })).toBeInViewport();
  await expect(button(helperReview, "Add helpers")).toBeInViewport();
  expect((await storedWorkspace(page)).helpers).toEqual([]);
  await button(helperReview, "Cancel").click();
  await expect(enrich).toBeDisabled();

  const differentAccount = {
    ...helper, date: "9 September 2026", spentFrom: "Another account", paidTo: "Mobile bill", amount: "799.00",
  };
  await selectHelperFile([helper, differentAccount], "export.json");
  await expect(helperReview.getByRole("cell", { name: "Rs. 1,250.00", exact: true })).toBeVisible();
  await expect(helperReview.getByRole("cell", { name: "09:13 AM", exact: true })).toHaveCount(2);
  await button(helperReview, "Add helpers").click();
  await expect(upload.getByRole("status")).toContainText("Added 2 helper records.");
  await selectHelperFile([{ ...helper, date: "05-09-2026", time: "09:13", amount: "1250.00" }], "renamed-export.json");
  await button(helperReview, "Add helpers").click();
  await expect(upload.getByRole("status")).toContainText("Ignored 1 duplicate");
  await enrich.click();
  await expect(market.getByText("09:13 AM", { exact: true })).toBeVisible();
  await review(page).getByLabel("Review rows").selectOption({ label: "Assumed time (5)" });
  await expect(transactionRows(review(page))).toHaveCount(5);
  await expect(market).toHaveCount(0);
  await review(page).getByLabel("Direction").selectOption("credit");
  await expect(transactionRows(review(page))).toHaveCount(2);
  await button(review(page), "Clear filters").click();
  const matched = await openSummaryLink(page, summary, "Timestamps matched: 1: Open in new tab");
  await expect(transactionRows(review(matched))).toHaveCount(1);
  await expect(transactionRows(review(matched)).first()).toContainText("Fresh Market");
  await matched.close();
  const unmatched = await openSummaryLink(page, summary, "Without a match: 4: Open in new tab");
  await expect(transactionRows(review(unmatched))).toHaveCount(4);
  await unmatched.close();
  const disputes = await openSummaryLink(page, summary, "Helper conflicts: 1: Open in new tab");
  await expect(transactionRows(review(disputes))).toHaveCount(1);
  await expect(transactionRows(review(disputes)).first()).toContainText("Mobile bill");
  await disputes.close();
  expect((await storedWorkspace(page)).transactionHistory).toEqual([]);
  await page.reload();
  await expect(market.getByText("Timestamp matched", { exact: true })).toBeVisible();
  const bill = transactionRows(review(page)).filter({ hasText: "Mobile bill" });
  await expect(bill).toHaveAttribute("data-review-state", "conflict");
  await expect(button(review(page), "Save transactions")).toBeDisabled();
  await button(bill, "Resolve helper match").click();
  const conflict = page.getByRole("dialog", { name: "Resolve helper match" });
  const keepTime = conflict.getByRole("radio", { name: "Keep the current time" });
  const keepTimeRow = keepTime.locator("..");
  await keepTimeRow.click({ position: { x: (await keepTimeRow.boundingBox()).width - 10, y: 10 } });
  await expect(keepTime).toBeChecked();
  const match = conflict.getByRole("radio", { name: /Another account/ });
  const matchRow = match.locator("..");
  await matchRow.click({ position: { x: (await matchRow.boundingBox()).width - 10, y: 10 } });
  await expect(match).toBeChecked();
  await expect(keepTime).not.toBeChecked();
  await button(conflict, "Save decision").click();
  await button(review(page), "Save transactions").click();
  await expect(review(page)).toHaveCount(0);
  const savedSummary = page.getByRole("group", { name: "Saved import summary" });
  const credited = await openSummaryLink(page, savedSummary, "New transactions – 2 credits: Open in new tab");
  const linkedCredits = credited.getByRole("region", { name: "All credits" });
  await expect(transactionRows(linkedCredits)).toHaveCount(2);
  await expect(transactionRows(linkedCredits).filter({ hasText: "Fresh Market" })).toHaveCount(0);
  await credited.close();
  const enrichedExpenses = await openSummaryLink(page, savedSummary, "Timestamps matched – 2 expenses: Open in new tab");
  const linkedExpenses = enrichedExpenses.getByRole("region", { name: "All expenses" });
  await expect(transactionRows(linkedExpenses)).toHaveCount(2);
  await linkedExpenses.getByRole("link", { name: "Show all expenses" }).click();
  await expect(transactionRows(linkedExpenses)).toHaveCount(4);
  await linkedExpenses.getByRole("combobox", { name: "Tags", exact: true }).click();
  await linkedExpenses.getByRole("option", { name: "Household", exact: true }).click();
  await expect(transactionRows(linkedExpenses)).toHaveCount(2);
  await enrichedExpenses.close();
  const { helpers, imports, transactionHistory, tags: savedTags } = await storedWorkspace(page);
  expect(helpers).toHaveLength(2);
  expect(imports[0].rowTags[1].accountTag).toBe("GoldX UPI");
  expect(imports[0].rowTags[1].tagIds).toEqual([savedTags.find(({ name }) => name === "Household").id]);
  expect(transactionHistory.filter(({ enriched }) => enriched)).toEqual([
    expect.objectContaining({ time: "09:13:00", timeSource: "actual", helperIds: [helpers[0].id] }),
    expect.objectContaining({ time: "09:13:00", timeSource: "actual", helperIds: [helpers[1].id] }),
  ]);

  await uploadPdf(page, "statement.pdf", sample);
  await previewStatement(page, true);
  const stale = await page.context().newPage();
  await stale.goto(originalSummary);
  await expect(stale.getByRole("heading", { name: "Review summary unavailable" })).toBeVisible();
  await stale.close();
  await enrich.click();
  await expect(review(page).getByText("Timestamps matched: 0", { exact: true })).toBeVisible();
  const beforeDeletion = await storedWorkspace(page);
  await review(page).getByLabel("Direction").selectOption("debit");
  const savedHelpersLink = upload.getByRole("link", { name: "View saved helpers" });
  await savedHelpersLink.click();
  await page.getByRole("link", { name: "Back to statement imports" }).click();
  await expect(savedHelpersLink).toBeFocused();
  await expect(review(page).getByLabel("Direction")).toHaveValue("debit");
  await savedHelpersLink.click();

  const storedHelpers = page.getByRole("region", { name: "Saved helper records" });
  const storedMarket = transactionRows(storedHelpers).filter({ hasText: "Fresh Market" });
  const json = storedMarket.locator("pre");
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 750 });
    const cells = storedMarket.getByRole("cell");
    const columnWidths = () => cells.evaluateAll((items) => items.slice(0, 7).map((cell) => cell.offsetWidth));
    const originalWidths = await columnWidths();
    const viewJson = button(storedMarket, "View JSON");
    await expect(viewJson).toHaveAttribute("aria-expanded", "false");
    await viewJson.press("Enter");
    const hideJson = button(storedMarket, "Hide JSON");
    await expect(hideJson).toHaveAttribute("aria-expanded", "true");
    await expect(json).toContainText('"paidTo": "Fresh Market"');
    expect(await columnWidths()).toEqual(originalWidths);
    expect((await json.boundingBox()).width).toBeGreaterThan((await storedMarket.boundingBox()).width * 0.85);
    await hideJson.click();
    await expect(json).toHaveCount(0);
  }
  await storedMarket.getByRole("checkbox").check();
  await expect(json).toHaveCount(0);
  await button(storedHelpers, "Delete selected helpers (1)").click();
  const deletion = page.getByRole("dialog", { name: "Delete 1 helper record?" });
  await button(deletion, "Cancel").click();
  expect(await storedWorkspace(page)).toEqual(beforeDeletion);
  await button(storedHelpers, "Delete selected helpers (1)").click();
  await button(deletion, "Delete helpers").click();
  await expect(storedHelpers.getByRole("status")).toHaveText("Deleted 1 helper record.");
  await page.reload();
  await expect(transactionRows(storedHelpers)).toHaveCount(1);
  const afterDeletion = await storedWorkspace(page);
  expect(afterDeletion.helpers).toEqual([helpers[1]]);
  expect(afterDeletion.imports).toEqual(imports);
  expect(afterDeletion.parsers).toEqual(beforeDeletion.parsers);
  expect(afterDeletion.pendingImport.enrichment.helperCount).toBe(1);
  expect(afterDeletion.transactionHistory).toEqual(transactionHistory.map((transaction) =>
    transaction.helperIds?.includes(helpers[0].id) ? { ...transaction, helperIds: [] } : transaction,
  ));
});

test("keeps debit and credit views separate and changes enrichment eligibility without editing transaction details", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  const before = await storedWorkspace(page);
  const marketId = `${before.imports[0].id}:1`;

  await pageLink(page, "Merchants").click();
  await button(page.getByRole("row", { name: /Fresh Market/ }), "Edit merchant").click();
  const merchantForm = page.getByRole("form", { name: "Edit merchant" });
  await merchantForm.getByLabel("Nickname", { exact: true }).fill("Groceries");
  await button(merchantForm, "Save merchant").click();

  await pageLink(page, "Expenses").click();
  const expenses = page.getByRole("region", { name: "All expenses" });
  await expect(transactionRows(expenses)).toHaveCount(4);
  await expenses.getByText("More filters", { exact: true }).click();
  await calendar(page).getByRole("button", { name: /^05 Sept? 2026/ }).click();
  await calendar(page).getByRole("button", { name: /^12 Sept? 2026/ }).click();
  await expenses.getByRole("combobox", { name: "Tags", exact: true }).click();
  await expenses.getByRole("listbox", { name: "Matching tags" }).getByRole("option", { name: "Main bank" }).click();
  await expenses.getByLabel("Missing field").selectOption("title");
  await expect(transactionRows(expenses)).toHaveCount(3);
  await expenses.getByLabel("Merchant familiarity").selectOption("known");
  const market = transactionRows(expenses).filter({ hasText: "Groceries" });
  await expect(transactionRows(expenses)).toHaveCount(1);
  await button(market, "Not enriched").click();
  const mark = page.getByRole("dialog", { name: "Mark as enriched for 1 expense?" });
  await button(mark, "Cancel").click();
  await expect(button(market, "Not enriched")).toBeVisible();
  await button(market, "Not enriched").click();
  await button(mark, "Mark as enriched").click();
  await expect(button(market, "Enriched")).toBeVisible();
  await expect(market.getByText("12:00 AM (assumed)")).toBeVisible();
  const marked = await storedWorkspace(page);
  expect(marked.transactionHistory).toEqual(before.transactionHistory.map((record) =>
    record.id === marketId ? { ...record, enriched: true } : record,
  ));

  await expenses.getByLabel("Merchant familiarity").selectOption("unknown");
  await expect(transactionRows(expenses)).toHaveCount(2);
  await expenses.getByLabel("Merchant familiarity").selectOption("");
  await expenses.getByLabel("Enrichment status").selectOption("unenriched");
  await expect(transactionRows(expenses)).toHaveCount(2);
  await expenses.getByRole("checkbox", { name: "Select all visible expenses" }).check();
  const bulk = expenses.getByRole("group", { name: "Bulk expense actions" });
  await button(bulk, "Mark as enriched").click();
  await button(page.getByRole("dialog", { name: "Mark as enriched for 2 expenses?" }), "Mark as enriched").click();
  await expect(transactionRows(expenses)).toHaveCount(0);
  await expenses.getByLabel("Enrichment status").selectOption("enriched");
  await expect(transactionRows(expenses)).toHaveCount(3);
  await expenses.getByRole("checkbox", { name: "Select all visible expenses" }).check();
  await button(bulk, "Reset enrichment").click();
  const reset = page.getByRole("dialog", { name: "Reset enrichment for 3 expenses?" });
  await expect(reset.getByText(/may be overwritten/)).toBeVisible();
  await button(reset, "Reset enrichment").click();
  await expect(transactionRows(expenses)).toHaveCount(0);
  expect((await storedWorkspace(page)).transactionHistory).toEqual(before.transactionHistory);

  await page.setViewportSize({ width: 320, height: 750 });
  await pageLink(page, "Credits").click();
  const credits = page.getByRole("region", { name: "All credits" });
  await expect(transactionRows(credits)).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await expect(credits.getByText("Rs. 55,499.00")).toBeVisible();
  const salary = transactionRows(credits).filter({ hasText: "Salary credit" });
  await button(salary, "Edit credit").click();
  const creditEditor = page.getByRole("dialog", { name: "Edit credit" });
  await creditEditor.getByLabel("Title", { exact: true }).fill("Monthly salary");
  await creditEditor.getByRole("combobox", { name: "Category" }).fill("Income");
  await button(creditEditor, "Add category “Income”").click();
  await creditEditor.getByRole("combobox", { name: "Tags" }).fill("Payroll");
  await button(creditEditor, "Add tag “Payroll”").click();
  await button(creditEditor, "Save credit").click();
  await expect(salary.getByRole("button", { name: /Show details for Salary credit.*Monthly salary/ })).toContainText("Monthly salary");
  await expect(salary.locator(".merchant-summary > .transaction-detail").first()).toHaveText("Salary credit");
  await expect(salary.locator(".transaction-category")).toContainText("Income");
  await expect(salary.locator(".transaction-tags .tag-pill")).toHaveText(["Main bank", "Payroll"]);
  await button(salary, "Enriched").click();
  await button(page.getByRole("dialog", { name: "Reset enrichment for 1 credit?" }), "Reset enrichment").click();
  await expect(button(salary, "Not enriched")).toBeVisible();
  await page.reload();
  await expect(salary.getByText("Monthly salary")).toBeVisible();
  await expect(button(salary, "Not enriched")).toBeVisible();
});

test("unlocks financial corrections explicitly and keeps preview edits separate from original statements", async ({ page }) => {
  await addParser(page, "Main bank");
  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "statement.pdf", sample);
  await previewStatement(page);
  const market = transactionRows(review(page)).filter({ hasText: "Fresh Market" });
  await button(market, "Edit").click();
  const edit = page.getByRole("dialog", { name: "Edit preview transaction" });
  const time = edit.getByRole("group", { name: "Time", exact: true });
  const hour = time.getByRole("textbox", { name: "Hour" });
  const minute = time.getByRole("textbox", { name: "Minute" });
  const facts = edit.locator(".transaction-statement-facts");
  await expect(edit.locator(".merchant-modal-body > :first-child").getByRole("heading")).toHaveText("Statement facts");
  await expect(facts).toHaveCSS("background-color", "rgb(242, 243, 246)");
  await expect(edit.getByLabel("Date", { exact: true })).toHaveCount(0);
  await expect(edit.getByLabel("Amount", { exact: true })).toHaveCount(0);
  await expect(edit.getByRole("combobox", { name: "Direction" })).toHaveCount(0);
  await expect(edit.getByText("Rs. 1,250.00", { exact: true })).toBeVisible();
  await expect(hour).toHaveValue("12");
  await expect(minute).toHaveValue("00");
  await expect(button(time, "AM")).toHaveAttribute("aria-pressed", "true");
  const titleBox = await edit.getByLabel("Title", { exact: true }).boundingBox();
  const timeBox = await time.boundingBox();
  expect(timeBox.y).toBe(titleBox.y);
  expect(timeBox.height).toBe(titleBox.height);
  await expect(edit.getByLabel("Title", { exact: true })).toBeEditable();
  await edit.getByLabel("Title", { exact: true }).fill("Weekly shop");
  await edit.getByLabel("Description", { exact: true }).fill("Fruit and vegetables");
  await hour.fill("06");
  await minute.fill("35");
  await button(time, "PM").click();
  await edit.getByRole("combobox", { name: "Category" }).fill("Groceries");
  await button(edit, "Add category “Groceries”").click();
  await button(edit, "Unlock statement facts").click();
  await edit.getByLabel("Amount", { exact: true }).fill("999.99");
  await edit.getByLabel("Date", { exact: true }).fill("2026-09-08");
  await button(edit, "Reset and lock").click();
  await expect(edit.getByText("Rs. 1,250.00", { exact: true })).toBeVisible();
  await expect(edit.getByLabel("Title", { exact: true })).toHaveValue("Weekly shop");
  await expect(hour).toHaveValue("06");
  await expect(minute).toHaveValue("35");
  await expect(button(time, "PM")).toHaveAttribute("aria-pressed", "true");
  await button(edit, "Unlock statement facts").click();
  await expect(edit.getByLabel("Amount", { exact: true })).toHaveValue("1250.00");
  await expect(edit.getByLabel("Date", { exact: true })).toHaveValue("2026-09-05");
  await edit.getByLabel("Amount", { exact: true }).fill("1200.5");
  await edit.getByLabel("Date", { exact: true }).fill("2026-09-06");
  await button(edit, "Save preview edit").click();
  await expect(edit).toHaveCount(0);
  expect(await storedWorkspace(page)).toMatchObject({ categories: [], transactionHistory: [], imports: [] });

  await page.reload();
  await expect(market.getByText("Weekly shop", { exact: true })).toBeVisible();
  await expect(market.getByRole("cell", { name: /^Weekly shop Fresh Market/ })).toBeVisible();
  await expect(market.locator(".transaction-category")).toContainText("Groceries");
  await expect(market.locator(".transaction-tags .tag-pill")).toHaveText(["Main bank"]);
  await expect(review(page).getByRole("columnheader")).toHaveText(["Date", "Transaction", "Amount", "Category", "Tags", "Review"]);
  await expect(review(page).getByRole("table").getByText("statement.pdf", { exact: true })).toHaveCount(0);
  await expect(market.getByText("−Rs. 1,200.50", { exact: true })).toBeVisible();
  await expect(market.getByText("06:35 PM", { exact: true })).toBeVisible();
  await button(review(page), "Save transactions").click();
  await expect(review(page)).toHaveCount(0);
  const { imports, transactionHistory, categories } = await storedWorkspace(page);
  expect(imports[0].transactions[1]).toMatchObject({ date: "2026-09-05", amount: "1250.00" });
  expect(transactionHistory.find(({ title }) => title === "Weekly shop")).toMatchObject({
    corrections: { date: "2026-09-06", amount: "1200.50" },
    time: "18:35:00", timeSource: "actual", enriched: true, categoryId: categories[0].id,
  });
  await uploadPdf(page, "reimport.pdf", sample);
  await previewStatement(page, true);
  await expect(review(page).getByRole("cell", { name: "Confirmed duplicate" })).toHaveCount(6);
  await expect(market.getByText("−Rs. 1,200.50", { exact: true })).toBeVisible();
  await button(market, "Edit").click();
  await edit.getByRole("combobox", { name: "Tags", exact: true }).fill("Discard this label");
  await button(edit, "Add tag “Discard this label”").click();
  await button(edit, "Save preview edit").click();
  await expect(market.getByText("Discard this label", { exact: true })).toBeVisible();
  await button(review(page), "Reject import").click();
  await button(page.getByRole("dialog", { name: "Reject pending import?" }), "Reject import").click();
  await expect(review(page)).toHaveCount(0);
  const rejected = await storedWorkspace(page);
  expect(rejected.tags.map(({ name }) => name)).toEqual(["Main bank"]);
  expect(rejected.transactionHistory).toEqual(transactionHistory);
});

test("edits transaction time with segmented input, focus navigation and inline validation", async ({ page }) => {
  await addParser(page, "Main bank", parserCode.replace(
    "return { date, description, amount", 'return { date, description, amount, time: "18:45:14"',
  ));
  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "statement.pdf", sample);
  await previewStatement(page);
  const market = transactionRows(review(page)).filter({ hasText: "Fresh Market" });
  const editor = page.getByRole("dialog", { name: "Edit preview transaction" });
  const time = editor.getByRole("group", { name: "Time", exact: true });
  const hour = time.getByRole("textbox", { name: "Hour" });
  const minute = time.getByRole("textbox", { name: "Minute" });
  const save = button(editor, "Save preview edit");
  const clear = button(editor, "Clear time");
  const error = editor.getByRole("alert");

  await button(market, "Edit").click();
  await expect(hour).toHaveValue("06");
  await expect(minute).toHaveValue("45");
  await expect(button(time, "PM")).toHaveAttribute("aria-pressed", "true");
  await editor.getByLabel("Title", { exact: true }).fill("Weekly shop");
  await save.click();
  await expect(editor).toHaveCount(0);
  expect((await storedWorkspace(page)).pendingImport.edits[0].details.time).toBe("18:45:14");

  await button(market, "Edit").click();
  await clear.click();
  await expect(hour).toBeEmpty();
  await expect(minute).toBeEmpty();
  await expect(button(time, "PM")).toHaveAttribute("aria-pressed", "true");
  await save.click();
  await expect(error).toHaveText("Time is required");
  await expect(hour).toHaveAccessibleDescription("Time is required");
  await expect(minute).toHaveAttribute("aria-invalid", "true");

  await hour.pressSequentially("abc+-.");
  await expect(hour).toBeEmpty();
  await hour.pressSequentially("1");
  await expect(hour).toBeFocused();
  await hour.pressSequentially("a2");
  await expect(hour).toHaveValue("12");
  await expect(minute).toBeFocused();
  await hour.press("End");
  await hour.pressSequentially("x");
  await expect(hour).toHaveValue("12");
  await expect(hour).toBeFocused();
  await minute.focus();
  await page.keyboard.insertText("minutes 0a5:678");
  await expect(minute).toHaveValue("05");
  await expect(error).toHaveCount(0);
  await minute.fill("60");
  await expect(error).toHaveText("Enter a valid time");
  await hour.fill("20");
  await expect(hour).toBeFocused();

  for (const width of [820, 320]) {
    await page.setViewportSize({ width, height: 750 });
    await hour.fill("");
    await hour.pressSequentially("0");
    await expect(hour).toBeFocused();
    await hour.pressSequentially("9");
    await expect(hour).toHaveValue("09");
    await expect(minute).toBeFocused();
    await minute.fill("4");
    await minute.press("Backspace");
    await expect(minute).toBeFocused();
    await expect(minute).toBeEmpty();
    await minute.press("Backspace");
    await expect(hour).toBeFocused();
    expect(await hour.evaluate((input) => [input.selectionStart, input.selectionEnd])).toEqual([2, 2]);
    await hour.fill("7");
    await expect(hour).toHaveValue("07");
    await expect(minute).toBeFocused();
  }
  await minute.fill("5");
  await button(time, "AM").click();
  await expect(minute).toHaveValue("05");
  await expect(error).toHaveCount(0);
  expect(await editor.locator(".merchant-modal-body").evaluate((body) => body.scrollWidth)).toBe(
    await editor.locator(".merchant-modal-body").evaluate((body) => body.clientWidth),
  );
  await save.click();
  await expect(editor).toHaveCount(0);
  await page.reload();
  await expect(market.getByText("07:05 AM", { exact: true })).toBeVisible();
  expect((await storedWorkspace(page)).pendingImport.edits[0].details.time).toBe("07:05:00");
});

test("saves a merchant from the preview editor and refreshes related rows without saving the batch", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 750 });
  await addParser(page, "Main bank");
  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "statement.pdf", sample);
  await previewStatement(page);
  const next = sampleWithText("Fresh Market", "Fresh Marker").toString("latin1").replace("05/09/2026", "06/09/2026");
  await uploadPdf(page, "next.pdf", Buffer.from(next, "latin1"));
  await previewStatement(page);

  const helpers = page.getByRole("region", { name: "Import helper data" });
  await helpers.locator('input[type="file"]').setInputFiles({
    name: "helper.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify([{
      date: "2026-09-06", time: "18:45:14", spentFrom: "Main bank",
      paidTo: "Fresh Marker", amount: "1250.00", transaction_type: "debit",
    }])),
  });
  await button(page.getByRole("dialog", { name: "Review helper transactions" }), "Add helpers").click();
  await button(review(page), "Enrich Data").click();
  const relatedRow = transactionRows(review(page)).filter({ hasText: "Fresh Marker" });
  await expect(relatedRow.getByText("06:45 PM", { exact: true })).toBeVisible();
  await expect(relatedRow).toHaveAttribute("data-review-state", "warning");
  await expect(relatedRow).not.toHaveAttribute("data-review-ready");

  const firstRow = transactionRows(review(page)).filter({ has: page.getByText("Fresh Market", { exact: true }) });
  await button(firstRow, "Edit").click();
  const transaction = page.getByRole("dialog", { name: "Edit preview transaction" });
  const checklist = transaction.getByRole("complementary", { name: "Review checklist" });
  await expect(checklist).toContainText("Still needed: title, category.");
  await transaction.getByLabel("Title", { exact: true }).fill("Just this purchase");
  await expect(checklist).toContainText("Still needed: category.");
  await expect(transaction.getByText("Time unknown · 12:00 AM by default")).toBeVisible();
  await button(transaction, "Edit merchant").click();
  const merchant = page.getByRole("dialog", { name: "Edit merchant" });
  await expect(page.locator("dialog.transaction-editor[open]")).toBeVisible();
  expect((await merchant.boundingBox()).height).toBeLessThanOrEqual(460);
  await merchant.getByLabel("Nickname").fill("Neighbourhood Market");
  await merchant.getByLabel("Default transaction title").fill("Grocery run");
  await merchant.getByText("Aliases (optional)", { exact: true }).click();
  const aliases = merchant.getByLabel("Merchant aliases");
  await aliases.fill("Fresh Marker");
  await aliases.press("Enter");
  await merchant.getByRole("combobox", { name: "Category" }).fill("Groceries");
  await button(merchant, "Add category “Groceries”").click();
  await merchant.getByRole("combobox", { name: "Tags" }).fill("Old merchant tag");
  await button(merchant, "Add tag “Old merchant tag”").click();
  await expect.poll(() => merchant.locator(".merchant-modal-body").evaluate((body) => body.scrollWidth <= body.clientWidth))
    .toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await button(merchant, "Save merchant").click();
  await expect(merchant).toHaveCount(0);
  await expect(button(transaction, "Edit merchant")).toBeFocused();
  await expect(transaction.getByLabel("Title", { exact: true })).toHaveValue("Just this purchase");
  await expect(transaction.getByRole("textbox", { name: "Description", exact: true })).toHaveValue("");
  await expect(transaction.getByRole("combobox", { name: "Category" })).toHaveValue("Groceries");
  await expect(checklist).toHaveCount(0);
  const originalRow = transactionRows(review(page)).filter({ hasText: "Statement: Fresh Market" });
  await expect(originalRow).toContainText("12:00 AM (assumed)");
  await expect(originalRow).toHaveAttribute("data-review-state", "warning");
  await expect(originalRow).toContainText("Time is assumed");
  await transaction.getByRole("combobox", { name: "Tags" }).fill("Personal tag");
  await button(transaction, "Add tag “Personal tag”").click();
  expect(await storedWorkspace(page)).toMatchObject({
    imports: [], transactionHistory: [], categories: [{ title: "Groceries" }],
    merchants: [{ nickname: "Neighbourhood Market", defaultTitle: "Grocery run", aliases: ["Fresh Marker"] }],
  });
  await button(transaction, "Save preview edit").click();
  await expect(transaction).toHaveCount(0);
  await expect(originalRow).not.toContainText("12:00 AM (assumed)");
  await expect(originalRow).not.toHaveAttribute("data-review-state", /.+/);
  expect((await storedWorkspace(page)).pendingImport.edits[0].details)
    .toMatchObject({ time: "00:00:00", timeSource: "actual" });
  await expect(relatedRow.getByText("Grocery run")).toBeVisible();
  await expect(relatedRow.getByText("06:45 PM", { exact: true })).toBeVisible();
  await expect(relatedRow).not.toHaveAttribute("data-review-state", /.+/);
  await expect(relatedRow).toHaveCSS("background-color", "rgb(240, 250, 244)");

  await button(relatedRow, "Edit").click();
  await button(transaction, "Edit merchant").click();
  await merchant.getByLabel("Default transaction title").fill("Weekly groceries");
  await merchant.getByLabel("Default transaction description").fill("Everyday essentials");
  await merchant.getByRole("combobox", { name: "Category" }).fill("Household food");
  await button(merchant, "Add category “Household food”").click();
  await button(merchant, "Remove tag Old merchant tag").click();
  await merchant.getByRole("combobox", { name: "Tags" }).fill("Current merchant tag");
  await button(merchant, "Add tag “Current merchant tag”").click();
  await button(merchant, "Save merchant").click();
  await button(transaction, "Cancel").click();
  await page.reload();

  await expect(relatedRow).toContainText("Weekly groceries");
  await expect(relatedRow).toContainText("Current merchant tag");
  const editedRow = transactionRows(review(page)).filter({ hasText: "Just this purchase" });
  await expect(editedRow).toContainText("Everyday essentials");
  await expect(editedRow).toContainText("Household food");
  await expect(editedRow).toContainText("Personal tag");
  await expect(editedRow).toContainText("Current merchant tag");
  await expect(editedRow).not.toContainText("Old merchant tag");
  await button(review(page), "Reject import").click();
  await button(page.getByRole("dialog", { name: "Reject pending import?" }), "Reject import").click();
  await expect(review(page)).toHaveCount(0);
  expect(await storedWorkspace(page)).toMatchObject({
    imports: [], transactionHistory: [], merchants: [{ nickname: "Neighbourhood Market" }],
  });
});

test("links a new statement name to a saved merchant without moving historical transactions", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  const before = await storedWorkspace(page);
  const savedMerchant = before.merchants.find(({ name }) => name === "Fresh Market");
  const next = sampleWithText("Fresh Market", "Corner Store").toString("latin1").replace("05/09/2026", "06/09/2026");
  await uploadPdf(page, "next.pdf", Buffer.from(next, "latin1"));
  await previewStatement(page);

  const row = transactionRows(review(page)).filter({ hasText: "Corner Store" });
  await button(row, "Corner Store").click();
  const previousExpenses = page.getByRole("dialog", { name: "Previous expenses" });
  await expect(previousExpenses.getByText("No previous expenses found for this merchant.")).toBeVisible();
  await expect(button(previousExpenses, "Use this")).toHaveCount(0);
  await button(previousExpenses, "Close").click();
  await button(row, "Edit").click();
  const transaction = page.getByRole("dialog", { name: "Edit preview transaction" });
  await transaction.getByRole("textbox", { name: "Title", exact: true }).fill("Only this purchase");
  await button(transaction, "Edit merchant").click();
  const merchant = page.getByRole("dialog", { name: "Edit merchant" });
  await merchant.getByText("Link to an existing merchant", { exact: true }).click();
  await merchant.getByRole("combobox", { name: "Existing merchant" }).fill(savedMerchant.name.slice(0, 5));
  await merchant.getByRole("option", { name: savedMerchant.name }).click();
  await button(merchant, "Link merchant").click();
  await expect(merchant).toHaveCount(0);
  await expect(transaction.getByRole("textbox", { name: "Title", exact: true })).toHaveValue("Only this purchase");
  await button(transaction, "Cancel").click();
  await expect(row.getByRole("cell", { name: "Fresh Market Statement: Corner Store", exact: true })).toBeVisible();
  await button(review(page), "Reject import").click();
  await button(page.getByRole("dialog", { name: "Reject pending import?" }), "Reject import").click();
  const after = await storedWorkspace(page);
  expect(after.transactionHistory).toEqual(before.transactionHistory);
  expect(after.merchants).toEqual(before.merchants.map((merchant) => merchant.id === savedMerchant.id
    ? { ...merchant, aliases: ["Corner Store"] } : merchant));

  await uploadPdf(page, "next.pdf", Buffer.from(next, "latin1"));
  await previewStatement(page);
  await expect(row.getByRole("cell", { name: "Fresh Market Statement: Corner Store", exact: true })).toBeVisible();
});

test("reuses saved expenses from a preview merchant without copying another transaction's facts", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  await pageLink(page, "Expenses").click();
  const existing = transactionRows(page.getByRole("region", { name: "All expenses" })).filter({ hasText: "Fresh Market" });
  await button(existing, "Edit expense").click();
  const expenseEditor = page.getByRole("dialog", { name: "Edit expense" });
  await expenseEditor.getByLabel("Title", { exact: true }).fill("Family groceries");
  await expenseEditor.getByLabel("Description", { exact: true }).fill("Weeknight ingredients");
  await expenseEditor.getByRole("combobox", { name: "Category" }).fill("Food");
  await button(expenseEditor, "Add category “Food”").click();
  await expenseEditor.getByRole("combobox", { name: "Tags" }).fill("Dinner");
  await button(expenseEditor, "Add tag “Dinner”").click();
  const savedTime = expenseEditor.getByRole("group", { name: "Time", exact: true });
  await savedTime.getByRole("textbox", { name: "Hour" }).fill("06");
  await savedTime.getByRole("textbox", { name: "Minute" }).fill("35");
  await button(savedTime, "PM").click();
  await button(expenseEditor, "Save expense").click();
  await expect(expenseEditor).toHaveCount(0);

  await pageLink(page, "Merchants").click();
  const merchantRow = transactionRows(page.getByRole("region", { name: "Merchant directory" })).filter({ hasText: "Fresh Market" });
  await button(merchantRow, "Edit merchant").click();
  const merchant = page.getByRole("dialog", { name: "Edit merchant" });
  await merchant.getByLabel("Nickname", { exact: true }).fill("Neighbourhood Market");
  const aliases = merchant.getByLabel("Merchant aliases");
  await aliases.fill("Corner Store");
  await aliases.press("Enter");
  await button(merchant, "Save merchant").click();
  await expect(merchant).toHaveCount(0);
  const before = await storedWorkspace(page);

  await pageLink(page, "Statement imports").click();
  const next = sampleWithText("Fresh Market", "Corner Store").toString("latin1")
    .replace("05/09/2026", "06/09/2026").replace("1,250.00", "1,450.00");
  await uploadPdf(page, "next.pdf", Buffer.from(next, "latin1"));
  await button(page, "Preview transactions").click();
  const tagging = page.getByRole("dialog", { name: "Tag statement transactions" });
  await button(tagging, "Remove tag Main bank").click();
  await tagging.getByRole("combobox", { name: "Tags for selected rows" }).fill("Current account");
  await button(tagging, "Add tag “Current account”").click();
  await acceptStatementTags(page);

  const incoming = transactionRows(review(page)).filter({ hasText: "Statement: Corner Store" });
  const editor = page.getByRole("dialog", { name: "Edit preview transaction" });
  await button(incoming, "Edit").click();
  await editor.getByLabel("Title", { exact: true }).fill("Current draft");
  await button(editor, "Save preview edit").click();
  await expect(editor).toHaveCount(0);
  const staged = await storedWorkspace(page);

  await page.setViewportSize({ width: 320, height: 750 });
  const historyDialog = page.getByRole("dialog", { name: "Previous expenses" });
  const previous = historyDialog.getByRole("article", { name: "Family groceries" });
  await button(incoming, "Neighbourhood Market").click();
  await expect(historyDialog.getByRole("article")).toHaveCount(1);
  await expect(previous).toContainText("Weeknight ingredients");
  await expect(previous).toContainText("06:35 PM");
  await expect(previous).toContainText("1,250.00");
  await expect(previous).toContainText("Food");
  await expect(previous).toContainText("Dinner");
  await expect(historyDialog.getByText("Current draft", { exact: true })).toHaveCount(0);
  await button(previous, "Use this").click();
  await expect(historyDialog).toHaveCount(0);
  await expect(editor.getByLabel("Title", { exact: true })).toHaveValue("Family groceries");
  await expect(editor.getByRole("textbox", { name: "Description", exact: true })).toHaveValue("Weeknight ingredients");
  await expect(editor.getByRole("combobox", { name: "Category" })).toHaveValue("Food");
  await expect(editor.locator(".merchant-labels .tag-pill")).toHaveText(["Dinner", "Current account"]);
  await expect(editor.getByRole("group", { name: "Time", exact: true }).getByRole("textbox", { name: "Hour" })).toHaveValue("12");
  await expect(editor.locator(".transaction-statement-facts")).toContainText(/06 Sept? 2026/);
  await expect(editor.locator(".transaction-statement-facts")).toContainText("1,450.00");
  expect(await storedWorkspace(page)).toEqual(staged);
  await button(editor, "Save preview edit").click();
  await expect(incoming.getByText("Family groceries", { exact: true })).toBeVisible();
  expect((await storedWorkspace(page)).transactionHistory).toEqual(before.transactionHistory);
});

test("reimporting the same PDF under another filename is idempotent and parser names remain unique", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  const before = await storedWorkspace(page);
  await uploadPdf(page, "renamed.pdf", sample);
  await previewStatement(page, true);
  await expect(review(page).getByRole("cell", { name: "Confirmed duplicate" })).toHaveCount(6);
  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toContainText("Ignored 6 duplicates.");
  expect((await storedWorkspace(page)).imports).toEqual(before.imports);
  expect((await storedWorkspace(page)).transactionHistory).toEqual(before.transactionHistory);

  const form = await addParserForm(page);
  await form.getByLabel("Parser name").fill(" ＭＡＩＮ ＢＡＮＫ ");
  await form.getByLabel("Parser function", { exact: true }).fill(parserCode);
  await button(form, "Save parser").click();
  await expect(page.getByRole("alert")).toContainText("parser name is already in use");
  expect((await storedWorkspace(page)).imports).toHaveLength(1);
});

test("restores a cumulative review after reload and rejects the batch only after confirmation", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  const before = await storedWorkspace(page);
  await uploadPdf(page, "next.pdf", sampleWithText("Fresh Market", "Corner Store"));
  await previewStatement(page);
  const first = await storedWorkspace(page);
  await addParser(page, "Second bank", parserCode.replaceAll(primaryIssuer, otherIssuer));
  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "another.pdf", sampleWithText(primaryIssuer, otherIssuer));
  await expect(transactionRows(review(page))).toHaveCount(6);
  await previewStatement(page);
  await expect(transactionRows(review(page))).toHaveCount(12);
  const staged = await storedWorkspace(page);
  expect(staged.pendingImport.statements[0]).toEqual(first.pendingImport.statements[0]);
  expect(staged.imports).toEqual(before.imports);

  await page.reload();
  await expect(transactionRows(review(page))).toHaveCount(12);
  await expect(review(page).locator(".preview-heading p")).toHaveText("next.pdf · another.pdf");
  await expect(review(page).getByRole("table")).not.toContainText(/next\.pdf|another\.pdf/);
  expect((await storedWorkspace(page)).pendingImport).toEqual(staged.pendingImport);

  await button(review(page), "Reject import").click();
  const dialog = page.getByRole("dialog", { name: "Reject pending import?" });
  await button(dialog, "Cancel").click();
  await expect(transactionRows(review(page))).toHaveCount(12);
  await button(review(page), "Reject import").click();
  await button(dialog, "Reject import").click();
  await expect(review(page)).toHaveCount(0);
  await expect(button(page, "Choose PDF")).toBeVisible();
  const after = await storedWorkspace(page);
  expect(after.pendingImport).toBeUndefined();
  expect(after.imports).toEqual(before.imports);
  expect(after.parsers).toEqual(staged.parsers);
});

test("keeps a failed batch save in review across reload and commits both statements on retry", async ({ page }) => {
  const code = parserCode.replace("return { date, description, amount", 'return { spentFrom: "Main bank", date, description, amount');
  await addParser(page, "Main bank", code);
  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "statement.pdf", sample);
  await previewStatement(page);
  await uploadPdf(page, "second.pdf", sampleWithText("Fresh Market", "Corner Store"));
  await previewStatement(page);
  await expect(transactionRows(review(page))).toHaveCount(12);
  const { pendingImport } = await storedWorkspace(page);
  expect(pendingImport.statements[0].originalParsedData.transactions[0]).toMatchObject({
    spentFrom: "Main bank", description: "Salary credit",
  });
  expect(pendingImport.statements[0].transactions[0]).not.toHaveProperty("spentFrom");

  await page.evaluate((key) => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key) throw new DOMException("Storage is full", "QuotaExceededError");
      return original.call(this, name, value);
    };
  }, STORAGE_KEY);

  await button(review(page), "Save transactions").click();
  await expect(review(page).getByRole("alert")).toContainText("The import could not be saved");
  expect(await storedWorkspace(page)).toMatchObject({ imports: [], pendingImport });

  await page.reload();
  await expect(transactionRows(review(page))).toHaveCount(12);
  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toHaveText("Saved 7 transactions from 2 statements. Ignored 5 duplicates.");
  const savedWorkspace = await storedWorkspace(page);
  expect(savedWorkspace.pendingImport).toBeUndefined();
  expect(savedWorkspace.imports.map(({ id }) => id)).toEqual(pendingImport.statements.map(({ id }) => id).reverse());
  expect(savedWorkspace.imports[1].originalParsedData).toEqual(pendingImport.statements[0].originalParsedData);
  await pageLink(page, "Parsers").click();
  await expect(library(page).getByRole("link", { name: "Main bank 12 transactions" })).toHaveCount(1);
});

test("simultaneous staging with different parsers adds a PDF once to the shared review", async ({ page, context }) => {
  await addParser(page, "Main bank");
  await addParser(page, "Second parser");
  await pageLink(page, "Statement imports").click();
  const other = await context.newPage();
  await other.goto("/");
  await Promise.all([page, other].map((tab) => uploadPdf(tab, "statement.pdf", sample)));
  await Promise.all([page, other].map((tab) => button(tab, "Preview transactions").click()));
  await Promise.all([page, other].map((tab) => expect(tab.getByRole("region", { name: "Choose a parser" })).toBeVisible()));
  await Promise.all([[page, "Main bank"], [other, "Second parser"]].map(async ([tab, name]) => {
    await button(tab.getByRole("region", { name: "Choose a parser" }), name).click();
    await acceptStatementTags(tab);
    await expect(review(tab)).toBeVisible();
  }));

  await expect.poll(async () => {
    const statuses = await Promise.all(
      [page, other].map((tab) => tab.getByRole("status").allTextContents()),
    );
    return statuses.flat();
  }).toEqual([expect.stringContaining("This statement is already in the pending review.")]);
  expect((await storedWorkspace(page)).pendingImport.statements).toHaveLength(1);
  await button(review(page), "Save transactions").click();
  await expect(review(page)).toHaveCount(0);
  await expect(review(other)).toHaveCount(0);
  const workspace = await storedWorkspace(page);
  expect(workspace.imports).toHaveLength(1);
  const winner = workspace.parsers.find(({ id }) => id === workspace.imports[0].parserId);
  for (const tab of [page, other]) {
    await tab.goto("/#transactions");
    await expect(transactionRows(saved(tab))).toHaveCount(6);
    await pageLink(tab, "Parsers").click();
    await expect(library(tab).getByRole("link", { name: `${winner.name} 6 transactions` })).toHaveCount(1);
  }
});

test("does not reject statements added in another tab after the confirmation opens", async ({ page, context }) => {
  await addParser(page, "Main bank");
  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "statement.pdf", sample);
  await previewStatement(page);
  await button(review(page), "Reject import").click();
  const dialog = page.getByRole("dialog", { name: "Reject pending import?" });

  const other = await context.newPage();
  await other.goto("/");
  await uploadPdf(other, "another.pdf", sampleWithText("Fresh Market", "Corner Store"));
  await previewStatement(other);
  await expect(transactionRows(review(other))).toHaveCount(12);

  await button(dialog, "Reject import").click();
  await expect(dialog.getByRole("alert")).toContainText("The pending import changed in another tab.");
  await button(dialog, "Cancel").click();
  await expect(transactionRows(review(page))).toHaveCount(12);
  expect((await storedWorkspace(page)).imports).toEqual([]);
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

test("accepts dropped helper and backup files and ignores missed drops", async ({ page }) => {
  // Returns whether the app stopped the browser from opening the file itself.
  function drop(target, files) {
    return target.evaluate((element, files) => {
      const dataTransfer = new DataTransfer();
      for (const [name, text] of files) dataTransfer.items.add(new File([text], name, { type: "application/json" }));
      const send = (type) => element.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true }));
      return [send("dragover"), send("drop")].every((allowed) => !allowed);
    }, files);
  }

  const helperFile = ["helper.json", JSON.stringify([{
    date: "2026-09-05", time: "09:13:00", spentFrom: "Main bank",
    paidTo: "Fresh Market", amount: "1250.00", transaction_type: "debit",
  }])];
  const helpers = page.getByRole("region", { name: "Import helper data" });
  const helperReview = page.getByRole("dialog", { name: "Review helper transactions" });
  const helperZone = helpers.locator(".helper-file");
  expect(await drop(page.locator("h1"), [helperFile])).toBe(true);
  await expect(helperReview).toHaveCount(0);
  expect(await drop(helperZone, [helperFile, helperFile])).toBe(true);
  await expect(helpers.getByRole("alert")).toHaveText("Choose one helper file at a time.");
  await drop(helperZone, [["helper.pdf", "test"]]);
  await expect(helpers.getByRole("alert")).toHaveText("Choose a .json file.");
  const excitement = () => helperZone.locator(".mascot").evaluate((mascot) => Number(getComputedStyle(mascot).getPropertyValue("--excite")));
  expect(await excitement()).toBe(0);
  const dragOver = (item) => helperZone.evaluate((element, item) => {
    const dataTransfer = new DataTransfer();
    if (item === "file") dataTransfer.items.add(new File(["[]"], "helper.json"));
    else dataTransfer.setData("text/plain", item);
    element.dispatchEvent(new DragEvent("dragover", { dataTransfer, bubbles: true, cancelable: true }));
  }, item);
  await dragOver("some text");
  await expect(helperZone).not.toHaveClass(/dragging/);
  await dragOver("file");
  await expect.poll(excitement).toBe(1);
  await helperZone.dispatchEvent("dragleave");
  await expect.poll(excitement).toBe(0);
  await drop(helperZone, [helperFile]);
  await button(helperReview, "Add helpers").click();
  await expect(helpers.getByRole("status")).toContainText("Added 1 helper record.");

  await pageLink(page, "Backups").click();
  const downloadPromise = page.waitForEvent("download");
  await button(page, "Download backup").click();
  const backupFile = ["backup.json", await readFile(await (await downloadPromise).path(), "utf8")];
  await page.getByRole("link", { name: "Restore a backup" }).click();
  const backupZone = page.getByRole("region", { name: "Restore from a backup" }).locator(".backup-file");
  await drop(backupZone, [backupFile]);
  await expect(page.getByRole("status")).toContainText("1 helper record");
  await expect(backupZone).not.toHaveClass(/dragging/);
  await drop(backupZone, [backupFile, backupFile]);
  await expect(page.getByRole("alert")).toHaveText("Choose one backup file at a time.");
  await expect(button(page, "Restore workspace")).toHaveCount(0);

  await pageLink(page, "Statement imports").click();
  await expect(helperZone).toBeVisible();
  expect(await drop(page.locator("h1"), [helperFile])).toBe(true);
});

test("groups sidebar links and opens all workspace pages at mobile width", async ({ page }) => {
  const navigation = page.getByRole("navigation", { name: "Workspace" });
  const links = navigation.getByRole("link");
  await expect(links.first()).toHaveAccessibleName("Statement imports");
  await expect(links.first()).toHaveAttribute("aria-current", "page");
  await expect(navigation.getByRole("group", { name: "Transactions" }).getByRole("link"))
    .toHaveText(["Expenses", "Credits", "Analytics"], { useInnerText: true });
  await expect(navigation.getByRole("group", { name: "Library" }).getByRole("link"))
    .toHaveText(["Merchants", "Categories & Tags", "Parsers"], { useInnerText: true });
  await expect(links.last()).toHaveAccessibleName("Backups");
  await page.setViewportSize({ width: 320, height: 750 });
  for (const [name, empty, title = name] of [
    ["Statement imports", "Import a statement"],
    ["Expenses", "No saved expenses yet"],
    ["Credits", "No saved credits yet"],
    ["Analytics", "Nothing to analyse yet"],
    ["Merchants", "No merchants yet"],
    ["Categories & Tags", "No categories yet."],
    ["Parsers", "No saved parsers yet", "Parser Library"],
    ["Backups", "Download a full backup"],
  ]) {
    // Small screens show Backups in the header instead of the navigation bar.
    const link = name === "Backups" ? page.getByRole("link", { name, exact: true }) : pageLink(page, name);
    await link.click();
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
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
    await acceptStatementTags(page);
    await expect(transactionRows(review(page))).toHaveCount(6);
    const previewHeading = review(page).getByRole("heading", { name: "Preview transactions", exact: true });
    await expect(previewHeading).toBeFocused();
    expect((await previewHeading.boundingBox()).y).toBeLessThan(100);
    const save = button(review(page), "Save transactions");
    await expect(save).toBeInViewport();
    const saveBounds = await save.boundingBox();
    expect(saveBounds.height).toBeGreaterThanOrEqual(44);
    expect(saveBounds.y + saveBounds.height).toBeLessThan((await navigation.boundingBox()).y);
    await expect(transactionRows(review(page)).first()).toHaveCSS("display", "grid");
    await expect(transactionRows(review(page)).first().getByText("Category", { exact: true })).toBeVisible();
    await expect(transactionRows(review(page)).first().getByText("Tags", { exact: true })).toBeVisible();
    await button(review(page), "JSON").tap();
    await expect(review(page).getByLabel("Transaction JSON")).toContainText(filename);
    await expectNoHorizontalScrolling(page, 320);
    await save.tap();
    await expect(page.getByRole("status")).toHaveText(`Saved 6 transactions under ${name}.`);
    await pageLink(page, "Parsers").tap();
    await parser.getByRole("link", { name: `${name} 6 transactions` }).tap();
    await expect(transactionRows(saved(page))).toHaveCount(6);
    await expectNoHorizontalScrolling(page, 320);
    const downloaded = page.waitForEvent("download");
    await button(saved(page), "Download JSON").tap();
    expect((await downloaded).suggestedFilename()).toBe("transactions.json");

    await pageLink(page, "Expenses").tap();
    const expenses = page.getByRole("region", { name: "Expenses table" });
    await expect(transactionRows(expenses)).toHaveCount(4);
    await expect(button(calendar(page), "September 2026")).toBeVisible();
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
      for (const text of [".merchant-summary", ".tag-pill"]) {
        expect((await transactionRows(expenses).first().locator(text).first().boundingBox()).width).toBeGreaterThan(90);
      }
    }
  });
});

test("lists all saved debits as expenses and leaves credits in the transaction archive", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  await saveNewParser(page, "Household bank", otherIssuer);
  await pageLink(page, "Expenses").click();

  const expenses = page.getByRole("region", { name: "All expenses" });
  await expect(transactionRows(expenses)).toHaveCount(8);
  await expect(expenses.getByText("Rs. 9,138.00", { exact: true })).toBeVisible();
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

test("reconciles overlaps by account, time and reference and keeps the statement evidence", async ({ page }) => {
  await addParser(page, "Main bank", `${parserCode.replace("function parseStatement(", "function parseFixture(")}
    function parseStatement(pages) {
      const statement = parseFixture(pages);
      if (!statement) return null;
      const row = statement.transactions.find(({ description }) => description === "Fresh Market");
      const exact = { ...row, time: "09:30:00", reference: "000123" };
      const marker = statement.transactions[2].description;
      const transactions = marker === "Mobile Bill"
        ? [exact, { ...exact, time: "16:45:00", balance: "62500.00" },
          { ...exact, reference: "000456", balance: "61250.00" }, row]
        : marker === "MOBILE BILL" ? [exact] : [exact, row];
      return { ...statement, accountId: marker === "MOBILE BILL" ? "test-account-02" : "test-account-01", transactions };
    }
  `);
  await pageLink(page, "Statement imports").click();

  for (const [name, pdf, rowCount, newCount] of [
    ["first.pdf", sample, 2, 2],
    ["overlap.pdf", sampleWithText("Mobile bill", "Mobile Bill"), 4, 2],
    ["other-account.pdf", sampleWithText("Mobile bill", "MOBILE BILL"), 1, 1],
  ]) {
    await uploadPdf(page, name, pdf);
    await previewStatement(page);
    await expect(transactionRows(review(page))).toHaveCount(rowCount);
    await button(review(page), "Save transactions").click();
    await expect(page.getByRole("status")).toContainText(`Saved ${newCount} transaction`);
  }

  const { imports } = await storedWorkspace(page);
  expect(imports.map(({ transactions }) => transactions.length)).toEqual([1, 4, 2]);
  expect(imports[1].transactions[0]).toMatchObject({ time: "09:30:00", reference: "000123" });

  await pageLink(page, "Expenses").click();
  await page.reload();
  const expenses = page.getByRole("region", { name: "All expenses" });
  await expect(transactionRows(expenses)).toHaveCount(5);
  await expect(expenses.getByText("Rs. 6,250.00", { exact: true })).toBeVisible();
  await expect(expenses.getByText("04:45 PM", { exact: true })).toHaveCount(1);

  await pageLink(page, "Merchants").click();
  const market = page.getByRole("row", { name: /Fresh Market/ });
  await expect(market.getByRole("cell", { name: "5", exact: true })).toBeVisible();
  await expect(market.getByRole("cell", { name: "Rs. 6,250.00" })).toBeVisible();

  await page.goto("/#transactions");
  await expect(transactionRows(saved(page))).toHaveCount(7);
  await saved(page).getByRole("link", { name: "Manage individual statements" }).click();
  const statements = page.getByRole("region", { name: "Saved statement files" });
  const first = statements.getByRole("listitem").filter({ hasText: "first.pdf" });
  await first.getByRole("link", { name: "View rows" }).click();
  await expect(transactionRows(saved(page))).toHaveCount(2);
  await saved(page).getByRole("link", { name: "Back to saved statements" }).click();
  await button(first, "Delete statement").click();
  await button(page.getByRole("dialog", { name: "Delete statement “first.pdf”?" }), "Delete statement").click();
  await expect(first).toHaveCount(0);
  const remaining = await storedWorkspace(page);
  expect(remaining.imports).toEqual(imports.slice(0, 2));
  expect(remaining.transactionHistory).toHaveLength(5);
  expect(remaining.transactionHistory.flatMap(({ sourceIds }) => sourceIds).every((id) => !id.startsWith(`${imports[2].id}:`))).toBe(true);
  await pageLink(page, "Expenses").click();
  await expect(transactionRows(expenses)).toHaveCount(5);
});

test("deletes parser and merchant profiles without losing saved statement rows or expenses", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  const before = await storedWorkspace(page);

  await pageLink(page, "Parsers").click();
  await button(library(page).getByRole("article", { name: "Main bank" }), "Delete parser").click();
  await button(page.getByRole("dialog", { name: "Delete parser “Main bank”?" }), "Delete parser").click();
  await expect(library(page).getByText("No saved parsers yet")).toBeVisible();
  expect(await storedWorkspace(page)).toEqual({ ...before, parsers: [] });
  await page.goto("/#transactions");
  await page.getByLabel("Filter by parser").selectOption({ label: "Main bank" });
  await expect(transactionRows(saved(page))).toHaveCount(6);

  await pageLink(page, "Merchants").click();
  const market = page.getByRole("row", { name: /Fresh Market/ });
  await button(market, "Delete merchant").click();
  await button(page.getByRole("dialog", { name: "Delete merchant “Fresh Market”?" }), "Delete merchant").click();
  await expect(market).toHaveCount(0);
  await pageLink(page, "Expenses").click();
  const expenses = page.getByRole("region", { name: "All expenses" });
  await expect(transactionRows(expenses)).toHaveCount(4);
  await expenses.getByLabel("Search expenses").fill("Fresh Market");
  const expense = transactionRows(expenses).filter({ hasText: "Fresh Market" });
  await expect(expense).toHaveCount(1);
  await expect(button(expense, "Edit expense")).toBeVisible();
  await button(expense, "Show details for Fresh Market").click();
  await expect(expense.getByText("Unassigned", { exact: true })).toBeVisible();
  const after = await storedWorkspace(page);
  expect(after.imports).toEqual(before.imports);
  expect(after.transactionHistory).toEqual(before.transactionHistory.map((transaction) =>
    transaction.merchantId === before.merchants.find(({ name }) => name === "Fresh Market").id
      ? { ...transaction, merchantId: null } : transaction,
  ));
});

test("blocks ambiguous date-only overlaps and preserves a one-to-one decision across reload", async ({ page }) => {
  const code = `${parserCode.replace("function parseStatement(", "function parseFixture(")}
    function parseStatement(pages) {
      const statement = parseFixture(pages);
      if (!statement) return null;
      const row = { ...statement.transactions[1], balance: null };
      return { ...statement, transactions: [row, row] };
    }
  `;
  await addParser(page, "Main bank", code);
  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "first.pdf", sample);
  await previewStatement(page);
  await expect(review(page).getByRole("cell", { name: "New transaction" })).toHaveCount(2);
  await uploadPdf(page, "overlap.pdf", sampleWithText("Mobile bill", "Mobile Bill"));
  await previewStatement(page);
  const save = button(review(page), "Save transactions");
  const conflicts = review(page).getByRole("button", { name: "Resolve conflict" });
  await expect(conflicts).toHaveCount(2);
  await expect(save).toBeDisabled();
  expect((await storedWorkspace(page)).transactionHistory).toEqual([]);

  const disputed = transactionRows(review(page)).filter({ has: page.getByRole("button", { name: "Resolve conflict" }) }).first();
  await button(disputed, "Edit").click();
  const edit = page.getByRole("dialog", { name: "Edit preview transaction" });
  await expect(edit.getByRole("complementary", { name: "Review checklist" })).toContainText("Use Resolve conflict");
  await edit.getByLabel("Title", { exact: true }).fill("Reviewed purchase");
  await button(edit, "Save preview edit").click();
  await expect(conflicts).toHaveCount(2);
  await expect(save).toBeDisabled();

  await conflicts.first().click();
  const dialog = page.getByRole("dialog", { name: "Resolve statement conflict" });
  await expect(dialog.getByText(/first\.pdf · Row/)).toHaveCount(2);
  await dialog.getByRole("radio", { name: /first\.pdf · Row 1/ }).check();
  await button(dialog, "Save decision").click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(conflicts).toHaveCount(0);
  await expect(review(page).getByRole("cell", { name: "Confirmed duplicate" })).toHaveCount(2);
  await save.click();
  await expect(page.getByRole("status")).toHaveText("Saved 2 transactions from 2 statements. Ignored 2 duplicates.");
  const { transactionHistory, imports } = await storedWorkspace(page);
  expect(transactionHistory.map(({ sourceIds }) => sourceIds.length)).toEqual([2, 2]);
  expect(transactionHistory[0]).toMatchObject({ title: "Reviewed purchase", enriched: true, timeSource: "actual" });
  expect(Object.values(imports[0].reconciliationDecisions)).toEqual([transactionHistory[0].id]);
});

test("excludes unresolved preview rows without changing saved transactions or importing them on replay", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  const before = await storedWorkspace(page);
  const next = sampleWithText("Fresh Market", "Fresh Marker").toString("latin1").replace("05/09/2026", "06/09/2026");
  const pdf = Buffer.from(next, "latin1");
  await uploadPdf(page, "next.pdf", pdf);
  await previewStatement(page);

  const section = review(page);
  const row = transactionRows(section).filter({ hasText: "Fresh Marker" });
  const save = button(section, "Save transactions");
  await expect(button(row, "Review merchant match")).toBeVisible();
  await expect(save).toBeDisabled();
  await button(row, "Exclude row").click();
  await expect(row).toContainText("Excluded from import");
  await expect(transactionRows(section).last()).toContainText("Fresh Marker");
  await expect(row).toHaveCSS("background-color", "rgb(250, 228, 233)");
  await expect(row.getByText("Excluded from import", { exact: true })).toHaveCSS("color", "rgb(141, 28, 50)");
  await expect(button(row, "Review merchant match")).toHaveCount(0);
  await expect(save).toBeEnabled();
  await button(row, "Include row").click();
  await expect(save).toBeDisabled();
  await button(row, "Exclude row").click();
  await expect(save).toBeEnabled();

  await page.reload();
  await section.getByLabel("Review rows").selectOption({ label: "Excluded rows (1)" });
  await expect(transactionRows(section)).toHaveCount(1);
  await expect(button(row, "Include row")).toBeVisible();
  await save.click();
  await expect(page.getByRole("status")).toContainText("Ignored 5 duplicates. Excluded 1 row.");
  const after = await storedWorkspace(page);
  expect(after.merchants).toEqual(before.merchants);
  expect(after.transactionHistory.map(({ id }) => id)).toEqual(before.transactionHistory.map(({ id }) => id));
  expect(after.imports[0].excludedRowIndexes).toEqual([1]);
  expect(after.imports[0].originalParsedData.transactions[1].description).toBe("Fresh Marker");
  const newId = after.imports[0].id;
  expect(after.transactionHistory.flatMap(({ sourceIds }) => sourceIds)).not.toContain(`${newId}:1`);
  expect(after.transactionHistory.flatMap(({ sourceIds }) => sourceIds)).toContain(`${newId}:2`);
  await page.goto("/#transactions");
  await expect(transactionRows(saved(page))).toHaveCount(11);
  await expect(saved(page).getByText("Fresh Marker", { exact: true })).toHaveCount(0);

  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "renamed.pdf", pdf);
  await previewStatement(page, true);
  await expect(transactionRows(section)).toHaveCount(5);
  await expect(row).toHaveCount(0);
  await button(transactionRows(section).filter({ hasText: "Mobile bill" }), "Exclude row").click();
  await expect(section.getByText("Excluded from import", { exact: true })).toBeVisible();
  await save.click();
  await expect(page.getByRole("status")).toContainText("Ignored 4 duplicates. Excluded 1 row.");
  expect(await storedWorkspace(page)).toEqual(after);
});

test("searches expense descriptions, parser names and PDFs, and sorts by date and amount", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  await pageLink(page, "Expenses").click();

  const expenses = page.getByRole("region", { name: "All expenses" });
  const search = expenses.getByRole("searchbox", { name: "Search expenses" });
  await search.fill("  fReSh   MARKET  ");
  await expect(transactionRows(expenses)).toHaveCount(1);
  await expect(expenses.getByRole("cell", { name: "Fresh Market" })).toBeVisible();
  await expect(expenses.getByText("Rs. 1,250.00", { exact: true })).toBeVisible();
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

test("filters by calendar dates, tags and merchant and recalculates spending", async ({ page }) => {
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
  const dates = calendar(page);
  const tags = filters.getByRole("combobox", { name: "Tags", exact: true });
  const merchant = filters.getByRole("combobox", { name: "Merchant" });
  const table = page.getByRole("region", { name: "Expenses table" });
  await expect(button(dates, "September 2026")).toBeVisible();
  await expect(button(dates, "This month")).toHaveAttribute("aria-pressed", "true");
  await expect(transactionRows(table)).toHaveCount(4);
  await expect(table.getByRole("cell", { name: "Fresh Market" })).toBeVisible();
  await expect(table.getByRole("cell", { name: "Corner Store" })).toHaveCount(0);
  await expect(page.getByText("Rs. 4,569.00", { exact: true })).toBeVisible();

  await button(dates, "Next month").click();
  await expect(button(dates, "October 2026")).toBeVisible();
  await expect(page).toHaveURL(/from=2026-10-01&through=2026-10-31/);
  await expect(tags).toBeHidden();
  await button(filters, "Filters").click();
  await tags.click();
  await filters.getByRole("option", { name: "Main bank", exact: true }).click();
  await expect(page.getByText("No matching expenses")).toBeVisible();
  await button(filters, "Remove tag Main bank").click();
  await tags.click();
  await filters.getByRole("option", { name: "Household bank", exact: true }).click();
  await merchant.selectOption({ label: "Corner Store" });
  const merchantId = await merchant.inputValue();
  await expect(transactionRows(table)).toHaveCount(1);
  await expect(page.getByText("Rs. 1,250.00", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await page.reload();
  await expect(button(dates, "October 2026")).toBeVisible();
  await button(filters, "Filters 2 active").click();
  await expect(merchant).toHaveValue(merchantId);
  await expect(transactionRows(table)).toHaveCount(1);
  await button(filters, "Reset").click();
  await expect(button(dates, "September 2026")).toBeVisible();
  await expect(transactionRows(table)).toHaveCount(4);

  const day = (name) => dates.getByRole("button", { name });
  await day(/^12 Sept? 2026/).click();
  await button(dates, "Next month").click();
  await expect(page).not.toHaveURL(/from=/);
  await day(/^09 Oct 2026/).click();
  await expect(page).toHaveURL(/from=2026-09-12&through=2026-10-09/);
  await expect(transactionRows(table)).toHaveCount(4);

  await day(/^05 Oct 2026/).click();
  await button(dates, "Previous month").click();
  await day(/^18 Sept? 2026/).click();
  await expect(page).toHaveURL(/from=2026-09-18&through=2026-10-05/);
  await expect(transactionRows(table)).toHaveCount(2);

  await button(dates, "Select all of September 2026").click();
  await expect(page).not.toHaveURL(/from=/);
  await expect(button(dates, "This month")).toHaveAttribute("aria-pressed", "true");
  await expect(button(dates, "Select all of September 2026")).toHaveAttribute("aria-pressed", "false");
  await expect(transactionRows(table)).toHaveCount(4);
  await day(/^12 Sept? 2026/).click();
  await button(dates, "Next month").click();
  await button(dates, "Select all of October 2026").click();
  await expect(page).toHaveURL(/from=2026-10-01&through=2026-10-31/);
  await expect(button(dates, "Showing all of October 2026")).toHaveAttribute("aria-pressed", "true");
  await expect(button(dates, "This month")).toHaveAttribute("aria-pressed", "false");

  await button(dates, "October 2026").click();
  await button(dates, "Previous year").click();
  await button(dates, "July 2025").click();
  await expect(page).toHaveURL(/from=2025-07-01&through=2025-07-31/);
  await expect(page.getByText("No matching expenses")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await button(dates, "All time").click();
  await expect(dates).toContainText(/05 Sept? 2026 to 18 Oct 2026/);
  await expect(transactionRows(table)).toHaveCount(8);
  await expect(page.getByText("Rs. 9,138.00", { exact: true })).toBeVisible();
});

test("saves named filters and applies them in one click", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  await page.setViewportSize({ width: 320, height: 750 });
  await pageLink(page, "Expenses").click();
  const savedFilters = page.getByRole("region", { name: "Saved filters" });
  const form = savedFilters.getByRole("form", { name: "Save current filter" });
  const filters = page.getByRole("group", { name: "Expense filters" });
  const table = page.getByRole("region", { name: "Expenses table" });
  const search = filters.getByRole("searchbox");
  const save = button(savedFilters, "Save current filter");
  await expect(save).toBeDisabled();

  await button(filters, "Filters").click();
  await search.fill("market");
  await filters.getByRole("combobox", { name: "Sort by" }).selectOption("highest");
  await save.click();
  await expect(form).toContainText("Saves: Search “market” · Highest amount.");
  await form.getByLabel("Filter name").fill("Market runs");
  await button(form, "Save filter").click();
  const market = button(savedFilters, "Market runs");
  await expect(market).toHaveAttribute("aria-pressed", "true");
  expect((await storedWorkspace(page)).savedFilters).toMatchObject([
    { name: "Market runs", search: "market", params: "sort=highest", dates: null },
  ]);

  await button(filters, "Reset").click();
  await expect(market).toHaveAttribute("aria-pressed", "false");
  await button(calendar(page), "Next month").click();
  await market.click();
  await expect(search).toHaveValue("market");
  await expect(page).toHaveURL(/from=2026-10-01&through=2026-10-31&sort=highest$/);
  await button(calendar(page), "All time").click();
  await expect(transactionRows(table)).toHaveCount(1);
  await market.click();
  await expect(search).toHaveValue("");
  await expect(page).toHaveURL(/#expenses\?dates=all$/);
  await expect(transactionRows(table)).toHaveCount(4);

  // The same name replaces the filter, this time with its dates.
  await filters.getByRole("combobox", { name: "Merchant" }).selectOption({ label: "Fresh Market" });
  await save.click();
  await expect(form.getByLabel("Also save the dates")).toBeChecked();
  await form.getByLabel("Filter name").fill(" market RUNS ");
  await expect(form).toContainText("Fresh Market · All time. This replaces your saved filter “Market runs”.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await button(form, "Replace filter").click();
  const renamed = button(savedFilters, "market RUNS");
  await button(filters, "Reset").click();
  await page.reload();
  await renamed.click();
  await expect(page).toHaveURL(/#expenses\?dates=all&merchant=[^&]+$/);
  await expect(transactionRows(table)).toHaveCount(1);
  expect((await storedWorkspace(page)).savedFilters).toHaveLength(1);

  await pageLink(page, "Credits").click();
  await expect(renamed).toBeVisible();
  await button(savedFilters, "Delete filter market RUNS").click();
  await button(page.getByRole("dialog"), "Delete filter").click();
  await expect(renamed).toHaveCount(0);
  const after = await storedWorkspace(page);
  expect(after.savedFilters).toEqual([]);
  expect(after.transactionHistory).toHaveLength(6);
});

test("groups merchant descriptions, sums spending, and opens the linked expenses", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  const next = sampleWithText("Fresh Market", "FRESH MARKET").toString("latin1").replace("05/09/2026", "06/09/2026");
  await uploadPdf(page, "next.pdf", Buffer.from(next, "latin1"));
  await previewStatement(page);
  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toHaveText("Saved 1 transaction under Main bank. Ignored 5 duplicates.");
  await pageLink(page, "Merchants").click();

  const directory = page.getByRole("region", { name: "Merchant directory" });
  await expect(transactionRows(directory)).toHaveCount(6);
  const market = directory.getByRole("row", { name: /fresh market/i });
  await expect(market.getByRole("cell", { name: "2", exact: true })).toBeVisible();
  await expect(market.getByRole("cell", { name: "Rs. 2,500.00" })).toBeVisible();
  await market.getByRole("cell", { name: "2", exact: true }).click();
  const details = market.getByRole("region", { name: "Details for Fresh Market" });
  await expect(details).toBeVisible();
  await expect(transactionRows(directory)).toHaveCount(6);
  await details.getByRole("link", { name: "View expenses" }).click();
  await expect(page).toHaveURL(/#expenses\?merchant=merchant%3A/);
  const expenses = page.getByRole("region", { name: /expenses at fresh market/i });
  await expect(transactionRows(expenses)).toHaveCount(2);
  await page.reload();
  await expect(transactionRows(expenses)).toHaveCount(2);
  await page.getByRole("link", { name: "Show all expenses" }).click();
  await expect(transactionRows(page.getByRole("region", { name: "All expenses" }))).toHaveCount(5);
});

test("edits merchant defaults, aliases and custom fields separately from transaction data", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  await uploadPdf(page, "second.pdf", sampleWithText("05/09/2026", "06/09/2026"));
  await previewStatement(page);
  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toHaveText("Saved 1 transaction under Main bank. Ignored 5 duplicates.");
  await page.setViewportSize({ width: 320, height: 750 });
  await pageLink(page, "Merchants").click();
  const directory = page.getByRole("region", { name: "Merchant directory" });

  const market = directory.getByRole("row", { name: /Fresh Market/ });
  await button(market, "Show details for Fresh Market").click();
  await button(market, "Edit merchant").click();
  const modal = page.getByRole("dialog", { name: "Edit merchant" });
  const form = modal.getByRole("form", { name: "Edit merchant" });
  await form.getByLabel("Nickname", { exact: true }).fill("Groceries");
  await form.getByLabel("Default transaction title").fill("Weekly groceries");
  await form.getByLabel("Default transaction description").fill("Vegetables and fruit");
  const alias = form.getByLabel("Merchant aliases");
  await alias.fill("Mobile bill");
  await alias.press("Enter");
  await button(form, "Save merchant").click();
  await expect(form.getByRole("alert")).toContainText("already identifies Mobile bill");
  await button(form, "Remove alias Mobile bill").click();
  await alias.fill("Fresh Market India");
  await alias.press("Enter");
  await button(form, "Add field").click();
  await form.getByLabel("Field name 1").fill("Location");
  await form.getByLabel("Field value 1").fill("Kochi");
  await button(form, "Save merchant").click();
  await expect(modal).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.reload();
  await button(directory, "Show details for Groceries").click();
  const details = directory.getByRole("region", { name: "Details for Groceries" });
  await expect(details.locator("dd")).toHaveText([
    "Groceries", "Fresh Market", "Weekly groceries", "Vegetables and fruit", "Fresh Market India", "Kochi",
  ]);
  await details.getByRole("link", { name: "View expenses" }).click();
  const expenses = page.getByRole("region", { name: "Expenses at Groceries" });
  await expect(button(expenses, "Show details for Groceries")).toHaveCount(2);
  await expect(expenses.getByText("Weekly groceries", { exact: true })).toHaveCount(0);
  const expenseRow = transactionRows(expenses).first();
  await button(expenseRow, "Edit expense").click();
  const expenseForm = page.getByRole("form", { name: "Edit expense" });
  await expect(expenseForm.getByRole("heading", { level: 3 })).toHaveText(["Transaction details", "Statement facts"]);
  const before = await storedWorkspace(page);
  await expenseForm.getByLabel("Title", { exact: true }).fill("Special order");
  await expenseForm.getByLabel("Description", { exact: true }).fill("For a guest");
  const time = expenseForm.getByRole("group", { name: "Time", exact: true });
  await time.getByRole("textbox", { name: "Hour" }).fill("06");
  await time.getByRole("textbox", { name: "Minute" }).fill("35");
  await button(time, "PM").click();
  await button(expenseForm, "Save expense").click();
  await expect(expenseRow.getByRole("button", { name: /Show details for Groceries.*Special order/ })).toContainText("Special order");
  await expect(expenseRow.locator(".merchant-summary > .transaction-detail").first()).toHaveText("Groceries");
  const updated = await storedWorkspace(page);
  expect(updated.merchants).toEqual(before.merchants);
  expect(updated.transactionHistory.find(({ title }) => title === "Special order"))
    .toMatchObject({ description: "For a guest", time: "18:35:00", timeSource: "actual", enriched: true });
});

test("searches suggested merchants for fuzzy matches and preserves their original aliases", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  await pageLink(page, "Merchants").click();
  const marketRow = transactionRows(page.getByRole("region", { name: "Merchant directory" }))
    .filter({ hasText: "Fresh Market" });
  await button(marketRow, "Edit merchant").click();
  const profile = page.getByRole("dialog", { name: "Edit merchant" });
  await profile.getByLabel("Nickname", { exact: true }).fill("Weekly groceries");
  const aliases = profile.getByLabel("Merchant aliases");
  await aliases.fill("Neighbourhood produce");
  await aliases.press("Enter");
  await button(profile, "Save merchant").click();
  await expect(profile).toHaveCount(0);
  const before = await storedWorkspace(page);
  const market = before.merchants.find(({ name }) => name === "Fresh Market");
  await pageLink(page, "Statement imports").click();
  const next = sampleWithText("Fresh Market", "Fresh Marker").toString("latin1").replace("05/09/2026", "06/09/2026");
  await uploadPdf(page, "next.pdf", Buffer.from(next, "latin1"));
  await previewStatement(page);
  const save = button(review(page), "Save transactions");
  const fuzzy = button(review(page), "Review merchant match");
  await expect(save).toBeDisabled();
  await expect(fuzzy).toBeVisible();
  await page.setViewportSize({ width: 320, height: 750 });
  await fuzzy.click();
  const dialog = page.getByRole("dialog", { name: "Review merchant match" });
  await expect(dialog.getByText("Fresh Marker", { exact: true })).toBeVisible();
  const picker = dialog.getByRole("combobox", { name: "Merchant", exact: true });
  const confirm = button(dialog, "Confirm match");
  const suggested = "Weekly groceries (Fresh Market) — suggested";
  await expect(confirm).toBeDisabled();
  await picker.click();
  await expect(dialog.getByRole("option").first()).toHaveText(suggested);
  await dialog.getByRole("option", { name: "Create a new merchant", exact: true }).click();
  await expect(confirm).toBeEnabled();
  await button(dialog, "Clear merchant").click();
  await expect(confirm).toBeDisabled();
  await picker.fill("not a known shop");
  await expect(dialog.getByRole("status")).toHaveText("No matching merchants.");
  for (const query of ["weekly", "fresh market", "NEIGHBOURHOOD"]) {
    await picker.fill(query);
    await expect(dialog.getByRole("option")).toHaveText(suggested);
  }
  await picker.press("ArrowDown");
  await picker.press("Enter");
  await expect(picker).toHaveValue(suggested);
  await confirm.click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(save).toBeEnabled();
  expect((await storedWorkspace(page)).merchants).toEqual(before.merchants);
  await save.click();
  await expect(page.getByRole("status")).toContainText("Saved 1 transaction");
  const result = await storedWorkspace(page);
  expect(result.imports[0].transactions[1].description).toBe("Fresh Marker");
  expect(result.transactionHistory.at(-1)).toMatchObject({ merchantId: market.id, enriched: false, timeSource: "assumed" });
  expect(result.merchants).toEqual(before.merchants);
});

test("moves one expense to another, a new or no merchant without changing other data", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  await pageLink(page, "Expenses").click();
  const before = await storedWorkspace(page);
  const market = before.merchants.find(({ name }) => name === "Fresh Market");
  const original = before.transactionHistory.find(({ merchantId }) =>
    merchantId === before.merchants.find(({ name }) => name === "Mobile bill").id);
  const row = transactionRows(page).filter({ hasText: "799.00" });
  const editor = page.getByRole("dialog", { name: "Edit expense" });
  const picker = editor.getByRole("combobox", { name: "Merchant", exact: true });
  const current = async () => (await storedWorkspace(page)).transactionHistory.find(({ id }) => id === original.id);
  const save = async () => {
    await button(editor, "Save expense").click();
    await expect(editor).toHaveCount(0);
  };

  await button(row, "Edit expense").click();
  await expect(picker).toHaveValue("Mobile bill");
  await picker.fill("fresh");
  await editor.getByRole("option", { name: "Fresh Market" }).click();
  await expect(picker).toHaveValue("Fresh Market");
  await save();
  await expect(button(row, "Show details for Fresh Market")).toBeVisible();
  const moved = await storedWorkspace(page);
  expect(moved.merchants).toEqual(before.merchants);
  expect(moved.imports).toEqual(before.imports);
  expect(moved.transactionHistory.filter(({ id }) => id !== original.id))
    .toEqual(before.transactionHistory.filter(({ id }) => id !== original.id));
  expect((await current()).merchantId).toBe(market.id);

  await button(row, "Edit expense").click();
  await picker.fill("Phone shop");
  await button(editor, "Add merchant “Phone shop”").click();
  await expect(picker).toHaveValue("Phone shop");
  await save();
  await expect(button(row, "Show details for Phone shop")).toBeVisible();
  const added = (await storedWorkspace(page)).merchants.at(-1);
  expect(added.name).toBe("Phone shop");
  expect((await current()).merchantId).toBe(added.id);

  await button(row, "Edit expense").click();
  await button(editor, "Clear merchant").click();
  await save();
  await expect(button(row, "Show details for Mobile bill")).toBeVisible();
  expect((await current()).merchantId).toBeNull();
  await page.reload();
  await expect(button(row, "Show details for Mobile bill")).toBeVisible();
});

test("merges multiple merchants into the primary and adopts source names as aliases", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  await pageLink(page, "Expenses").click();
  const bill = page.getByRole("row", { name: /Mobile bill/ });
  await button(bill, "Edit expense").click();
  const expense = page.getByRole("form", { name: "Edit expense" });
  await expense.getByLabel("Title", { exact: true }).fill("Phone recharge");
  await button(expense, "Save expense").click();
  await expect(bill.getByText("Phone recharge")).toBeVisible();
  const before = await storedWorkspace(page);
  const primary = before.merchants.find(({ name }) => name === "Fresh Market");
  const sources = before.merchants.filter(({ name }) => ["Mobile bill", "Electricity bill"].includes(name));

  await pageLink(page, "Merchants").click();
  await page.getByRole("link", { name: "Merge Merchants" }).click();
  const next = button(page, "Next");
  await expect(next).toBeDisabled();
  await page.getByRole("radio", { name: /Fresh Market/ }).check();
  await next.click();
  await expect(page.getByRole("checkbox", { name: /Fresh Market/ })).toHaveCount(0);
  await expect(next).toBeDisabled();
  await page.getByRole("checkbox", { name: /Mobile bill/ }).check();
  await page.getByRole("checkbox", { name: /Electricity bill/ }).check();
  await next.click();
  const configuration = page.getByRole("region", { name: "Final merchant configuration" });
  const result = page.getByRole("region", { name: "Merge review" });
  await configuration.getByLabel("Nickname", { exact: true }).fill("Household errands");
  await configuration.getByLabel("Default transaction title").fill("Household purchase");
  await expect(result.getByText("Household errands", { exact: true })).toBeVisible();
  await expect(result.getByText("Household purchase", { exact: true })).toBeVisible();
  await expect(result.getByText("2", { exact: true })).toBeVisible();
  await expect(result.locator("div").filter({ hasText: "Combined aliases" }).locator("dd")).toHaveText(["Mobile bill", "Electricity bill"]);
  await button(page, "Merge merchants").click();
  await expect(page.getByRole("button", { name: "Show details for Household errands" })).toBeVisible();
  const after = await storedWorkspace(page);
  expect(after.merchants).toHaveLength(before.merchants.length - 2);
  expect(after.merchants.find(({ id }) => id === primary.id)).toMatchObject({
    aliases: expect.arrayContaining(["Mobile bill", "Electricity bill"]),
    nickname: "Household errands", defaultTitle: "Household purchase",
  });
  expect(after.transactionHistory).toEqual(before.transactionHistory.map((transaction) =>
    sources.some(({ id }) => id === transaction.merchantId) ? { ...transaction, merchantId: primary.id } : transaction,
  ));
  expect(after.imports).toEqual(before.imports);

  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "another.pdf", sampleWithText("09/09/2026", "10/09/2026"));
  await previewStatement(page);
  const row = transactionRows(review(page)).filter({ hasText: "Household purchase" });
  await expect(row).toHaveCount(1);
  await expect(row.locator(".transaction-title")).toHaveText("Household purchase");
  await expect(row.locator(".transaction-merchant-name")).toHaveText("Household errands");
  await expect(row.locator(".transaction-merchant-name")).toHaveCSS("font-weight", "600");
  await expect(row.getByText("Statement: Mobile bill", { exact: true })).toBeVisible();
  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toContainText("Saved 1 transaction");
  expect((await storedWorkspace(page)).transactionHistory.at(-1)).toMatchObject({
    merchantId: primary.id, title: "Household purchase",
  });
});

test("confirms bulk deletion across all parsers and keeps parsers and merchant details", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  await saveNewParser(page, "Household bank", otherIssuer);
  await pageLink(page, "Merchants").click();
  await button(page, "Show details for Fresh Market").click();
  await button(page.getByRole("row", { name: /Fresh Market/ }), "Edit merchant").click();
  const form = page.getByRole("form", { name: "Edit merchant" });
  await form.getByLabel("Nickname", { exact: true }).fill("Groceries");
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
  expect(await storedWorkspace(page)).toEqual({ ...before, imports: [], transactionHistory: [] });

  await pageLink(page, "Expenses").click();
  await expect(page.getByText("No saved expenses yet")).toBeVisible();
  await pageLink(page, "Merchants").click();
  await expect(button(page, "Show details for Groceries")).toBeVisible();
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
  await expect(details.locator("dl").first().locator("dt")).toHaveText(["Merchant", "Category", "Tags"]);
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
    await expect(page.getByRole("status")).toContainText("Saved 1 transaction");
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
  const { merchants } = await storedWorkspace(page);

  await importStatement("overlap.pdf", sampleWithText("Mobile bill", "Mobile Bill"), 2);
  await pageLink(page, "Expenses").click();
  await button(expense(1), "Edit expense").click();
  await expect(expenseEditor.getByRole("combobox", { name: "Category", exact: true })).toHaveValue("");
  await expect(expenseEditor.locator(".tag-pill")).toHaveText(["Main bank"]);
  await addLabels(expenseEditor, "Personal", "Review later");
  await button(expenseEditor, "Save expense").click();
  await expect(expenseEditor).toHaveCount(0);
  expect((await storedWorkspace(page)).merchants).toEqual(merchants);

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
    await expect(row.locator(".transaction-category")).toHaveText(category, { useInnerText: true });
    await expect(row.locator(".transaction-tags .tag-pill")).toHaveText(["Main bank", tag]);
    await button(row, "Show details for Fresh Market").click();
    const details = row.getByRole("region", { name: "Details for Fresh Market" });
    const values = details.locator("dl").first().locator("dd");
    await expect(values.nth(0)).toHaveText("Fresh Market");
    await expect(values.nth(1)).toHaveText(category);
    await expect(values.nth(2).locator(".tag-pill")).toHaveText(["Main bank", tag]);
  }
});

test("confirms row deletions, preserves the source, and restores a deleted expense on reimport", async ({ page }) => {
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

  await page.reload();
  await expect(page.getByRole("row", { name: /Mobile bill/ })).toBeVisible();
  await expect(expense).toHaveCount(0);
  await page.goto("/#transactions");
  await expect(transactionRows(saved(page))).toHaveCount(6);
  expect((await storedWorkspace(page)).imports).toEqual(before.imports);

  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "renamed.pdf", sample);
  await previewStatement(page, true);
  await expect(review(page).getByRole("cell", { name: "Restore transaction" })).toHaveCount(1);
  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toContainText("Restored 1 transaction. Ignored 5 duplicates.");
  await pageLink(page, "Expenses").click();
  await expect(expense).toBeVisible();
  const restored = await storedWorkspace(page);
  expect(restored.imports).toEqual(before.imports);
  expect(restored.transactionHistory.map(({ id }) => id)).toEqual(before.transactionHistory.map(({ id }) => id));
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
  expect(records.map(({ merchantAlias, category, tags }) => ({ merchantAlias, category, tags: tags.map(({ name }) => name) })))
    .toEqual([
      { merchantAlias: "Metro card top-up", category: "Household", tags: ["Main bank", "Reviewed"] },
      { merchantAlias: "Fresh Market", category: "Household", tags: ["Main bank", "Existing tag", "Reviewed"] },
    ]);
  expect(new Set(records.map(({ id }) => id)).size).toBe(2);

  const downloadEvent = page.waitForEvent("download");
  await button(expenses, "Export as PDF").click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe("expenses.pdf");
  const pdf = await readFile(await download.path());
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");

  const { categories, tags: tagLibrary, transactionHistory } = await storedWorkspace(page);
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
  expect((await storedWorkspace(page)).transactionHistory).toEqual(transactionHistory);
  await button(category, "Cancel").click();

  await button(expenses, "Change category").click();
  await expect(applyCategory).toBeDisabled();
  expect((await storedWorkspace(page)).transactionHistory).toEqual(transactionHistory);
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
  expect(withoutCategory.map(({ category, tags }) => [category, tags.length])).toEqual([["Household", 2], [null, 3]]);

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
  expect(withoutTags.map(({ category, tags }) => [category, tags.map(({ name }) => name)]))
    .toEqual([["Household", []], [null, []]]);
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
  await pageLink(page, "Parsers").click();
  await expect(page.getByRole("link", { name: "Import a statement", exact: true })).toHaveCount(0);
  const parser = library(page).getByRole("article", { name: "Main bank" });
  await expect(parser.getByText("parseStatement(pages)", { exact: true })).toHaveCount(0);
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

test("saves a supplied function without a PDF and defaults to INR after a reload", async ({ page }) => {
  const code = `function parseStatement(pages) {
    const lines = pages.flat();
    if (!lines.some((line) => line.some(({ text }) => text === "Ledger Sample Bank"))) return null;
    const row = lines.find((line) => line.some(({ text }) => text === "Fresh Market"));
    if (!row) return null;
    const [date, merchant, amount] = row.map(({ text }) => text);
    const [day, month, year] = date.split("/");
    return { transactions: [{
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
  expect(workspace.parsers).toEqual([{ id: expect.any(String), name: "My PDF parser", code, tagIds: [workspace.tags[0].id] }]);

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
  await previewStatement(page);
  await expect(transactionRows(review(page))).toHaveCount(1);
  await expect(review(page).getByRole("cell", { name: "Custom: Fresh Market" })).toBeVisible();
  await expect(review(page).getByRole("cell", { name: "−Rs. 1,250.00" })).toBeVisible();
  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toHaveText("Saved 1 transaction under My PDF parser.");
  expect((await storedWorkspace(page)).imports[0].currency).toBe("INR");
  await pageLink(page, "Expenses").click();
  const expenses = page.getByRole("region", { name: "All expenses" });
  await expenses.getByText("More filters", { exact: true }).click();
  await expenses.getByRole("combobox", { name: "Parser", exact: true }).selectOption({ label: "My PDF parser" });
  await expect(transactionRows(expenses)).toHaveCount(1);
  await button(expenses, "Show details for Custom: Fresh Market").click();
  await expect(expenses.getByRole("region", { name: "Details for Custom: Fresh Market" })
    .locator(".tag-pill").getByText("My PDF parser", { exact: true })).toBeVisible();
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

test("imports plain statement row lists and preserves parser warnings and original rows", async ({ page }) => {
  const originalRow = {
    date: "05-09-2026", time: "12:00 am", merchant: "Fresh Market", tags: "Old account label",
    amount: "1250.00", transaction_type: "debit",
  };
  const issue = "A printed row could not be read.";
  const code = `function parseStatement(pages) {
    const rows = [${JSON.stringify(originalRow)}];
    if (pages.flat(2).some(({ text }) => text === "${otherIssuer}")) {
      Object.defineProperty(rows, "issues", { value: [${JSON.stringify(issue)}] });
    }
    return rows;
  }`;
  await addParser(page, "Main bank", code);
  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "statement.pdf", sample);
  await previewStatement(page);
  await expect(review(page).getByRole("cell", { name: "−Rs. 1,250.00" })).toBeVisible();
  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toHaveText("Saved 1 transaction under Main bank.");
  const workspace = await storedWorkspace(page);
  expect(workspace.imports[0]).toMatchObject({
    currency: "INR",
    originalParsedData: { transactions: [originalRow] },
    transactions: [{ date: "2026-09-05", description: "Fresh Market", amount: "1250.00", direction: "debit" }],
    rowTags: [{ accountTag: "Main bank" }],
  });
  expect(workspace.transactionHistory[0]).toMatchObject({ timeSource: "assumed", enriched: false });

  await uploadPdf(page, "incomplete.pdf", sampleWithText(primaryIssuer, otherIssuer));
  await previewStatement(page);
  await expect(review(page).getByRole("alert")).toContainText(issue);
  await expect(button(review(page), "Save transactions")).toBeDisabled();
});

test("directs payment activity reports to the helper uploader before staging", async ({ page }) => {
  const report = new jsPDF();
  report.text(["Transaction History", "Payment ID/Reference Number  PAY/COLLECT  DR/CR"], 10, 10);
  await addParser(page, "Payment history", `function parseStatement() {
    return [{ date: "05-09-2026", merchant: "Fresh Market", time: "11:15 am", amount: "1250.00", transaction_type: "debit" }];
  }`);
  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "payment-history.pdf", Buffer.from(report.output("arraybuffer")));
  await button(page, "Preview transactions").click();
  await expect(page.getByRole("alert")).toContainText("Convert it to helper JSON and use the helper uploader.");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const workspace = await storedWorkspace(page);
  expect(workspace).toMatchObject({ imports: [], transactionHistory: [] });
  expect(workspace.pendingImport).toBeUndefined();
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

test("edits parser tags without rewriting committed or staged parser output", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  const before = await storedWorkspace(page);
  await uploadPdf(page, "next.pdf", sampleWithText("Fresh Market", "Corner Store"));
  await previewStatement(page);
  const staged = await storedWorkspace(page);

  await pageLink(page, "Parsers").click();
  await button(library(page).getByRole("article", { name: "Main bank" }), "Edit parser").click();
  const form = page.getByRole("region", { name: "Edit parser" });
  await expect(form.getByLabel("Parser name")).toHaveValue("Main bank");
  await expect(form.getByLabel("Parser function", { exact: true })).toHaveValue(parserCode);
  await form.getByLabel("Parser name").fill("Current account");
  const tagInput = form.getByRole("combobox", { name: "Tags", exact: true });
  for (const tag of ["Household", "Monthly"]) {
    await tagInput.fill(tag);
    await button(form, `Add tag “${tag}”`).click();
  }
  const codeInput = form.getByLabel("Parser function", { exact: true });
  await codeInput.fill("function wrongName() {}");
  await button(form, "Save parser").click();
  await expect(form.getByRole("alert")).toContainText("Define a JavaScript function named parseStatement");
  expect(await storedWorkspace(page)).toEqual(staged);

  const updatedCode = parserCode.replace("return { date, description, amount", 'return { date, description: "Edited: " + description, amount');
  await codeInput.fill(updatedCode);
  await button(form, "Save parser").click();
  const parser = library(page).getByRole("article", { name: "Current account" });
  await expect(parser.locator(".tag-pill")).toHaveText(["Main bank", "Household", "Monthly"]);
  const after = await storedWorkspace(page);
  expect(after.parsers).toEqual([{
    id: before.parsers[0].id, name: "Current account", code: updatedCode, tagIds: after.tags.map(({ id }) => id),
  }]);
  expect(after.imports).toEqual(before.imports);
  expect(after.pendingImport).toEqual(staged.pendingImport);

  await pageLink(page, "Statement imports").click();
  await expect(review(page).getByRole("cell", { name: "Corner Store", exact: true })).toBeVisible();
  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toHaveText("Saved 1 transaction under Main bank. Ignored 5 duplicates.");
  await page.goto("/#transactions");
  await expect(saved(page).getByRole("cell", { name: "Current account" })).toHaveCount(12);
  expect((await storedWorkspace(page)).imports[0].originalParsedData)
    .toEqual(staged.pendingImport.statements[0].originalParsedData);
  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "new.pdf", sampleWithText("Mobile bill", "Mobile Bill"));
  await button(page, "Preview transactions").click();
  const chips = page.getByRole("group", { name: "Selected row tags" });
  await expect(chips.locator(".label-control .tag-pill")).toHaveText(["Main bank", "Household", "Monthly"]);
  await button(chips, "Remove tag Main bank").click();
  await acceptStatementTags(page);
  await expect(review(page).getByRole("cell", { name: "Edited: Mobile Bill" })).toBeVisible();
  const editedRow = transactionRows(review(page)).filter({ hasText: "Edited: Mobile Bill" });
  await expect(editedRow.locator(".tag-pill")).toHaveText(["Household", "Monthly"]);
  await button(editedRow, "Edit").click();
  const transactionEditor = page.getByRole("dialog", { name: "Edit preview transaction" });
  await expect(button(transactionEditor, "Remove tag Household")).toBeVisible();
  await button(transactionEditor, "Remove tag Monthly").click();
  await button(transactionEditor, "Save preview edit").click();
  await expect(editedRow.locator(".tag-pill")).toHaveText(["Household"]);
  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toHaveText("Saved 6 transactions under Current account.");
});

test("makes legacy parser tags editable and protects tags only while a parser uses them", async ({ page }) => {
  await saveNewParser(page, "Main bank");
  const { parserTagVersion, ...legacy } = await storedWorkspace(page);
  const { id, name, code, tagIds: [tagId] } = legacy.parsers[0];
  await page.evaluate(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)), {
    key: STORAGE_KEY,
    data: {
      ...legacy,
      parsers: [{ id, name, code }],
      tags: [{ id: tagId, parserId: id, parserName: name, name: "Main bank (parser)", color: "#6043cd" }],
      imports: legacy.imports.map(({ defaultTagIds, ...statement }) => statement),
      transactionHistory: legacy.transactionHistory.map((transaction) => ({ ...transaction, tagIds: [] })),
    },
  });
  await page.reload();
  await pageLink(page, "Categories & Tags").click();
  const tags = page.getByRole("region", { name: "Tags", exact: true });
  const parserTag = tags.getByRole("listitem").filter({ hasText: "Used by a parser" });
  await expect(parserTag.locator(".tag-pill")).toHaveText("Main bank");
  await expect(button(parserTag, "Delete tag Main bank")).toHaveCount(0);
  await button(parserTag, "Edit tag Main bank").click();
  const edit = page.getByRole("dialog", { name: "Edit tag", exact: true });
  await edit.getByLabel("Tag name").fill("Bank transactions");
  await edit.getByLabel("Tag colour").fill("#14866d");
  await button(edit, "Save tag").click();
  await expect(parserTag.locator(".tag-pill")).toHaveCSS("--tag-color", "#14866d");

  await pageLink(page, "Parsers").click();
  const parser = library(page).getByRole("article", { name: "Main bank" });
  await expect(parser.locator(".tag-pill")).toHaveCSS("--tag-color", "#14866d");
  await expect(parser.locator(".tag-pill")).toHaveText("Bank transactions");
  await button(parser, "Edit parser").click();
  const editor = page.getByRole("region", { name: "Edit parser" });
  await button(editor, "Remove tag Bank transactions").click();
  await button(editor, "Save parser").click();
  await expect(editor.getByRole("alert")).toContainText("Keep at least one tag");
  await editor.getByRole("combobox", { name: "Tags" }).fill("New account");
  await button(editor, "Add tag “New account”").click();
  await button(editor, "Save parser").click();
  await expect(parser.locator(".tag-pill")).toHaveText("New account");

  await pageLink(page, "Expenses").click();
  await page.getByRole("combobox", { name: "Tags", exact: true }).click();
  // The parser's own tag is listed before the others, whatever its name.
  await expect(page.getByRole("listbox", { name: "Matching tags" }).getByRole("option")).toHaveText(["New account", "Bank transactions"]);
  await expect(page.locator(".label-options li[data-group-start]")).toHaveText("Bank transactions");
  await page.getByRole("option", { name: "Bank transactions", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`tag=${tagId}`));
  await expect(transactionRows(page.getByRole("region", { name: "All expenses" }))).toHaveCount(4);
  await pageLink(page, "Categories & Tags").click();
  await button(tags, "Delete tag Bank transactions").click();
  await button(page.getByRole("dialog", { name: "Delete tag “Bank transactions”?" }), "Delete tag").click();
  await expect(tags.getByText("Bank transactions", { exact: true })).toHaveCount(0);
  await expect(button(tags, "Delete tag New account")).toHaveCount(0);
});

test("prefills parser tags and reuses saved tags for statements from different accounts", async ({ page }) => {
  await pageLink(page, "Categories & Tags").click();
  const savedTags = page.getByRole("region", { name: "Tags", exact: true });
  const addTag = page.getByRole("dialog", { name: "Add tag", exact: true });
  for (const name of ["Household", "GoldX UPI", "GoldX"]) {
    await button(savedTags, "Add tag").click();
    await addTag.getByLabel("Tag name").fill(name);
    await button(addTag, "Save tag").click();
    await expect(addTag).toHaveCount(0);
  }

  const form = await addParserForm(page);
  await form.getByLabel("Parser name").fill("GoldX parser");
  await form.getByLabel("Parser function", { exact: true }).fill(parserCode);
  for (const tag of ["GoldX UPI", "GoldX"]) {
    await form.getByRole("combobox", { name: "Tags" }).fill(tag);
    await form.getByRole("option", { name: tag, exact: true }).click();
  }
  await button(form, "Save parser").click();
  await expect(library(page).getByText("Saved parser “GoldX parser”.")).toBeVisible();

  await pageLink(page, "Statement imports").click();
  await uploadPdf(page, "goldx.pdf", sample);
  const tagging = page.getByRole("dialog", { name: "Tag statement transactions" });
  const chips = tagging.getByRole("group", { name: "Selected row tags" });
  const tags = tagging.getByRole("combobox", { name: "Tags for selected rows" });
  await button(page, "Preview transactions").click();
  await expect(chips.locator(".label-control .tag-pill")).toHaveText(["GoldX UPI", "GoldX"]);
  await expect(tags).toHaveAccessibleDescription("The first tag is used for account matching.");
  const market = tagging.getByRole("checkbox", { name: /Fresh Market/ });
  await market.uncheck();
  await expect(tags).toHaveAccessibleDescription(/Select all rows to apply the same tags to every transaction in this statement\./);
  await market.check();
  await expect(tags).toHaveAccessibleDescription("The first tag is used for account matching.");
  await expect(button(tagging, "Add to review")).toBeEnabled();
  await button(chips, "Remove tag GoldX UPI").click();
  await acceptStatementTags(page);
  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toHaveText("Saved 6 transactions under GoldX parser.");
  await uploadPdf(page, "goldx-upi.pdf", sampleWithText("Fresh Market", "Corner Store"));
  await button(page, "Preview transactions").click();
  await button(chips, "Remove tag GoldX").click();
  await button(chips, "Remove tag GoldX UPI").click();
  await expect(button(tagging, "Add to review")).toBeDisabled();
  await expect(tagging.getByText("At least one tag is required.")).toBeVisible();
  await tags.click();
  await expect(tagging.getByRole("option")).toHaveText(["GoldX", "GoldX UPI", "Household"]);
  await tags.fill("upi");
  await expect(tagging.getByRole("option", { name: "GoldX UPI", exact: true })).toBeVisible();
  await tags.press("Enter");
  await tags.fill("house");
  await tagging.getByRole("option", { name: "Household", exact: true }).click();
  await expect(chips.locator(".label-control .tag-pill")).toHaveText(["GoldX UPI", "Household"]);
  await acceptStatementTags(page);
  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toHaveText("Saved 6 transactions under GoldX parser.");
  const workspace = await storedWorkspace(page);
  expect(workspace.tags.map(({ name }) => name)).toEqual(["Household", "GoldX UPI", "GoldX"]);
  expect(workspace.transactionHistory).toHaveLength(12);
  for (const [statement, names] of [[workspace.imports[0], ["GoldX UPI", "Household"]], [workspace.imports[1], ["GoldX"]]]) {
    const [name] = names;
    expect(statement.rowTags.map(({ accountTag }) => accountTag)).toEqual(Array(6).fill(name));
    expect(statement.defaultTagIds).toEqual(names.map((name) => workspace.tags.find((tag) => tag.name === name).id));
    const history = workspace.transactionHistory.filter(({ id }) => id.startsWith(`${statement.id}:`));
    expect(history.map(({ tagIds }) => tagIds)).toEqual(Array(6).fill(statement.defaultTagIds));
  }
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
  await acceptStatementTags(page);
  await expect(review(page).getByRole("cell", { name: "Fresh Market", exact: true })).toBeVisible();
  await button(choices, "Household bank").click();
  await acceptStatementTags(page);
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
  await previewStatement(page, true);
  await expect(choices).toHaveCount(0);
  await expect(review(page).getByRole("cell", { name: "Confirmed duplicate" })).toHaveCount(6);
  await button(review(page), "Save transactions").click();
  await expect(page.getByRole("status")).toContainText("Ignored 6 duplicates.");
  expect((await storedWorkspace(page)).imports).toEqual(imports);

  await uploadPdf(page, "other.pdf", sampleWithText(primaryIssuer, otherIssuer));
  await previewStatement(page);
  await expect(choices).toHaveCount(0);
  await expect(review(page).getByRole("cell", { name: "Other bank" })).toHaveCount(6);
});

test("moves the full workspace to another browser profile with a backup", async ({ page, browser }) => {
  await saveNewParser(page, "Main bank");
  const helpers = page.getByRole("region", { name: "Import helper data" });
  await helpers.locator('input[type="file"]').setInputFiles({
    name: "helper.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify([{
      date: "2026-09-05", time: "09:13:00", spentFrom: "Main bank",
      paidTo: "Fresh Market", amount: "1250.00", transaction_type: "debit",
    }])),
  });
  await button(page.getByRole("dialog", { name: "Review helper transactions" }), "Add helpers").click();
  await uploadPdf(page, "statement.pdf", sample);
  await previewStatement(page, true);
  await button(review(page), "Enrich Data").click();
  const market = transactionRows(review(page)).filter({ hasText: "Fresh Market" });
  await button(market, "Edit").click();
  const editor = page.getByRole("dialog", { name: "Edit preview transaction" });
  await editor.getByLabel("Title", { exact: true }).fill("Weekly shop");
  await editor.getByRole("combobox", { name: "Category" }).fill("Groceries");
  await button(editor, "Add category “Groceries”").click();
  await button(editor, "Save preview edit").click();
  await expect(editor).toHaveCount(0);
  const metro = transactionRows(review(page)).filter({ hasText: "Metro card top-up" });
  await button(metro, "Exclude row").click();
  await expect(metro).toContainText("Excluded from import");
  const original = await storedWorkspace(page);

  await pageLink(page, "Backups").click();
  await expect(page).toHaveURL(/#export-workspace$/);
  const downloadPromise = page.waitForEvent("download");
  await button(page, "Download backup").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^ledger-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const buffer = await readFile(await download.path());
  expect(JSON.parse(buffer).workspace).toEqual(original);

  const destination = await browser.newContext();
  try {
    const target = await destination.newPage();
    await target.clock.setFixedTime(sampleToday);
    await target.goto(page.url());
    await addParser(target, "Old workspace parser");
    const previous = await storedWorkspace(target);
    await target.setViewportSize({ width: 320, height: 750 });
    const backupsLink = target.getByRole("link", { name: "Backups", exact: true });
    await backupsLink.click();
    await target.getByRole("link", { name: "Restore a backup" }).click();
    await expect(target).toHaveURL(/#import-workspace$/);
    await expect(backupsLink).toHaveAttribute("aria-current", "page");
    await target.getByLabel("Ledger backup file").setInputFiles({
      name: download.suggestedFilename(), mimeType: "application/json", buffer,
    });
    await expect(target.getByRole("status")).toContainText("1 pending statement");
    expect(await target.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    const confirmation = target.getByRole("dialog", { name: "Replace this workspace?" });
    await button(target, "Restore workspace").click();
    await button(confirmation, "Cancel").click();
    expect(await storedWorkspace(target)).toEqual(previous);
    await button(target, "Restore workspace").click();
    await button(confirmation, "Replace workspace").click();
    await expect(target.getByRole("status")).toContainText("Workspace restored.");
    expect(await storedWorkspace(target)).toEqual(original);

    await target.reload();
    await pageLink(target, "Statement imports").click();
    await expect(review(target).getByText("Weekly shop", { exact: true })).toBeVisible();
    await expect(review(target).getByText("Groceries", { exact: true })).toBeVisible();
    await expect(review(target).getByText("Excluded from import", { exact: true })).toBeVisible();
    await pageLink(target, "Expenses").click();
    await expect(transactionRows(target.getByRole("region", { name: "All expenses" }))).toHaveCount(4);
  } finally {
    await destination.close();
  }
});

test("rejects invalid backups and protects changes made after previewing a backup", async ({ page }) => {
  await addParser(page, "Current workspace");
  const current = await storedWorkspace(page);
  await pageLink(page, "Backups").click();
  const downloadPromise = page.waitForEvent("download");
  await button(page, "Download backup").click();
  const backup = JSON.parse(await readFile(await (await downloadPromise).path(), "utf8"));
  await page.getByRole("link", { name: "Restore a backup" }).click();
  const input = page.getByLabel("Ledger backup file");
  async function upload(buffer) {
    await input.setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(buffer) });
  }

  for (const [content, error] of [
    ["{", "This file could not be read as JSON."],
    [JSON.stringify(previewTransactions), "This is not a Ledger workspace backup."],
    [JSON.stringify({ ...backup, version: 999 }), "This backup version is not supported"],
    [JSON.stringify({ ...backup, workspace: { ...current, imports: [{ id: "broken" }] } }), "invalid saved statements"],
  ]) {
    await upload(content);
    await expect(page.getByRole("alert")).toContainText(error);
    await expect(button(page, "Restore workspace")).toHaveCount(0);
    expect(await storedWorkspace(page)).toEqual(current);
  }

  await upload(JSON.stringify(backup));
  await expect(page.getByRole("status")).toContainText("Backup ready to restore");
  const otherTab = await page.context().newPage();
  await otherTab.goto(page.url());
  await addParser(otherTab, "Added in another tab");
  const updated = await storedWorkspace(otherTab);
  await otherTab.close();

  await button(page, "Restore workspace").click();
  const confirmation = page.getByRole("dialog", { name: "Replace this workspace?" });
  await button(confirmation, "Replace workspace").click();
  await expect(confirmation.getByRole("alert")).toContainText("This workspace changed");
  expect(await storedWorkspace(page)).toEqual(updated);
});
