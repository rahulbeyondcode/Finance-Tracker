# Ledger wiki

Ledger is the React app in `Finance_Tracking`. The current workflow turns a supported statement PDF into named, reviewable transactions without sending the PDF away from the browser.

## Reference pages

| Page | What it covers |
| --- | --- |
| [Using Ledger](Using-Ledger.md) | All four pages, controls, and filters. |
| [Import and parsers](Import-and-Parsers.md) | PDF extraction, the parser contract, automatic matching, and validation. |
| [Data and storage](Data-and-Storage.md) | Browser storage, saved parser and import records, JSON export, and duplicate handling. |
| [Architecture](Architecture.md) | Source file map, app state, navigation, dependencies, and design decisions. |
| [Development and testing](Development-and-Testing.md) | Setup, npm commands, automated coverage, and troubleshooting. |
| [Test case matrix](../tests/README.md) | Inputs and expected outcomes for the existing automation. |

## Implemented so far

1. **PDF imports.** Supports PDF selection, drag-and-drop, and a review step before saving.
2. **Named imports.** Groups transactions by the matching parser and supports duplicate checks and JSON export.
3. **Repeatable verification.** Added Node parser tests and Playwright tests against a production build. Added `npm start` alongside `npm run dev`.
4. **Workspace views.** Statement imports, Expenses, Merchants, and Parser Library have separate views. Open the transaction archive from a parser's transaction-count link.
5. **Expense exploration.** Added live search, month/parser/merchant filters, date and amount sorting, and totals for the matching rows.
6. **Parser Library.** Save, edit, and copy parser functions. Ledger uses them to match uploaded statements automatically.

## Where the design came from

The sibling project `../Parser` is a standalone text-message parser. It established the pattern of recognizing a format, reviewing JSON, and retaining named JavaScript functions locally. Ledger applies the same pattern to text extracted from PDFs.

## Current boundary

- Each text-based statement layout needs a matching saved parser. Scanned and password-protected PDFs are unsupported.
- **Expenses** are recorded debits, and **Merchants** are groups of transaction descriptions. Ledger does not classify transfers, reconcile balances, subtract refunds from spending totals, or match aliases to a canonical merchant.
- Ledger provides a prompt for generating a parser from one statement PDF in Claude. You attach the PDF in Claude and paste the returned JavaScript into Ledger.
- The workspace lives in one browser origin. There is no backend, sign-in, sync, or restore flow. See [Data and storage](Data-and-Storage.md) for what is preserved.

When changing behaviour, update the relevant wiki page and the [test case matrix](../tests/README.md) alongside the code.
