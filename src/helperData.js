import {
  DEFAULT_CURRENCY, getMerchantKey, isCurrencyCode, normalizeTransactionDate, normalizeTransactionTime, toMinorUnits,
} from "./transactionData.js";

export const SAMPLE_HELPER_ROWS = [{
  date: "8 December 2026",
  time: "9:13 AM",
  spentFrom: "Main bank",
  paidTo: "Sample Market",
  amount: "1249.24",
  transaction_type: "debit",
}];

function helperMoney(value, currencyField) {
  const printed = typeof value === "number" ? String(value) : text(value);
  const number = /^(?:([A-Z]{3})\s+)?(\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.(\d{1,2}))?$/i.exec(printed);
  if (!number) return null;
  const [, code, digits, fraction = ""] = number;
  const prefix = code?.toUpperCase();
  const currency = currencyField === undefined ? prefix ?? DEFAULT_CURRENCY : text(currencyField).toUpperCase();
  if (!isCurrencyCode(currency) || (prefix && prefix !== currency)) return null;
  const amount = `${digits.replaceAll(",", "")}.${fraction.padEnd(2, "0")}`;
  return { amount: toMinorUnits(amount).toString(), currency };
}

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function normalizeHelperRecords(data, file) {
  if (!Array.isArray(data) || !data.length) {
    throw new Error("The JSON must contain a non-empty array of helper transactions.");
  }
  return data.map((row, index) => {
    const date = normalizeTransactionDate(row?.date);
    const time = normalizeTransactionTime(row?.time);
    const spentFrom = text(row?.spentFrom);
    const merchantAlias = text(row?.paidTo);
    const money = helperMoney(row?.amount, row?.currency);
    const direction = text(row?.transaction_type).toLowerCase();
    const invalid = [
      !date && "date",
      !time && "time",
      !spentFrom && "spentFrom",
      !merchantAlias && "paidTo",
      !money && "amount or currency",
      !["debit", "credit"].includes(direction) && "transaction_type",
    ].filter(Boolean);
    if (invalid.length) throw new Error(`Row ${index + 1}: missing or invalid ${invalid.join(", ")}.`);
    return {
      source: { file }, originalParsedData: row, date, time, spentFrom, merchantAlias,
      ...money, direction,
    };
  });
}

function occurrenceKey(record) {
  return JSON.stringify([
    record.date, record.time, record.direction, record.currency, record.amount,
    getMerchantKey(record.merchantAlias), getMerchantKey(record.spentFrom),
  ]);
}

export function retainHelperRecords(existing, records) {
  const retained = [];
  const previous = new Map();
  const incoming = new Map();
  for (const record of existing) {
    const key = occurrenceKey(record);
    previous.set(key, (previous.get(key) ?? 0) + 1);
  }
  for (const record of records) {
    const key = occurrenceKey(record);
    const count = (incoming.get(key) ?? 0) + 1;
    incoming.set(key, count);
    if (count > (previous.get(key) ?? 0)) retained.push({ ...record, id: crypto.randomUUID() });
  }
  return retained;
}
