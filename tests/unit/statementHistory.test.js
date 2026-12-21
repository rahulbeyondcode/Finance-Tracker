import assert from "node:assert/strict";
import test from "node:test";
import { getHistoryRows, reviewStatementImports } from "../../src/statementHistory.js";

const parsers = [{ id: "bank", name: "Test Bank" }];
const payment = { date: "2026-07-12", description: "Fresh Market", amount: "125.00", direction: "debit", balance: null };

function statement(id, transactions, fields = {}) {
  return {
    id, parserId: "bank", sourceParserName: "Test Bank", sourceFile: `${id}.pdf`,
    issuer: "Test Bank", accountId: "primary", currency: "INR", transactions,
    originalParsedData: { transactions }, ...fields,
  };
}

function review(imports, transactionHistory, statements, decisions, merchants = [], merchantDecisions) {
  return reviewStatementImports({ imports, parsers, merchants, transactionHistory, pendingImport: { statements, decisions, merchantDecisions } });
}

function outcomes(result) {
  return result.rows.map(({ outcome }) => outcome);
}

test("reconciles overlapping three-month, current-month and six-month statements", () => {
  const payments = Array.from({ length: 6 }, (_, index) => ({ ...payment, date: `2026-0${index + 4}-12` }));
  const quarter = statement("quarter", payments.slice(3));
  const current = statement("current", [payments[5]]);
  const halfYear = statement("half-year", payments);
  const first = review([], [], [quarter, current]);
  assert.deepEqual(outcomes(first), ["new", "new", "new", "duplicate"]);

  const second = review([current, quarter], first.transactionHistory, [halfYear]);
  assert.deepEqual(outcomes(second), ["new", "new", "new", "duplicate", "duplicate", "duplicate"]);
  assert.deepEqual(second.transactionHistory.slice(0, 3).map(({ id }) => id), first.transactionHistory.map(({ id }) => id));

  const replay = review([halfYear, current, quarter], second.transactionHistory, [halfYear]);
  assert.deepEqual(outcomes(replay), Array(6).fill("duplicate"));
  assert.deepEqual(replay.transactionHistory, second.transactionHistory);
});

test("does not deduplicate across funding sources, account IDs, direction, dates or currency", () => {
  const original = statement("original", [payment], { rowTags: [{ accountTag: "GoldX UPI" }] });
  const others = [
    statement("different-funding", [payment], { rowTags: [{ accountTag: "GoldX" }] }),
    statement("different-account", [payment], { accountId: "secondary", rowTags: original.rowTags }),
    statement("refund", [{ ...payment, direction: "credit" }], { rowTags: original.rowTags }),
    statement("next-day", [{ ...payment, date: "2026-07-13" }], { rowTags: original.rowTags }),
    statement("currency", [payment], { currency: "USD", rowTags: original.rowTags }),
  ];
  assert.deepEqual(outcomes(review([], [], [original, ...others])), Array(6).fill("new"));
});

test("normalizes amount, merchant and time and never uses assumed midnight as identity evidence", () => {
  const original = statement("original", [payment, { ...payment, time: "12:00 AM" }]);
  const overlap = statement("overlap", [{ ...payment, time: "00:00:00", description: "  FRESH  MARKET  ", amount: "00125.00" }]);
  const first = review([], [], [original]);
  const second = review([original], first.transactionHistory, [overlap]);
  assert.deepEqual(outcomes(second), ["duplicate"]);
  assert.deepEqual(second.transactionHistory.map(({ timeSource, sourceIds }) => [timeSource, sourceIds.length]), [
    ["assumed", 1],
    ["actual", 2],
  ]);
});

test("flags changed facts with the same reference and keeps both source rows after explicit resolution", () => {
  const original = statement("original", [{ ...payment, reference: "reference-1" }]);
  const conflicting = statement("incoming", [{ ...payment, amount: "152.00", reference: "reference-1" }]);
  const first = review([], [], [original]);
  const unresolved = review([original], first.transactionHistory, [conflicting]);
  assert.deepEqual(outcomes(unresolved), ["conflict"]);
  assert.equal(unresolved.rows[0].candidates[0].evidence, "conflict");

  const resolved = review([original], first.transactionHistory, [conflicting], { "incoming:0": "original:0" });
  assert.deepEqual(outcomes(resolved), ["duplicate"]);
  assert.deepEqual(resolved.transactionHistory[0].sourceIds, ["original:0", "incoming:0"]);
  const rows = getHistoryRows({ imports: [conflicting, original], parsers, transactionHistory: resolved.transactionHistory });
  assert.equal(rows[0].amount, "125.00");
  assert.equal(rows[0].originalParsedData.data.amount, "125.00");
});

test("keeping an ambiguous row separate does not consume an earlier occurrence", () => {
  const original = statement("original", [payment, payment]);
  const incoming = statement("incoming", [payment]);
  const first = review([], [], [original]);
  const unresolved = review([original], first.transactionHistory, [incoming]);
  assert.deepEqual(outcomes(unresolved), ["conflict"]);
  assert.equal(unresolved.rows[0].candidates.length, 2);
  const resolved = review([original], first.transactionHistory, [incoming], { "incoming:0": "separate" });
  assert.deepEqual(outcomes(resolved), ["new"]);
  assert.deepEqual(resolved.transactionHistory.map(({ sourceIds }) => sourceIds), [["original:0"], ["original:1"], ["incoming:0"]]);
});

test("normalised merchant aliases can prove an overlap and supply defaults only for new rows", () => {
  const original = statement("original", [payment]);
  const first = review([], [], [original]);
  const [merchant] = first.merchants;
  const configured = {
    ...merchant, nickname: "Weekly shop", aliases: ["FRESH  MARKET LTD"],
    defaultTitle: "Groceries", defaultDescription: "Weekly essentials", tagIds: ["weekly"], categoryId: "food",
  };
  const overlap = statement("overlap", [
    { ...payment, description: " Fresh Market Ltd " },
    { ...payment, date: "2026-07-13", description: "Fresh Market Ltd" },
  ]);
  const next = review([original], first.transactionHistory, [overlap], {}, [configured]);
  assert.deepEqual(outcomes(next), ["duplicate", "new"]);
  assert.equal(next.transactionHistory[0].title, "");
  const row = next.transactionHistory[1];
  assert.equal(row.merchantId, merchant.id);
  assert.equal(row.title, "Groceries");
  assert.equal(row.description, "Weekly essentials");
  assert.deepEqual(row.tagIds, ["weekly"]);
  assert.equal(row.categoryId, "food");
  assert.equal(row.enriched, false);
  const history = getHistoryRows({ imports: [overlap, original], parsers, transactionHistory: next.transactionHistory });
  assert.equal(history[1].merchantAlias, "Fresh Market Ltd");
});

test("a fuzzy suggestion never automatically links or creates a merchant", () => {
  const first = review([], [], [statement("original", [payment])]);
  const [merchant] = first.merchants;
  const incoming = statement("incoming", [{ ...payment, description: "Fresh Marker" }]);
  const proposed = review([], [], [incoming], {}, [merchant]);
  assert.equal(proposed.rows[0].merchantBlocker, "fuzzy");
  assert.deepEqual(proposed.rows[0].merchantCandidates, [merchant.id]);
  assert.deepEqual(proposed.merchants, [merchant]);
  assert.equal(proposed.transactionHistory[0].merchantId, undefined);

  const confirmed = review([], [], [incoming], {}, [merchant], { "incoming:0": merchant.id });
  assert.equal(confirmed.rows[0].merchantBlocker, undefined);
  assert.equal(confirmed.transactionHistory[0].merchantId, merchant.id);
  assert.equal(confirmed.transactionHistory[0].enriched, false);

  const rejected = review([], [], [incoming], {}, [merchant], { "incoming:0": "new" });
  assert.equal(rejected.rows[0].merchantBlocker, undefined);
  assert.equal(rejected.merchants.length, 2);
});
