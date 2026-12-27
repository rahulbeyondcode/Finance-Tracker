import assert from "node:assert/strict";
import test from "node:test";
import {
  axisMax, countedRows, findMoneyBack, findRepeating, findTransfers, formatCompact, getCoverage, getDataSpan, groupRows, prepareRows,
  resolvePeriod, sumOf,
} from "../../src/analytics.js";

let nextId = 0;
function row(date, amount, fields = {}) {
  nextId += 1;
  return {
    id: `s:${nextId}`, date, amount, currency: "INR", direction: "debit", merchantId: "shop", merchantAlias: "Shop",
    accountTag: "Bank", tagIds: [], ...fields,
  };
}
const prepare = (rows) => prepareRows(rows, [{ id: "shop", name: "Shop", nickname: "" }]);

test("leaves out a card bill once and counts it again when asked", () => {
  const rows = prepare([
    row("2026-11-05", "20000.00"),
    row("2026-11-07", "20000.00", { direction: "credit", accountTag: "Card" }),
    row("2026-11-07", "20000.00", { direction: "credit", accountTag: "Other card" }),
    row("2026-11-08", "150.00"),
    row("2026-11-08", "150.00", { direction: "credit", accountTag: "Card" }),
    row("2026-11-20", "900.00"),
    row("2026-11-20", "900.00", { direction: "credit" }),
  ]);
  const transfers = findTransfers(rows);
  assert.equal(transfers.length, 1);
  assert.equal(countedRows(rows, transfers).length, 5);
  assert.equal(countedRows(rows, transfers, { countedTransfers: [transfers[0].id] }).length, 7);
  assert.equal(countedRows([{ ...rows[0], tagIds: ["loan"] }], [], { leftOutTagIds: ["loan"] }).length, 0);
});

test("resolves periods and compares an unfinished month with the same days before it", () => {
  const span = getDataSpan(prepare([row("2025-11-10", "1.00"), row("2026-12-14", "1.00")]));
  const latest = resolvePeriod(null, span);
  assert.deepEqual([latest.key, latest.from, latest.through, latest.days], ["2026-12", "2026-12-01", "2026-12-14", 14]);
  assert.deepEqual([latest.previous.from, latest.previous.through], ["2026-11-01", "2026-11-14"]);
  const november = resolvePeriod("2026-11", span);
  assert.deepEqual([november.previous.from, november.previous.through], ["2026-10-01", "2026-10-31"]);
  const quarter = resolvePeriod("3m", span);
  assert.deepEqual([quarter.from, quarter.previous.from, quarter.previous.through], ["2026-10-01", "2026-07-01", "2026-09-14"]);
  const year = resolvePeriod("fy-2026", span);
  assert.deepEqual([year.from, year.through, year.previous], ["2026-04-01", "2026-12-14", null]);
  assert.equal(resolvePeriod("all", span).previous, null);
  assert.equal(resolvePeriod("nonsense", span).key, "2026-12");
});

test("finds steady payments, price changes and ones that stopped, but not frequent shops", () => {
  const monthly = ["2026-08-03", "2026-09-03", "2026-10-03"].map((date) => row(date, "199.00"));
  const [found] = findRepeating(prepare([...monthly, row("2026-11-03", "249.00")]), "2026-11-20");
  assert.deepEqual([found.cadence, found.change, found.stopped], ["Every month", 5000, false]);
  assert.equal(findRepeating(prepare(monthly), "2026-12-20")[0].stopped, true);
  assert.deepEqual(findRepeating(prepare(["2026-11-01", "2026-11-04", "2026-11-09", "2026-11-12"].map((date) => row(date, "200.00"))), "2026-11-20"), []);
});

test("groups with earlier totals and finds money back only after a payment", () => {
  const rows = prepare([row("2026-11-02", "500.00"), row("2026-11-03", "250.50")]);
  const [group] = groupRows(rows, ({ merchantKey }) => merchantKey, rows.slice(0, 1));
  assert.deepEqual([group.value, group.previous, sumOf(rows)], [75050, 50000, 75050]);
  const credits = prepare([row("2026-11-01", "10.00", { direction: "credit" }), row("2026-11-05", "10.00", { direction: "credit" })]);
  assert.deepEqual(findMoneyBack(credits, rows).map(({ date }) => date), ["2026-11-05"]);
});

test("reports statement coverage by account", () => {
  const statement = {
    sourceParserName: "Bank", transactions: [{ date: "2026-10-04" }], period: { from: "2026-10-01", to: "2026-11-12" },
  };
  assert.deepEqual(getCoverage([statement], ["2026-12", "2026-11", "2026-10"])[0].months.map(({ status }) => status), ["none", "part", "full"]);
});

test("picks round axis limits and short labels", () => {
  assert.deepEqual([0, 4100, 1_000_000].map(axisMax), [100, 5000, 1_000_000]);
  assert.deepEqual([95_000, 12_500_00, 1_25_000_00].map(formatCompact), ["950", "13K", "1.3L"]);
});
