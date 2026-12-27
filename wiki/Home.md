# Ledger wiki

Ledger is a personal finance app that runs in the browser. It turns bank and card statement PDFs into reviewed, labelled transactions, without sending the PDFs anywhere. Signing in is optional and syncs the saved data between devices. It is built for one user in Kerala, India, so amounts are in rupees with Indian digit grouping and dates follow Indian formats.

## Reference pages

| Page | What it covers |
| --- | --- |
| [Using Ledger](Using-Ledger.md) | Every page, control and filter, from first import to backup. |
| [Import and parsers](Import-and-Parsers.md) | PDF reading, the parser contract, matching, reconciliation, helper data and enrichment. |
| [Data and storage](Data-and-Storage.md) | Saved records, JSON exports, the backup file, duplicate handling and deletion rules. |
| [Architecture](Architecture.md) | Technology choices, source file map, routes and state. |
| [Development and testing](Development-and-Testing.md) | Setup, commands, automated tests and troubleshooting. |
| [Test case matrix](../tests/README.md) | Scenarios covered by the automated tests. |

Two project documents sit beside the wiki:

- [Developer handoff](../FINANCIAL_TRACKER_HANDOFF.md): the agreed requirements and acceptance scenarios.
- [Implementation tracker](../FINANCIAL_TRACKER_TODO.md): progress by priority, decisions and verification results.

The handoff records what was agreed; the wiki describes what the code does. Later decisions that settle or replace points in the handoff:

| Topic | Decision |
| --- | --- |
| Merchant edits during an import | Editing or linking a merchant from the review saves it immediately, and it stays whether the import is saved or rejected. New merchants found by the import are added only when it is saved. |
| Assumed time | It keeps a review row yellow until you save an edit or a helper supplies the time. Merchant defaults do not confirm it. See [the reasoning](Using-Ledger.md#why-an-assumed-time-is-yellow). |
| Deleting a merchant | Its transactions are kept and become unassigned. |

## Implemented so far

| Area | What works |
| --- | --- |
| Statement imports | Several PDFs collect in one review that survives a reload. Tag rows, edit them, exclude them, resolve conflicts, then save or reject the whole batch. |
| Reconciliation | Overlapping statements produce one transaction per real payment. Ambiguous or conflicting matches block saving until you decide. |
| Helper data and enrichment | A JSON file in a common format, prepared from any source, adds real times to statement transactions. It never creates transactions. |
| Expenses and Credits | Separate views with search, filters, sorting, totals, editing, bulk actions, and PDF or JSON export. |
| Analytics | Totals, trends, repeating payments and statement gaps, with card bills and own transfers left out. |
| Merchants | Stable merchant profiles with nicknames, aliases, defaults and custom fields. Similar names are suggested, and profiles can be merged. |
| Categories & Tags | One category and any number of coloured tags per transaction. |
| Parser Library | Add, edit, tag, copy and delete parser functions, with a ready-made Claude prompt for writing one. |
| Local data | Inspect and delete individual helper records and statements. |
| Backups | Download the whole workspace as one file and restore it in any browser. |
| Cloud sync | Sign in to keep one copy of the workspace in the cloud and continue on another device. |

## Principles

- **Statements are the source of truth.** Every transaction traces back to a statement row. Helper data and edits add detail without rewriting the original row.
- **Nothing is saved silently.** Imports stay in review until you save, and conflicts need an explicit choice.
- **Data stays on this device unless you sign in.** [Cloud sync](Data-and-Storage.md#cloud-sync) then stores the workspace in the owner's Netlify project. PDFs are never uploaded. The Claude prompt workflow also involves another service, and you start that yourself.
- **Money is exact.** Amounts are stored as decimal text and totalled as whole paise.

## Current limits

- Each statement layout needs a matching saved parser. Scanned and password-protected PDFs are not supported.
- Transfers between your own accounts are left out only in Analytics. They still count in the Expenses and Credits totals. Refunds appear in Credits and are not subtracted from spending.
- Printed balances are kept as evidence for matching. Ledger does not check that a statement adds up.
- INR is the default everywhere. Other currency codes are accepted and totalled separately, but amounts always use two decimal places.
- Without cloud sync, data lives in one browser profile at one address. Use [Backups](Using-Ledger.md#backups) to move or protect it.
- Cloud sync keeps only the latest copy and does not merge changes from two devices.
- Sharing household expenses is outside this app.

## Background

The idea of recognising a format, reviewing the JSON and keeping named JavaScript parsers came from an earlier text-message parser. That project is not part of this repository.

When behaviour changes, update the relevant wiki page and the [test case matrix](../tests/README.md) with the code.
