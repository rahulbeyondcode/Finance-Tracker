import { getMonthDays, monthOf, shiftMonth } from "./calendar.js";
import { getIncludedStatementRows } from "./statementHistory.js";
import {
  DEFAULT_CURRENCY, formatExpenseMonth, formatTransactionDate, toMinorUnits, UNASSIGNED_MERCHANT,
} from "./transactionData.js";

// Amounts here are whole paise in ordinary numbers, which stay exact far beyond any personal total.

const TRANSFER_DAYS = 5;
const MIN_TRANSFER = 500_00;
const COVERAGE_SLACK_DAYS = 5;
const cadences = [
  { months: 1, label: "Every month", days: 30, slack: 6, count: 3 },
  { months: 2, label: "Every 2 months", days: 61, slack: 10, count: 3 },
  { months: 3, label: "Every 3 months", days: 91, slack: 12, count: 3 },
  { months: 12, label: "Every year", days: 365, slack: 20, count: 2 },
];

export const PAYMENT_SIZES = [
  { id: "tiny", label: "Under Rs. 200", below: 200_00 },
  { id: "small", label: "Rs. 200 to 999", below: 1000_00 },
  { id: "medium", label: "Rs. 1,000 to 4,999", below: 5000_00 },
  { id: "large", label: "Rs. 5,000 to 19,999", below: 20000_00 },
  { id: "huge", label: "Rs. 20,000 and over", below: Infinity },
];

export const DAY_PARTS = [
  { id: "night", label: "Night", hint: "12 to 5 AM", before: 5 },
  { id: "morning", label: "Morning", hint: "5 AM to 12 PM", before: 12 },
  { id: "afternoon", label: "Afternoon", hint: "12 to 5 PM", before: 17 },
  { id: "evening", label: "Evening", hint: "5 to 9 PM", before: 21 },
  { id: "late", label: "Late evening", hint: "9 PM to 12 AM", before: 24 },
];

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const dayNumber = (date) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;
const dateOfDay = (day) => new Date(day * 86_400_000).toISOString().slice(0, 10);
const weekdayOf = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();
const lastDayOf = (month) => getMonthDays(month).days.at(-1);

export const sumOf = (rows) => rows.reduce((total, { value }) => total + value, 0);

export function medianOf(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

const wholeFormats = new Map();

// Analytics rounds to whole rupees. Exact amounts are on Expenses and Credits.
export function formatWhole(value, currency = DEFAULT_CURRENCY) {
  if (!wholeFormats.has(currency)) {
    wholeFormats.set(currency, new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 0 }));
  }
  const text = wholeFormats.get(currency).format(Math.round(Math.abs(value) / 100));
  return `${value <= -50 ? "−" : ""}${currency === DEFAULT_CURRENCY ? text.replace("₹", "Rs. ") : text}`;
}

export function formatCompact(value) {
  const amount = value / 100;
  for (const [size, suffix] of [[1e7, "Cr"], [1e5, "L"], [1e3, "K"]]) {
    if (amount >= size) return `${Number((amount / size).toFixed(amount / size < 10 ? 1 : 0))}${suffix}`;
  }
  return String(Math.round(amount));
}

// A round number at or above the largest value, whose half is round too.
export function axisMax(value) {
  if (value <= 0) return 100;
  const size = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 4, 5, 6, 8, 10].map((step) => step * size).find((step) => step >= value);
}

export function prepareRows(history, merchants) {
  const names = new Map(merchants.map(({ id, name, nickname }) => [id, nickname || name]));
  return history.map((row) => ({
    ...row,
    value: Number(toMinorUnits(row.amount)),
    merchantName: names.get(row.merchantId) ?? row.merchantAlias,
    merchantKey: row.merchantId === UNASSIGNED_MERCHANT ? `name:${row.merchantAlias}` : row.merchantId,
  }));
}

// A card bill or a move between accounts leaves one account and reaches another within a few days.
export function findTransfers(rows) {
  const credits = new Map();
  for (const row of rows) {
    if (row.direction !== "credit" || row.value < MIN_TRANSFER) continue;
    const key = `${row.currency}:${row.value}`;
    credits.set(key, [...(credits.get(key) ?? []), row]);
  }
  const options = [];
  for (const debit of rows) {
    if (debit.direction !== "debit") continue;
    for (const credit of credits.get(`${debit.currency}:${debit.value}`) ?? []) {
      const gap = dayNumber(credit.date) - dayNumber(debit.date);
      if (credit.accountTag !== debit.accountTag && gap >= -1 && gap <= TRANSFER_DAYS) {
        options.push({ id: `${debit.id}|${credit.id}`, debit, credit, distance: Math.abs(gap) });
      }
    }
  }
  const used = new Set();
  return options.sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id)).filter(({ debit, credit }) => {
    if (used.has(debit.id) || used.has(credit.id)) return false;
    used.add(debit.id).add(credit.id);
    return true;
  }).sort((a, b) => b.debit.date.localeCompare(a.debit.date));
}

export function countedRows(rows, transfers, { countedTransfers = [], leftOutTagIds = [] } = {}) {
  const kept = new Set(countedTransfers);
  const tags = new Set(leftOutTagIds);
  const moved = new Set(transfers.filter(({ id }) => !kept.has(id)).flatMap(({ debit, credit }) => [debit.id, credit.id]));
  return rows.filter(({ id, tagIds }) => !moved.has(id) && !tagIds.some((tagId) => tags.has(tagId)));
}

const financialYearOf = (month) => Number(month.slice(0, 4)) - (month.slice(5) < "04" ? 1 : 0);
const financialYearLabel = (year) => `Financial year ${year}–${String(year + 1).slice(2)}`;

function monthsBetween(first, last) {
  const months = [];
  for (let month = first; month <= last; month = shiftMonth(month, 1)) months.push(month);
  return months;
}

export function getDataSpan(rows) {
  let first = rows[0]?.date;
  let last = first;
  for (const { date } of rows) {
    if (date < first) first = date;
    if (date > last) last = date;
  }
  if (!first) return null;
  return { firstDate: first, lastDate: last, months: monthsBetween(monthOf(first), monthOf(last)) };
}

export function getPeriodOptions({ months }) {
  const years = [...new Set(months.map(financialYearOf))].reverse();
  return [
    {
      label: "Longer periods",
      options: [
        ...[3, 6, 12].filter((count) => months.length >= count).map((count) => [`${count}m`, `Last ${count} months`]),
        ["all", "All time"],
      ],
    },
    { label: "Financial years", options: years.map((year) => [`fy-${year}`, financialYearLabel(year)]) },
    { label: "Months", options: [...months].reverse().map((month) => [month, formatExpenseMonth(month)]) },
  ];
}

export function formatDateSpan({ from, through }) {
  if (from.endsWith("-01") && through === lastDayOf(monthOf(from))) return formatExpenseMonth(monthOf(from));
  return `${formatTransactionDate(from)} to ${formatTransactionDate(through)}`;
}

// The period stops at the last transaction, so an unfinished month is compared with the same days of the one before.
export function resolvePeriod(requested, { months, lastDate }) {
  const firstMonth = months[0];
  const lastMonth = months.at(-1);
  const known = getPeriodOptions({ months }).flatMap(({ options }) => options);
  const [key, label] = known.find(([value]) => value === requested) ?? [lastMonth, formatExpenseMonth(lastMonth)];
  let start = key;
  let end = key;
  if (key === "all") {
    start = firstMonth;
    end = lastMonth;
  } else if (key.endsWith("m")) {
    end = lastMonth;
    start = shiftMonth(end, 1 - Number.parseInt(key, 10));
  } else if (key.startsWith("fy-")) {
    start = `${key.slice(3)}-04`;
    end = shiftMonth(start, 11);
  }
  const length = monthsBetween(start, end).length;
  const previousStart = shiftMonth(start, -length);
  if (end > lastMonth) end = lastMonth;
  if (start < firstMonth) start = firstMonth;
  const monthEnd = lastDayOf(end);
  const through = monthEnd < lastDate ? monthEnd : lastDate;
  const from = `${start}-01`;

  let previous = null;
  if (key !== "all" && previousStart >= firstMonth) {
    const previousMonth = shiftMonth(end, -length);
    const previousEnd = lastDayOf(previousMonth);
    const sameDay = `${previousMonth}-${through.slice(8)}`;
    previous = {
      from: `${previousStart}-01`,
      through: through === monthEnd || sameDay > previousEnd ? previousEnd : sameDay,
    };
    previous.label = formatDateSpan(previous);
  }
  return {
    key, label, from, through, previous, startMonth: start, endMonth: end,
    singleMonth: /^\d{4}-\d{2}$/.test(key),
    days: dayNumber(through) - dayNumber(from) + 1,
  };
}

export const rowsWithin = (rows, range) => range
  ? rows.filter(({ date }) => date >= range.from && date <= range.through) : [];

// Groups with their totals, largest first. `previousRows` adds each group's earlier total.
export function groupRows(rows, keyOf, previousRows = []) {
  const groups = new Map();
  function groupFor(key) {
    if (!groups.has(key)) groups.set(key, { key, value: 0, previous: 0, rows: [] });
    return groups.get(key);
  }
  for (const row of rows) {
    for (const key of [keyOf(row)].flat()) {
      const group = groupFor(key);
      group.value += row.value;
      group.rows.push(row);
    }
  }
  for (const row of previousRows) {
    for (const key of [keyOf(row)].flat()) groupFor(key).previous += row.value;
  }
  return [...groups.values()].sort((a, b) => b.value - a.value || b.previous - a.previous);
}

export function getMonthlyTotals(rows, months) {
  const totals = new Map(months.map((month) => [month, { month, spent: 0, income: 0, count: 0 }]));
  for (const { date, direction, value } of rows) {
    const total = totals.get(monthOf(date));
    if (!total) continue;
    if (direction === "debit") {
      total.spent += value;
      total.count += 1;
    } else total.income += value;
  }
  return [...totals.values()];
}

// Running total for each day of the month, up to `through`.
export function getRunningTotals(debits, month, through) {
  const days = getMonthDays(month).days.filter((day) => day <= through);
  const byDay = new Map(groupRows(debits, ({ date }) => date).map(({ key, value }) => [key, value]));
  let total = 0;
  return days.map((day) => (total += byDay.get(day) ?? 0));
}

export function getDailySpending(debits, month) {
  const { blanks, days } = getMonthDays(month);
  const groups = new Map(groupRows(debits, ({ date }) => date).map((group) => [group.key, group]));
  const ranked = days.flatMap((day) => groups.get(day)?.value || []).sort((a, b) => a - b);
  return {
    blanks,
    days: days.map((date) => {
      const { value = 0, rows = [] } = groups.get(date) ?? {};
      // Five equal steps by rank, so one rent day does not wash out the rest.
      const level = value ? Math.ceil(((ranked.lastIndexOf(value) + 1) / ranked.length) * 5) : 0;
      return { date, value, rows, level };
    }),
  };
}

export function getWeekdayAverages(debits, { from, through }) {
  const counts = Array(7).fill(0);
  for (let day = dayNumber(from); day <= dayNumber(through); day += 1) counts[weekdayOf(dateOfDay(day))] += 1;
  const groups = new Map(groupRows(debits, ({ date }) => weekdayOf(date)).map((group) => [group.key, group]));
  return WEEKDAYS.map((label, index) => {
    const { value = 0, rows = [] } = groups.get(index) ?? {};
    return { key: label, label, value: counts[index] ? Math.round(value / counts[index]) : 0, rows };
  });
}

// Midnight is Ledger's placeholder for an unknown time, even after an edit accepted it.
export const hasRealTime = ({ time, timeSource }) => timeSource === "actual" && !/^00:00(:00)?$/.test(time);

export function getDayParts(debits) {
  const timed = debits.filter(hasRealTime);
  const groups = new Map(groupRows(timed, ({ time }) =>
    DAY_PARTS.find(({ before }) => Number(time.slice(0, 2)) < before).id).map((group) => [group.key, group]));
  return {
    timed: timed.length,
    parts: DAY_PARTS.map((part) => ({ ...part, key: part.id, value: 0, rows: [], ...groups.get(part.id) })),
  };
}

export function getPaymentSizes(debits) {
  const groups = new Map(groupRows(debits, ({ value }) =>
    PAYMENT_SIZES.find(({ below }) => value < below).id).map((group) => [group.key, group]));
  return PAYMENT_SIZES.map((size) => ({ ...size, key: size.id, value: 0, rows: [], ...groups.get(size.id) }));
}

// Payments to one merchant at a steady interval and of a similar size.
export function findRepeating(debits, through) {
  const found = [];
  for (const { key, rows } of groupRows(debits.filter(({ date }) => date <= through), ({ merchantKey }) => merchantKey)) {
    const ordered = [...rows].sort((a, b) => a.date.localeCompare(b.date));
    const usual = medianOf(ordered.map(({ value }) => value));
    if (!ordered.every(({ value }) => value >= usual * 0.5 && value <= usual * 1.5)) continue;
    const gaps = ordered.slice(1).map(({ date }, index) => dayNumber(date) - dayNumber(ordered[index].date));
    const cadence = cadences.find(({ days, slack, count }) => ordered.length >= count &&
      Math.abs(medianOf(gaps) - days) <= slack &&
      gaps.filter((gap) => Math.abs(gap - days) <= slack).length >= gaps.length * 0.75);
    if (!cadence) continue;
    const latest = ordered.at(-1);
    const before = ordered.at(-2).value;
    const earlier = ordered.slice(0, -1).map(({ value }) => value);
    const steady = Math.max(...earlier) <= Math.min(...earlier) * 1.02;
    const next = dayNumber(latest.date) + cadence.days;
    found.push({
      key, name: latest.merchantName, cadence: cadence.label, rows: ordered, latest, steady,
      monthly: Math.round(latest.value / cadence.months),
      nextDate: dateOfDay(next),
      stopped: dayNumber(through) > next + cadence.slack,
      change: steady && Math.abs(latest.value - before) > before * 0.02 ? latest.value - before : 0,
    });
  }
  return found.sort((a, b) => Number(a.stopped) - Number(b.stopped) || b.monthly - a.monthly);
}

export function findPossibleDoubles(debits) {
  return groupRows(debits, ({ date, merchantKey, accountTag, value }) => JSON.stringify([date, merchantKey, accountTag, value]))
    .filter(({ rows }) => rows.length > 1);
}

export function findUnusual(debits, allDebits) {
  const byMerchant = new Map(groupRows(allDebits, ({ merchantKey }) => merchantKey).map(({ key, rows }) => [key, rows]));
  return debits.flatMap((row) => {
    const others = byMerchant.get(row.merchantKey).filter(({ id }) => id !== row.id).map(({ value }) => value);
    const usual = medianOf(others);
    return others.length >= 4 && row.value >= 1000_00 && row.value >= usual * 3 ? [{ row, usual }] : [];
  }).sort((a, b) => b.row.value - a.row.value);
}

export function findNewMerchants(allDebits, period, firstMonth) {
  // In the first month everything is new, which says nothing.
  if (period.startMonth === firstMonth) return [];
  const earlier = new Set(allDebits.filter(({ date }) => date < period.from).map(({ merchantKey }) => merchantKey));
  return groupRows(rowsWithin(allDebits, period).filter(({ merchantKey }) => !earlier.has(merchantKey)), ({ merchantKey }) => merchantKey);
}

// Credits from a merchant that was paid earlier: refunds, cashback or money returned.
export function findMoneyBack(credits, allDebits) {
  const firstPaid = new Map();
  for (const { merchantKey, date } of allDebits) {
    if (!firstPaid.has(merchantKey) || date < firstPaid.get(merchantKey)) firstPaid.set(merchantKey, date);
  }
  return credits.filter(({ merchantKey, date }) => firstPaid.has(merchantKey) && firstPaid.get(merchantKey) <= date);
}

// Which months each account has statements for: "full", "part" or "none".
export function getCoverage(imports, months) {
  const accounts = new Map();
  for (const statement of imports) {
    const tagged = new Map();
    for (const { transaction, index } of getIncludedStatementRows(statement)) {
      const account = statement.rowTags?.[index]?.accountTag ?? statement.sourceParserName;
      tagged.set(account, [...(tagged.get(account) ?? []), dayNumber(transaction.date)]);
    }
    for (const [account, days] of tagged) {
      const range = statement.period
        ? [dayNumber(statement.period.from), dayNumber(statement.period.to)]
        : [Math.min(...days), Math.max(...days)];
      accounts.set(account, [...(accounts.get(account) ?? []), range]);
    }
  }
  return [...accounts].sort(([a], [b]) => a.localeCompare(b)).map(([account, ranges]) => ({
    account,
    months: months.map((month) => {
      const days = getMonthDays(month).days.map(dayNumber);
      const missing = days.filter((day) => !ranges.some(([from, to]) => day >= from && day <= to)).length;
      return { month, status: missing === days.length ? "none" : missing > COVERAGE_SLACK_DAYS ? "part" : "full" };
    }),
  }));
}
