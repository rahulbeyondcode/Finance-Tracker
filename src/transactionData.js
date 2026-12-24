const dateFormat = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const monthFormat = new Intl.DateTimeFormat("en-IN", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const moneyFormats = new Map();
const monthNames = "january february march april may june july august september october november december".split(" ");

export const DEFAULT_CURRENCY = "INR";

export function isCurrencyCode(value) {
  return typeof value === "string" && /^[A-Z]{3}$/.test(value);
}

export function isTransactionDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// The month is always in the middle. The four-digit year can be first or last.
export function normalizeTransactionDate(value) {
  if (typeof value !== "string") return "";
  const parts = /^(\d{1,2}|\d{4})[\s,./-]+(\d{1,2}|[a-z]{3,9})[\s,./-]+(\d{1,2}|\d{4})$/i.exec(value.trim());
  if (!parts) return "";
  const [, first, middle, last] = parts;
  if ((first.length === 4) === (last.length === 4)) return "";
  const [year, day] = first.length === 4 ? [first, last] : [last, first];
  const month = /^\d/.test(middle) ? middle
    : String(monthNames.findIndex((name) => name.startsWith(middle.toLowerCase())) + 1);
  const date = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  return isTransactionDate(date) ? date : "";
}

export function formatTransactionDate(date) {
  return dateFormat.format(new Date(`${date}T00:00:00Z`));
}

export function formatExpenseMonth(month) {
  return monthFormat.format(new Date(`${month}-01T00:00:00Z`));
}

export function toMinorUnits(amount) {
  // Amounts are decimal strings with two places.
  return BigInt(amount.replace(".", ""));
}

export function compareExpenseAmounts(a, b) {
  return Number(toMinorUnits(a.amount) - toMinorUnits(b.amount));
}

export function formatMoney(amount, currency) {
  if (!moneyFormats.has(currency)) {
    moneyFormats.set(currency, new Intl.NumberFormat("en-IN", { style: "currency", currency }));
  }
  const formatted = moneyFormats.get(currency).format(amount);
  return currency === DEFAULT_CURRENCY ? formatted.replace("₹", "Rs. ") : formatted;
}

export function formatMinorUnitMoney(amount, currency) {
  const digits = amount.toString().padStart(3, "0");
  return formatMoney(`${digits.slice(0, -2)}.${digits.slice(-2)}`, currency);
}

export function countLabel(count, label) {
  return `${count} ${label}${count === 1 ? "" : "s"}`;
}

// Saved transaction IDs share a statement prefix. Store it once per group in summary links.
export function encodeTransactionIds(ids) {
  const groups = new Map();
  for (const id of new Set(ids)) {
    const separator = id.lastIndexOf(":");
    const statement = id.slice(0, separator);
    if (!groups.has(statement)) groups.set(statement, []);
    groups.get(statement).push(id.slice(separator + 1));
  }
  return [...groups].map(([statement, rows]) => `${statement}:${rows.join(".")}`).join(",");
}

export function decodeTransactionIds(value) {
  const ids = new Set();
  for (const group of value.split(",")) {
    const [statement, rows] = group.split(":");
    if (!statement || !rows) continue;
    for (const row of rows.split(".")) ids.add(`${statement}:${row}`);
  }
  return ids;
}

export function normalizeTransactionTime(value) {
  const match = typeof value === "string" && /^(\d{1,2}):([0-5]\d)(?::([0-5]\d))?\s*(AM|PM)?$/i.exec(value.trim());
  if (!match) return "";
  const [, hours, minutes, seconds = "00", period] = match;
  let hour = Number(hours);
  if (period) {
    if (hour < 1 || hour > 12) return "";
    hour = (hour % 12) + (period.toUpperCase() === "PM" ? 12 : 0);
  } else if (hour > 23) {
    return "";
  }
  return `${String(hour).padStart(2, "0")}:${minutes}:${seconds}`;
}

export function formatTransactionTime(value) {
  const time = normalizeTransactionTime(value);
  if (!time) return "";
  const [hours, minutes] = time.split(":");
  const hour = Number(hours);
  return `${String(hour % 12 || 12).padStart(2, "0")}:${minutes} ${hour < 12 ? "AM" : "PM"}`;
}

function isUnchangedDuplicate(row) {
  return row.outcome === "duplicate" && !row.enrichmentStatus;
}

// Merchant defaults can fill the title and category, but only the user or a real source can confirm the time.
export function hasUnconfirmedTime(row) {
  return row.timeSource === "assumed" && !isUnchangedDuplicate(row);
}

export function getMissingReviewFields(row) {
  if (isUnchangedDuplicate(row)) return [];
  return [
    !row.title?.trim() && "title",
    !row.categoryId && "category",
  ].filter(Boolean);
}

export function getReviewMatchAction(row) {
  if (row.merchantBlocker === "fuzzy") return "Review merchant match";
  if (row.merchantBlocker === "alias-conflict") return "Resolve conflict";
  if (row.enrichmentStatus === "conflict") return "Resolve helper match";
  if (row.outcome === "conflict") return "Resolve conflict";
}

export function getMerchantName(description) {
  return description.normalize("NFKC").trim().replace(/\s+/g, " ");
}

export function getMerchantKey(description) {
  return getMerchantName(description).toLowerCase();
}

export function hasLabels(details) {
  return Boolean(details?.categoryId || details?.tagIds?.length);
}

export const UNASSIGNED_MERCHANT = "unassigned";

export function getMerchantGroups(expenses, merchants) {
  const groups = new Map(merchants.map((details) => {
    const { id, name, nickname, fields, aliases, defaultTitle, defaultDescription } = details;
    const hasProfileDetails = Boolean(nickname || fields.length || aliases.length || defaultTitle || defaultDescription);
    return [id, {
      key: id, name: nickname || name, details, hasProfileDetails,
      hasExtraDetails: hasProfileDetails || hasLabels(details), rows: [],
    }];
  }));
  if (expenses.some(({ merchantId }) => merchantId === UNASSIGNED_MERCHANT)) {
    groups.set(UNASSIGNED_MERCHANT, {
      key: UNASSIGNED_MERCHANT, name: "Unassigned", details: null, hasProfileDetails: false, hasExtraDetails: false, rows: [],
    });
  }
  for (const row of expenses) {
    groups.get(row.merchantId).rows.push(row);
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function getSpendingTotals(expenses) {
  const totals = new Map();
  for (const { amount, currency } of expenses) {
    totals.set(currency, (totals.get(currency) ?? 0n) + toMinorUnits(amount));
  }
  return [...totals].map(([currency, minor]) => formatMinorUnitMoney(minor, currency));
}
