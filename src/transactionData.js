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

export function getDistinctExpenses(statements, hiddenExpenseKeys) {
  const counted = new Map();
  const hidden = new Set(hiddenExpenseKeys);
  return statements.flatMap(({ accountId, issuer, rows }) => {
    const occurrences = new Map();
    return rows.flatMap((row) => {
      const { date, time, reference, currency, direction, amount, description, balance, parserId } = row;
      if (direction !== "debit") return [];
      if (!accountId || (!time && !reference)) {
        const expenseKey = row.key;
        return hidden.has(expenseKey) ? [] : [{ ...row, expenseKey }];
      }

      const accountScope = issuer ? ["issuer", issuer] : ["parser", parserId];
      const key = JSON.stringify([
        accountScope, accountId, date, time, reference, currency, direction, amount, description, balance,
      ]);
      const occurrence = (occurrences.get(key) ?? 0) + 1;
      occurrences.set(key, occurrence);
      // A row in another statement can match only the same occurrence, not every identical row.
      if (occurrence <= (counted.get(key) ?? 0)) return [];
      counted.set(key, occurrence);
      const expenseKey = JSON.stringify([key, occurrence]);
      return hidden.has(expenseKey) ? [] : [{ ...row, expenseKey }];
    });
  });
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

export function getMerchantGroups(expenses, merchantDetails = {}) {
  const groups = new Map();
  for (const row of expenses) {
    const key = getMerchantKey(row.description);
    if (!groups.has(key)) {
      const details = Object.hasOwn(merchantDetails, key) ? merchantDetails[key] : null;
      const originalTitle = getMerchantName(row.description);
      const title = details?.title ?? originalTitle;
      const hasProfileDetails = Boolean(title !== originalTitle || details?.nickname || details?.fields?.length);
      groups.set(key, {
        key, title, name: details?.nickname || title, details, hasProfileDetails,
        hasExtraDetails: hasProfileDetails || hasLabels(details), rows: [],
      });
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
