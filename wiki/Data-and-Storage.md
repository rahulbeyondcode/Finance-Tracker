# Data and storage

[Wiki home](Home.md) · [Import and parsers](Import-and-Parsers.md)

## Where data lives

[workspace.js](../src/workspace.js) keeps everything in one JSON document in `localStorage`, under `ledger-workspace-v2`. PDFs and their extracted text are not stored.

- Data belongs to one browser profile and one address. `http://localhost:5173`, `http://127.0.0.1:5173` and `http://localhost:4173` are three separate workspaces.
- Clearing site data deletes it. Turn on [cloud sync](#cloud-sync) or [download a backup](Using-Ledger.md#backups) now and then.
- If the document cannot be read, Ledger shows an error and does not overwrite it.
- Data from the earlier `v1` format is not read or converted.

## Records

| Record | Fields | Notes |
| --- | --- | --- |
| Workspace | `parsers`, `imports`, `transactionHistory`, `merchants`, `categories`, `tags`, `helpers`, `parserTagVersion`, optional `pendingImport`, optional `analytics`, optional `statementPasswords`, optional `savedFilters` | `parserTagVersion: 1` marks that parsers have editable tags. `v2` data without it is converted when loaded and stored with the next change. |
| Analytics choices | `countedTransfers`, `leftOutTagIds` | Own transfers you chose to count, as pairs of transaction IDs, and tags left out of Analytics totals. |
| Statement passwords | List of text | Passwords that have opened a locked PDF, newest first, without duplicates. Stored as plain text, and included in cloud sync and backups. Ledger has no page to view or edit them. |
| Saved filter | `id`, `name`, `search`, `params`, `dates` | `params` and `dates` use the page address format. `dates` is `null` when the dates were not saved, and empty for the current month. Names have 1–60 characters and are unique ignoring case. |
| Parser | `id`, `name`, `code`, `tagIds` | Names have 1–60 characters and are unique ignoring case, width and outer spaces. At least one tag is required. |
| Import | `id`, `parserId`, `sourceParserName`, `importedAt`, `sourceFile`, `fingerprint`, `currency`, `transactions`, `originalParsedData`, `rowTags`, `defaultTagIds`; optional `issuer`, `accountId`, `statementType`, `period`, `excludedRowIndexes`, `reconciliationDecisions`, `merchantDecisions` | A saved statement, newest first. |
| Statement row | `date`, `description`, `amount`, `direction`, `balance`, optional `time`, `reference` | Identified by statement ID and position. A missing balance is `null`. |
| Row tags | `accountTag`, `tagIds` | The account tag is stored by name because it is part of matching. `tagIds` holds only the extra tags that are not statement defaults. [Renaming a tag](Using-Ledger.md#categories--tags) does not change it. |
| Transaction | `id`, `sourceIds`, `merchantId`, `title`, `description`, `categoryId`, `tagIds`, `time`, `timeSource`, `enriched`; optional `helperIds`, `corrections`, `deleted` | One real payment, linked to one or more statement rows. |
| Merchant | `id`, `name`, `nickname`, `aliases`, `defaultTitle`, `defaultDescription`, `categoryId`, `tagIds`, `fields` | `name` comes from the statement and does not change. Custom fields hold a `name` and `value`. |
| Category, tag | `id`, `title`; `id`, `name`, `color` | Referred to by ID. New tags start as `#6043cd`. |
| Helper | `id`, `source.file`, `originalParsedData`, `date`, `time`, `spentFrom`, `merchantAlias`, `amount`, `currency`, `direction` | `amount` is in paise. The original row is kept. |

### Pending review

`pendingImport` stores the one open review:

| Field | Purpose |
| --- | --- |
| `batchId` | Identifies the review, so old summary links cannot open a different one. |
| `revision` | Changes with every review action, and with other changes that can affect the review, such as merchant edits and deletions. Guards against out-of-date tabs. |
| `statements` | New statements in full, or `{ id, fingerprint, replay: true }` for one that is already saved. |
| `decisions`, `merchantDecisions` | Your choices for overlaps and merchants, by row. |
| `excludedRowKeys` | Rows left out of the import. |
| `edits` | Row edits, stored as differences so that later merchant defaults still apply to untouched fields. |
| `labels` | Categories and tags created in the review but not yet saved. |
| `enrichment` | Run ID, how many helper records it covers, and choices between helpers. |

## Statement rows and transactions

A **statement row** is evidence and is not rewritten by edits. A **transaction** is what Expenses and Credits show.

- Date, amount, currency and direction come from the transaction's first source row. Approved changes are stored in `corrections` and affect only what is displayed; matching keeps using the original values.
- `timeSource` is `actual` when the time came from a statement, a helper or an edit. Otherwise it is `assumed`, with 12:00 AM.
- `enriched` protects a transaction from later enrichment runs. Editing it, or changing its category or tags in bulk, sets it to `true`. **Mark as enriched** and **Reset enrichment** change nothing else.
- Changing merchant defaults does not change saved transactions, except that a later enrichment run can apply them to ones that are not enriched.

## Money, dates and times

- Amounts are text with two decimals and are totalled with `BigInt`, never floating-point numbers. Totals are kept separate for each currency.
- INR is shown as `Rs. 1,25,000.50`.
- Dates are stored as `YYYY-MM-DD` and formatted in UTC, so the day never shifts.
- Times are shown as `hh:mm AM/PM`. Seconds are kept if the time is not changed.

## Duplicate handling

| Case | Result |
| --- | --- |
| Same PDF, any filename or parser | Its stored rows are reused. No second archive entry is made. |
| Different PDFs covering the same payment | Both rows are archived and linked to one transaction. See [Reconciliation](Import-and-Parsers.md#reconciliation). |
| Same PDF after deleting a transaction | The transaction is restored on save. |
| Same PDF with rows excluded earlier | The excluded rows stay out and are not shown. To bring one back, delete that statement and import the PDF again. |
| PDF whose rows were all excluded | The statement is not saved, so it counts as new next time. |
| Helper record already saved | Skipped. |

## What deleting does

| Action | Removed | Kept |
| --- | --- | --- |
| Delete an expense or credit | It disappears from Expenses or Credits (marked `deleted`). | The statement row. Import the PDF again to restore it. |
| Delete one statement | Its rows, transactions found only in it, and any part of the pending review that depends on them. | Transactions backed by another statement. |
| Delete all imported statements | All statements and transactions. | Parsers, merchants, labels, helpers and the pending review. |
| Delete helper records | The records and their links. | Saved transaction times. The pending review updates. |
| Delete a parser | The function. | Its tags, statements and transactions, which show the original parser name. |
| Delete a merchant | The profile. | Its transactions, which show their statement names and are grouped as **Unassigned** in the Merchant filter. |
| Delete a category or tag | The label and its use on merchants and saved transactions. For tags, also its use in statements and the pending review. | The transactions and merchants. A tag used by a parser cannot be deleted until it is removed from that parser. |
| Reject an import | The pending review, including edits and new labels. | Everything saved, including merchant profiles edited from the review. |

## Changes from more than one tab

- Every write reads the latest saved data first. Web Locks run writes one at a time where the browser supports them.
- These are refused with a message if the data changed since you opened them: review actions, saving or rejecting an import, editing a transaction, merchant, parser or label, merging, and deleting a parser or merchant.
- Bulk label changes are refused only if a selected transaction no longer exists. Deletions, enrichment status changes and label deletions apply to the latest data without that check.
- Saving an import commits its rows, transactions, merchants and labels in one write, so it either fully succeeds or leaves the review as it was.

## Cloud sync

After you sign in, the same JSON document is also kept in Netlify Blobs, as one gzip file per account. It is not end-to-end encrypted: anyone with access to the Netlify project can read it. Only the latest copy is kept.

| When | What happens |
| --- | --- |
| Ledger loads | It checks the cloud version and downloads the file only if it is newer. |
| 5 minutes after the first unsynced change | It uploads. Undoing the change stops the timer, and the next change starts a new 5 minutes. |
| The tab is hidden | It uploads straight away, only if something changed. |
| **Sync now** | It uploads straight away. |

- `ledger-cloud-sync-v1` in `localStorage` holds the account ID, the cloud version and a SHA-256 hash of the data last synced. Data with a different hash is unsynced.
- An upload names the version it is based on, and is refused if the cloud has a newer one. If both copies changed, Ledger asks which to keep. It does not merge them.
- An upload cut short by closing the browser is not lost. The change is still on that device and uploads the next time Ledger opens there.
- An open tab does not look for changes from other devices until it is reloaded.

## Backup file

**Backups** downloads `ledger-backup-YYYY-MM-DD.json`. The date is in UTC.

```json
{
  "format": "ledger-workspace-backup",
  "version": 1,
  "exportedAt": "2026-12-26T10:30:00.000Z",
  "workspace": {}
}
```

- `workspace` is the full document described above, including parser code, helper records and the pending review. Original PDFs are not included.
- The file is not encrypted.
- Restoring **replaces** the workspace; it does not merge.
- The file is checked first: format, version, the shape of every record, and the links from transactions to statement rows and merchants. A file that fails changes nothing. Links to categories and tags are not checked.
- If the workspace changes after you choose the file, the restore is refused and you choose the file again.

When the saved shape changes, update the checks in [workspaceBackup.js](../src/workspaceBackup.js) and decide whether `version` must change.

## Transaction JSON

The archive's **Download JSON** writes `transactions.json`, a flat array of statement rows:

```json
[
  {
    "date": "2026-09-05",
    "description": "Fresh Market",
    "amount": "1250.00",
    "direction": "debit",
    "balance": "63750.00",
    "currency": "INR",
    "parserId": "86ea4fc2-fa9c-4a5b-879f-fdec72cd3f10",
    "parserName": "Main bank",
    "sourceFile": "statement.pdf"
  }
]
```

`time` and `reference` appear when the statement has them. Excluded rows are left out.

**Copy JSON format** on Expenses and Credits copies the selected transactions instead. Those also include the transaction ID, merchant, title, category, tags, time details and the parser's original output.

Neither export can be restored. Only a backup file can.
