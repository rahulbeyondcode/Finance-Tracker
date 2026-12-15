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

export function formatTransactionDate(date) {
  return dateFormat.format(new Date(`${date}T00:00:00Z`));
}

export function formatExpenseMonth(month) {
  return monthFormat.format(new Date(`${month}-01T00:00:00Z`));
}

function toMinorUnits(amount) {
  // Statement amounts are decimal strings with two places.
  return BigInt(amount.replace(".", ""));
}

export function compareExpenseAmounts(a, b) {
  return Number(toMinorUnits(a.amount) - toMinorUnits(b.amount));
}

export function formatMoney(amount, currency) {
  if (!moneyFormats.has(currency)) {
    moneyFormats.set(currency, new Intl.NumberFormat("en-IN", { style: "currency", currency }));
  }
  return moneyFormats.get(currency).format(amount);
}

export function countLabel(count, label) {
  return `${count} ${label}${count === 1 ? "" : "s"}`;
}

export function getMerchantName(description) {
  return description.normalize("NFKC").trim().replace(/\s+/g, " ");
}

export function getMerchantKey(description) {
  return getMerchantName(description).toLowerCase();
}

export function getMerchantGroups(expenses) {
  const groups = new Map();
  for (const row of expenses) {
    const key = getMerchantKey(row.description);
    if (!groups.has(key)) {
      groups.set(key, { key, name: getMerchantName(row.description), rows: [] });
    }
    groups.get(key).rows.push(row);
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function getSpendingTotals(expenses) {
  const totals = new Map();
  for (const { amount, currency } of expenses) {
    totals.set(currency, (totals.get(currency) ?? 0n) + toMinorUnits(amount));
  }
  return [...totals].map(([currency, minor]) => {
    const digits = minor.toString().padStart(3, "0");
    return formatMoney(`${digits.slice(0, -2)}.${digits.slice(-2)}`, currency);
  });
}
