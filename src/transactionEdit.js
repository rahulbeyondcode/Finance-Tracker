import { isCurrencyCode, isTransactionDate, normalizeTransactionTime } from "./transactionData.js";

// The merchant choice for a name typed in the editor that has no profile yet.
export const NEW_MERCHANT = "new";

const factFields = ["date", "amount", "currency", "direction"];

export function editTransactionDetails(original, corrections, draft) {
  const time = normalizeTransactionTime(draft.time);
  if (!time) throw new Error("Enter a valid transaction time.");

  const updatedFacts = { ...corrections };
  if (draft.factsUnlocked) {
    const { date, direction } = draft;
    const currency = draft.currency.trim().toUpperCase();
    const amount = /^(\d+)(?:\.(\d{1,2}))?$/.exec(draft.amount.trim());
    if (!isTransactionDate(date)) throw new Error("Enter a valid transaction date.");
    if (!amount || !isCurrencyCode(currency) || !["debit", "credit"].includes(direction)) {
      throw new Error("Enter a valid amount, currency code and direction.");
    }
    const facts = { date, direction, currency, amount: `${amount[1]}.${(amount[2] ?? "").padEnd(2, "0")}` };
    for (const field of factFields) {
      if (facts[field] !== original[field]) updatedFacts[field] = facts[field];
    }
  }

  return {
    time,
    timeSource: "actual",
    enriched: true,
    title: draft.title.trim(),
    description: draft.description.trim(),
    categoryId: draft.categoryId,
    tagIds: draft.tagIds,
    ...(Object.keys(updatedFacts).length && { corrections: updatedFacts }),
  };
}
