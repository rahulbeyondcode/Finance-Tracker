# Data and storage

[Wiki home](Home.md) · [Import and parsers](Import-and-Parsers.md)

## What is saved and why

[workspace.js](../src/workspace.js) stores the workspace as one JSON document in `localStorage` under `ledger-statement-workspace-v1`. This is enough to restore an import on reload without a server or account. The submitted PDF and extracted raw text are not part of the stored record.

| Record | Fields | Purpose |
| --- | --- | --- |
| Workspace | `parsers`, `imports`, `merchantDetails` | Holds parser functions, statements, and optional merchant details in one document. An unused workspace starts with two empty arrays. |
| Parser | `id`, `name`, `code` | A UUID, the display name, and the saved JavaScript source. Older built-in entries only have an `engineId` and keep their saved transactions; edit one to supply a function for future imports. |
| Import | `id`, `parserId`, `importedAt`, `issuer`, `accountId`, `statementType`, `currency`, `period`, `sourceFile`, `fingerprint`, `transactions` | A UUID, the saved parser's UUID, a UTC timestamp, statement metadata (including an optional account ID), the original filename, SHA-256, and every extracted row. Latest saved imports are placed first. |
| Period | `from`, `to` | Start and end as `YYYY-MM-DD`, inclusive. |
| Stored transaction | `date`, `description`, `amount`, `direction`, `balance`, `time`, `reference` | The statement's values, with ISO date, `debit` or `credit` direction, and two-place decimal strings without grouping separators. Missing balance is stored as `null`; time and reference are optional text fields. |
| Merchant details | `title`, `nickname`, `categoryId`, `tagIds`, `fields` | Keyed by the normalized statement description. Custom fields contain a `name` and `value`. These display details are stored separately from the statement rows. |
| Categories and tags | Category `id`, `title`; tag `id`, `name`, `color` | Merchants and expenses refer to these lists by ID. Deleting an entry removes its assignments. |
| Expense assignments | `categoryId`, `tagIds` | Stored by expense identity, separately from the imported statement rows. New expenses copy the merchant's defaults at save time. Existing workspaces keep the category and tags their expenses last displayed when moved to separate assignments. |

Parser names and IDs are joined onto rows when the app builds its tagged transaction view. Editing a parser keeps its UUID and transaction history. Renaming updates the displayed label without rewriting saved rows. Expense and merchant pages are computed from these tagged rows. Totals use whole minor units (`BigInt`) to avoid floating-point rounding and are kept separate by currency.

## Transaction JSON

The preview and export expose a flat array. Example for one saved row:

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

The example UUID is illustrative. Both previewed and saved rows include the matched parser's ID and include `time` and `reference` when the parser supplies them. An export omits internal row keys, import metadata, and validation issues. It is a transaction export rather than a full workspace backup.

Do not convert monetary strings to floating-point values in storage or the export. The UI formats the values for display with `Intl` and adds a minus sign for debits or plus for credits. ISO dates are interpreted in UTC for display to keep the calendar day consistent across time zones.

## Confirmation, duplicate handling, and retries

1. Preview constructs an in-memory statement. It does not write any parser or transaction.
2. Save reads the latest stored workspace. If the eligible parser list changed since preview, the PDF must be previewed again. Parser names are normalized and compared case-insensitively; Unicode width differences and surrounding spaces do not make a name unique. Saving an edit checks that its original version has not changed in another tab.
3. The PDF's fingerprint must be unique across the workspace, regardless of filename or parser. Preview checks it before running parsers, and Save checks it again against the latest stored imports.
4. When available, the Web Locks API serializes parser and import saves using the workspace storage key. Browsers without Web Locks use a direct write without the same cross-tab serialization.
5. A failed write does not publish a new workspace to the UI. The current preview remains available for retry. Browser `storage` events refresh other open tabs on the same origin after a successful write.

## Overlapping statements

Different PDFs retain every parsed row in storage, preview, the archive, and JSON exports. **Expenses** and **Merchants** count an overlap once only when the account ID matches within the same issuer (or the same parser if the issuer is missing), either a transaction time or reference is present, and every saved transaction field and currency match exactly. Each occurrence within a statement is matched one-to-one across statements. Rows without enough identifying data remain visible, including older rows whose parser did not capture those fields.

Deleting an expense or merchant records its exclusion from the relevant view without changing imported rows. Expense exclusions use the matching occurrence when available, so an overlapping statement does not restore an excluded expense.

## Lifespan and browser origin

- Data stays with the browser profile and origin (scheme, host, and port). `http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost:4173`, and the test origin are separate workspaces.
- Refreshing restores confirmed saves. Clearing site data, switching profiles, or changing the origin can leave the current page without the earlier data. There is no cross-device sync.
- If the saved JSON cannot be read, Ledger displays a workspace error and uses an empty view. Save re-reads storage and reports the error instead of silently overwriting the invalid JSON. The loader checks the top-level collections; it does not perform a full schema validation or migration.
- The transaction archive can delete all imported statements after confirmation. It keeps parser functions and merchant details. Clearing site data removes all saved records for that origin.
