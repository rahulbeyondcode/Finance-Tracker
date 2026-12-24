import assert from "node:assert/strict";
import test from "node:test";
import { reviewImport } from "../../src/enrichment.js";
import { normalizeHelperRecords, retainHelperRecords, SAMPLE_HELPER_ROWS } from "../../src/helperData.js";
import { reviewStatementImports } from "../../src/statementHistory.js";

const payment = { date: "2026-12-08", description: "ZOMATO CYBS", amount: "149.24", direction: "debit" };
const exportRow = {
  date: "8 December 2026", time: "9:13 AM", spentFrom: "GoldX UPI",
  paidTo: "ZOMATO CYBS", amount: "149.24", transaction_type: "debit",
};

function statement(id, rows = [payment], accountTag = "GoldX UPI") {
  return {
    id, parserId: "bank", sourceFile: `${id}.pdf`, sourceParserName: "Sample parser",
    currency: "INR", transactions: rows, originalParsedData: { transactions: rows },
    rowTags: rows.map(() => ({ accountTag, tagIds: [] })), issues: [],
  };
}

function helpers(records) {
  return retainHelperRecords([], normalizeHelperRecords(records, "helper.json"));
}

function workspace(statements, records, extra = {}) {
  return {
    imports: [], merchants: [], transactionHistory: [], helpers: records,
    pendingImport: { statements, enrichment: { helperCount: records.length } },
    ...extra,
  };
}

test("validates the downloadable format and retains raw values without a source type", () => {
  const raw = { ...exportRow, amount: "1,23,456.78", transaction_type: "credit" };
  const [record] = helpers([raw]);
  assert.equal(record.amount, "12345678");
  assert.equal(record.currency, "INR");
  assert.equal(record.date, "2026-12-08");
  assert.equal(record.time, "09:13:00");
  assert.equal(record.direction, "credit");
  assert.deepEqual(record.originalParsedData, raw);
  assert.equal(helpers([{ ...raw, amount: "USD 149.24" }])[0].currency, "USD");
  assert.throws(() => helpers([{ ...raw, amount: "USD 149.24", currency: "INR" }]), /amount or currency/);
  assert.equal(helpers(SAMPLE_HELPER_ROWS).length, 1);
  assert.throws(() => helpers([exportRow, { ...exportRow, date: "31 November 2026", time: null }]), /Row 2:.*date.*time/);
  assert.throws(() => helpers([{ ...exportRow, amount: "12,34.56", transaction_type: undefined }]), /amount.*transaction_type/);
  assert.throws(() => helpers({ transactions: [exportRow] }), /non-empty array/);
  assert.deepEqual(retainHelperRecords([record], [record]), []);
});

test("accepts plain number amounts and dates with the month in the middle", () => {
  for (const [amount, expected] of [[149.24, "14924"], [149.5, "14950"], [149, "14900"], ["149.24", "14924"], ["INR 149.24", "14924"], ["1,25,000.50", "12500050"]]) {
    assert.equal(helpers([{ ...exportRow, amount }])[0].amount, expected);
  }
  for (const amount of [-149.24, 149.245, NaN, null, "", "-149.24", "+149.24", "₹149.24", "Rs. 149.24", "149.24 only"]) {
    assert.throws(() => helpers([{ ...exportRow, amount }]), /amount or currency/);
  }
  for (const date of ["2026-12-08", "2026/12/8", "08-12-2026", "8/12/2026", "08.12.2026", "8 Dec 2026", "08-Dec-2026", "2026 December 8", "8 December, 2026"]) {
    assert.equal(helpers([{ ...exportRow, date }])[0].date, "2026-12-08");
  }
  assert.equal(helpers([{ ...exportRow, date: "8 Sept 2026" }])[0].date, "2026-09-08");
  for (const date of ["December 8 2026", "12/31/2026", "08/12/26", "31 Nov 2026", "8 Foo 2026", "2026-12-08T09:13:00"]) {
    assert.throws(() => helpers([{ ...exportRow, date }]), /invalid date/);
  }
});

test("uses a unique date and amount match without requiring the merchant spelling to agree", () => {
  const records = helpers([{ ...exportRow, paidTo: "Food delivery order" }]);
  const fee = { ...payment, amount: "12.00", description: "Annual fee" };
  const result = reviewImport(workspace([
    statement("upi", [payment, fee]), statement("direct", [payment], "GoldX Direct"),
  ], records));
  assert.deepEqual(result.transactionHistory.map(({ time, enriched }) => [time, enriched]), [
    ["09:13:00", true], ["00:00", false], ["00:00", false],
  ]);
  assert.deepEqual(result.transactionHistory[0].helperIds, records.map(({ id }) => id));
});

test("uses merchant similarity to distinguish different purchases with the same date and amount", () => {
  const records = helpers([{ ...exportRow, paidTo: "Zomato" }, { ...exportRow, paidTo: "Fresh Marker", time: "10:00 AM" }]);
  const result = reviewImport(workspace([
    statement("one", [payment, { ...payment, description: "Fresh Market" }]),
  ], records));
  assert.deepEqual(result.transactionHistory.map(({ time }) => time), ["09:13:00", "10:00:00"]);
});

test("flags an account mismatch for review and accepts an explicit choice", () => {
  const records = helpers([{ ...exportRow, spentFrom: "Different account" }]);
  const data = workspace([
    statement("one"),
    statement("two", [{ ...payment, description: "Another merchant" }], "Different account"),
  ], records);
  const pending = reviewImport(data);
  assert.equal(pending.rows[0].enrichmentStatus, "conflict");
  assert.ok(pending.transactionHistory.every(({ enriched }) => !enriched));
  data.pendingImport.enrichment.decisions = { "one:0": records[0].id };
  const resolved = reviewImport(data);
  assert.equal(resolved.transactionHistory[0].time, "09:13:00");
  assert.equal(resolved.transactionHistory[1].enriched, false);
});

test("retained helper data stages updates to an earlier unenriched transaction only inside uploaded periods", () => {
  const original = statement("original", [payment, { ...payment, date: "2026-11-08" }]);
  const unrelated = statement("direct", [payment], "GoldX Direct");
  const first = reviewStatementImports(workspace([original, unrelated], []));
  const current = { ...statement("current"), period: { from: "2026-12-01", to: "2026-12-31" } };
  const currentHelper = { ...exportRow, time: "9:20 AM" };
  const records = helpers([currentHelper, { ...currentHelper, date: "8 November 2026" }, { ...currentHelper, spentFrom: "GoldX Direct" }]);
  const result = reviewImport(workspace([current], records, {
    imports: [original, unrelated], merchants: first.merchants, transactionHistory: first.transactionHistory,
  }));
  assert.equal(result.rows[0].outcome, "duplicate");
  assert.equal(result.rows[0].enrichmentStatus, "enriched");
  assert.deepEqual(result.transactionHistory.map(({ enriched }) => enriched), [true, false, false]);
  assert.equal(result.transactionHistory[0].time, "09:20:00");
  assert.equal(first.transactionHistory[0].time, "00:00");
});

test("one helper cannot enrich two identical posted occurrences; a decision reserves the chosen helper", () => {
  const records = helpers([exportRow]);
  const data = workspace([statement("one", [payment, payment])], records);
  const first = reviewImport(data);
  assert.deepEqual(first.rows.map(({ enrichmentStatus }) => enrichmentStatus), ["conflict", "conflict"]);
  data.pendingImport.enrichment.decisions = { "one:0": records[0].id };
  const resolved = reviewImport(data);
  assert.deepEqual(resolved.rows.map(({ enrichmentStatus }) => enrichmentStatus), ["enriched", "unmatched"]);
  assert.deepEqual(resolved.transactionHistory[0].helperIds, [records[0].id]);
  assert.equal(resolved.transactionHistory[1].helperIds, undefined);
});

test("excluding a preview update keeps the saved transaction and clears its match conflict", () => {
  const original = statement("original");
  const saved = reviewStatementImports(workspace([original], []));
  const records = helpers([exportRow, { ...exportRow, time: "9:20 AM" }]);
  const data = workspace([statement("current", [{ ...payment, amount: "20.00" }])], records, {
    imports: [original], merchants: saved.merchants, transactionHistory: saved.transactionHistory,
  });
  const [update] = reviewImport(data).enrichmentRows;
  assert.equal(update.enrichmentStatus, "conflict");
  data.pendingImport.excludedRowKeys = ["enrichment:original:0"];
  const result = reviewImport(data);
  assert.equal(result.enrichmentRows[0].excluded, true);
  assert.equal(result.enrichmentRows[0].enrichmentStatus, undefined);
  assert.deepEqual(result.transactionHistory[0], saved.transactionHistory[0]);
});

test("leaves competing times for review and protects already enriched transactions", () => {
  const records = helpers([exportRow, { ...exportRow, time: "9:20 AM" }]);
  const data = workspace([statement("one")], records);
  assert.equal(reviewImport(data).rows[0].enrichmentStatus, "conflict");
  const first = reviewStatementImports(data);
  const protectedTransaction = { ...first.transactionHistory[0], enriched: true, time: "08:50:00", timeSource: "actual" };
  const existing = workspace([statement("later")], records, {
    imports: [statement("one")], merchants: first.merchants, transactionHistory: [protectedTransaction],
  });
  assert.deepEqual(reviewImport(existing).transactionHistory[0], {
    ...protectedTransaction, deleted: false, sourceIds: ["one:0", "later:0"],
  });
});

test("a manual preview edit protects its time without clearing a helper conflict", () => {
  const records = helpers([exportRow, { ...exportRow, time: "9:45 AM" }]);
  const data = workspace([statement("one")], records);
  const reviewed = reviewImport(data);
  assert.equal(reviewed.rows[0].enrichmentStatus, "conflict");
  data.pendingImport.edits = [{
    key: "one:0", details: { enriched: true, timeSource: "actual", time: "10:25:00" },
    helperIds: [], keepHelperReview: true,
  }];
  assert.equal(reviewImport(data).rows[0].enrichmentStatus, "conflict");
  data.pendingImport.enrichment.decisions = { "one:0": records[0].id };
  const final = reviewImport(data);
  assert.deepEqual(final.transactionHistory[0].helperIds, [records[0].id]);
  assert.equal(final.transactionHistory[0].time, "10:25:00");
});
