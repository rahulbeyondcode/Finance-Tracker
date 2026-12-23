# Data and storage

[Wiki home](Home.md) · [Import and parsers](Import-and-Parsers.md)

## What is saved and why

[workspace.js](../src/workspace.js) stores the workspace as one JSON document in `localStorage` under `ledger-workspace-v2`. This restores the review on reload. The submitted PDF and extracted raw text are not stored.

| Record | Fields | Purpose |
| --- | --- | --- |
| Workspace | `parsers`, `imports`, `transactionHistory`, `pendingImport`, `merchants`, `categories`, `tags`, `helpers` | The local workspace, including the pending review and retained helper data. |
| Parser | `id`, `name`, `code` | A UUID, display name and saved JavaScript source. |
| Import | `id`, `parserId`, `importedAt`, `issuer`, `accountId`, `statementType`, `currency`, `period`, `sourceFile`, `fingerprint`, `transactions`, `rowTags`, `sourceParserName`, `originalParsedData` | Statement metadata, validated rows, per-row account and label tags, and the parser’s original JSON output and name. Latest saved imports are placed first. |
| Pending import | `batchId`, `revision`, `statements`, `decisions`, `merchantDecisions`, `enrichment`, `edits`, `labels` | One cumulative review, including the helper snapshot count, edits, labels created during review and row-level decisions. Its batch ID scopes summary links; its revision guards writes against changes made in another tab. |
| Period | `from`, `to` | Start and end as `YYYY-MM-DD`, inclusive. |
| Statement row | `date`, `description`, `amount`, `direction`, `balance`, `time`, `reference` | The validated source occurrence. Its identity is the statement ID and row position. Dates are ISO dates; amounts use two-place decimal strings without grouping separators. Missing balance is stored as `null`; time and reference are optional. |
| Reconciled transaction | `id`, `sourceIds`, `merchantId`, `title`, `description`, `categoryId`, `tagIds`, `time`, `timeSource`, `enriched`, optional `deleted`, `helperIds` and `corrections` | The first source supplies the original facts, funding tag and alias. Approved date, amount, currency and direction corrections only affect the displayed transaction. Linked helper IDs prevent reuse, and assumed midnight is not matching evidence. |
| Helper | `id`, `source.file`, `originalParsedData`, normalized matching fields | A validated JSON row retained after confirmation in the helper review. Unmatched records stay available; uploading helpers does not create financial transactions. |
| Merchant | `id`, `name`, `nickname`, `aliases`, `defaultTitle`, `defaultDescription`, `categoryId`, `tagIds`, `fields` | A stable identity with a statement-derived original name. Aliases are strings and custom fields hold a `name` and `value`. |
| Categories and tags | Category `id`, `title`; tag `id`, `name`, `color` | Merchants and expenses refer to these lists by ID. Deleting an entry removes its assignments. |

Parser names and IDs are joined onto rows for display. Editing a parser keeps its UUID and transaction history. Renaming updates the displayed label without rewriting saved rows. Expenses and Merchants use reconciled debits; Credits uses reconciled credits. Totals use whole minor units (`BigInt`) to avoid floating-point rounding and are kept separate by currency. Manually marking or resetting enrichment changes only `enriched`; it keeps the stored time, time source and other details.

## Transaction JSON

The archive export exposes a flat array. Example for one saved statement row:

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

The example UUID is illustrative. Preview JSON also includes the review outcome, normalized time, time source, original merchant alias and funding label. Selected expense exports include the stable transaction ID and original parser data. Neither export is a full workspace backup.

Do not convert monetary strings to floating-point values in storage or the export. The UI formats the values for display with `Intl` and adds a minus sign for debits or plus for credits. ISO dates are interpreted in UTC for display to keep the calendar day consistent across time zones.

## Confirmation, duplicate handling, and retries

1. Preview validates the selected parser and reconciles the results against pending and saved transactions. The committed archive and history stay unchanged. Later parser edits do not rewrite staged results.
2. Save checks the review revision, parser issues and unresolved conflicts, then commits the history and source records and clears the review in one write. Reject checks the revision and clears only the pending review.
3. Reuploading an identical PDF reuses the known source rows, regardless of filename or current parser code. It does not add a second archive entry. A row linked to a deleted transaction can restore it.
4. When available, the Web Locks API serializes workspace changes. Browsers without Web Locks use a direct write without the same cross-tab serialization.
5. A failed final save leaves the already-persisted review available for retry, including after a reload. Browser `storage` events refresh other open tabs on the same origin after a successful write.

## Overlapping statements

Different PDFs retain every parsed row in the archive. The history pairs occurrences one-to-one using the funding account, exact date, direction, currency, exact amount and normalized merchant text. The account is scoped by issuer when a stable account ID is available, or by parser otherwise; a parsed funding label further distinguishes accounts. An actual time or reference is stronger evidence. Competing matches and conflicting facts linked by a reference are shown for review before saving.

Merchant aliases can establish the merchant match for overlap checks. A fuzzy suggestion does not establish identity until confirmed. Merchant merges update `merchantId` on linked records and preserve their original source and transaction-specific fields.

## Lifespan and browser origin

- Data stays with the browser profile and origin (scheme, host, and port). `http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost:4173`, and the test origin are separate workspaces.
- Refreshing restores confirmed saves. Clearing site data, switching profiles, or changing the origin can leave the current page without the earlier data. There is no cross-device sync.
- If the saved JSON cannot be read, Ledger displays a workspace error instead of overwriting it. Clearing browser storage starts a fresh workspace.
- **Manage local data** lists saved helper rows and statements and links to the other data pages. Deleting a helper removes its matching links and updates the pending review without changing saved transaction times. Deleting one statement removes its source rows; transactions still backed by other saved rows are kept.
- Deleting a parser keeps its past rows and their original parser name. Deleting a merchant profile leaves its saved transactions unassigned. The transaction archive can still delete all saved statements after confirmation. Clearing site data removes all saved records for that origin.
