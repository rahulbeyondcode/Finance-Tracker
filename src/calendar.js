import { isTransactionDate } from "./transactionData.js";

export const monthOf = (date) => date.slice(0, 7);

export function getCurrentMonth(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function shiftMonth(month, count) {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + count, 1)).toISOString().slice(0, 7);
}

// Weeks start on Sunday. `blanks` is the number of empty cells before the first day.
export function getMonthDays(month) {
  const [year, number] = month.split("-").map(Number);
  const count = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return {
    blanks: new Date(Date.UTC(year, number - 1, 1)).getUTCDay(),
    days: Array.from({ length: count }, (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`),
  };
}

export function getMonthRange(month) {
  const { days } = getMonthDays(month);
  return { from: days[0], through: days.at(-1) };
}

export function orderDates(first, second) {
  return first <= second ? { from: first, through: second } : { from: second, through: first };
}

// Without valid dates in the page address, the range is the current month.
export function readDateRange(params, dates, currentMonth) {
  if (params.get("dates") === "all" && dates.length) {
    const sorted = [...dates].sort();
    return { from: sorted[0], through: sorted.at(-1), type: "all" };
  }
  const from = params.get("from");
  const through = params.get("through");
  if (isTransactionDate(from) && isTransactionDate(through) && from <= through) return { from, through, type: "custom" };
  return { ...getMonthRange(currentMonth), type: "current" };
}

export function writeDateRange(params, range, currentMonth) {
  const next = new URLSearchParams(params);
  for (const name of ["dates", "from", "through"]) next.delete(name);
  if (range === "all") {
    next.set("dates", "all");
    return next;
  }
  const current = getMonthRange(currentMonth);
  if (range.from !== current.from || range.through !== current.through) {
    next.set("from", range.from);
    next.set("through", range.through);
  }
  return next;
}
