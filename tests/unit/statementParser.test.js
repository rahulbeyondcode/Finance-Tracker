import assert from "node:assert/strict";
import { test } from "node:test";
import { parseStatement } from "../e2e/fixtures/statementParser.js";

const columnPositions = [52, 126, 332, 405, 477];
const columnLabels = ["Date", "Description", "Debit", "Credit", "Balance"];
const period = "Statement period: 01/09/2026 to 30/09/2026";
const debit = ["05/09/2026", "Fresh Market", "1,250.00", "", "63,750.00"];
const credit = ["15/09/2026", "Refund", "", "499.05", "64,249.05"];
const debitTransaction = {
  date: "2026-09-05",
  description: "Fresh Market",
  amount: "1250.00",
  direction: "debit",
  balance: "63750.00",
};

function line(...texts) {
  return texts.flatMap((text, index) => text ? [{ text, x: columnPositions[index] }] : []);
}

function statement(...rows) {
  return [
    line("Ledger Sample Bank"),
    line("Account statement"),
    line(period),
    line(...columnLabels),
    ...rows.map((row) => line(...row)),
  ];
}

test("reads debit and credit amounts, dates and balances across pages", () => {
  const nextPage = [
    line(...columnLabels),
    line(...credit),
    line("Closing balance: INR 64,249.05"),
    line("Page 2 of 2"),
  ].map((row) => row.map(({ text, x }) => ({ text, x: x + 12 })));

  const result = parseStatement([[...statement(debit), line("Page 1 of 2")], nextPage]);

  assert.deepEqual(result, {
    issuer: "Ledger Sample Bank",
    statementType: "bank_account",
    currency: "INR",
    period: { from: "2026-09-01", to: "2026-09-30" },
    transactions: [
      debitTransaction,
      {
        date: "2026-09-15",
        description: "Refund",
        amount: "499.05",
        direction: "credit",
        balance: "64249.05",
      },
    ],
    issues: [],
  });
});

test("does not match an empty statement or a similar layout from another bank", () => {
  const [, ...otherBank] = statement(debit);
  assert.equal(parseStatement([]), null);
  assert.equal(parseStatement([[line("Another Bank"), ...otherBank]]), null);
});

const unreadableRows = [
  { description: "impossible calendar date", row: ["31/09/2026", ...debit.slice(1)] },
  { description: "missing description", row: [debit[0], "", ...debit.slice(2)] },
  { description: "neither debit nor credit", row: [debit[0], debit[1], "", "", debit[4]] },
  { description: "both debit and credit", row: [debit[0], debit[1], debit[2], "10.00", debit[4]] },
  { description: "malformed amount", row: [debit[0], debit[1], "1,25.00", "", debit[4]] },
  { description: "missing balance", row: [...debit.slice(0, 4), ""] },
];

for (const { description, row } of unreadableRows) {
  test(`flags an unreadable row: ${description}`, () => {
    const result = parseStatement([statement(debit, row)]);

    assert.deepEqual(result.transactions, [debitTransaction]);
    assert.deepEqual(result.issues, ["Page 1, table row 2: the transaction could not be read."]);
  });
}

for (const [description, invalidPeriod] of [
  ["missing", "No period supplied"],
  ["reversed", "Statement period: 30/09/2026 to 01/09/2026"],
]) {
  test(`flags a ${description} statement period`, () => {
    const page = statement(debit).map((row) =>
      row[0].text === period ? line(invalidPeriod) : row,
    );
    const result = parseStatement([page]);

    assert.ok(result.issues.includes("The statement period is missing or invalid."));
  });
}

test("flags a transaction date outside the statement period", () => {
  const result = parseStatement([statement(["01/10/2026", ...debit.slice(1)])]);

  assert.deepEqual(result.issues, ["Page 1, table row 1: the date is outside the statement period."]);
});

test("flags a missing table on a later page instead of treating the import as complete", () => {
  const result = parseStatement([statement(debit), [line("Page 2 of 2")]]);

  assert.deepEqual(result.transactions, [debitTransaction]);
  assert.deepEqual(result.issues, ["Page 2: the transaction table could not be found."]);
});

test("flags a statement with a table but no transactions", () => {
  const result = parseStatement([statement()]);

  assert.deepEqual(result.transactions, []);
  assert.deepEqual(result.issues, ["No transactions were found in the statement."]);
});
