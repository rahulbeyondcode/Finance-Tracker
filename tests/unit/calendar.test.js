import assert from "node:assert/strict";
import test from "node:test";
import { getCurrentMonth, getMonthDays, getMonthRange, orderDates, readDateRange, shiftMonth, writeDateRange } from "../../src/calendar.js";

test("builds months with Sunday first and handles leap years and year changes", () => {
  assert.equal(getCurrentMonth(new Date(2026, 0, 31)), "2026-01");
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(getMonthDays("2026-09").blanks, 2);
  assert.equal(getMonthDays("2026-09").days.length, 30);
  assert.deepEqual(getMonthRange("2028-02"), { from: "2028-02-01", through: "2028-02-29" });
});

test("orders two clicked dates whichever comes first", () => {
  const range = { from: "2026-08-20", through: "2026-09-05" };
  assert.deepEqual(orderDates("2026-09-05", "2026-08-20"), range);
  assert.deepEqual(orderDates("2026-08-20", "2026-09-05"), range);
});

test("reads and writes the date range in the page address", () => {
  const read = (query, dates = []) => readDateRange(new URLSearchParams(query), dates, "2026-09");
  const current = { from: "2026-09-01", through: "2026-09-30", type: "current" };
  assert.deepEqual(read(""), current);
  assert.deepEqual(read("from=2026-09-12&through=2026-09-01"), current);
  assert.deepEqual(read("from=2026-02-30&through=2026-09-01"), current);
  assert.deepEqual(read("dates=all"), current);
  assert.deepEqual(read("dates=all", ["2026-09-18", "2025-04-02"]), { from: "2025-04-02", through: "2026-09-18", type: "all" });
  assert.deepEqual(read("from=2026-08-20&through=2026-09-05"), { from: "2026-08-20", through: "2026-09-05", type: "custom" });

  const params = new URLSearchParams("merchant=m1&dates=all");
  assert.equal(writeDateRange(params, { from: "2026-08-20", through: "2026-09-05" }, "2026-09").toString(),
    "merchant=m1&from=2026-08-20&through=2026-09-05");
  assert.equal(writeDateRange(params, getMonthRange("2026-09"), "2026-09").toString(), "merchant=m1");
  assert.equal(writeDateRange(new URLSearchParams("from=2026-08-01&through=2026-08-31"), "all", "2026-09").toString(), "dates=all");
});
