# Data and storage

[Wiki home](Home.md) · [Import and parsers](Import-and-Parsers.md)

## What is saved and why

[workspace.js](../src/workspace.js) stores the workspace as one JSON document in `localStorage` under `ledger-statement-workspace-v1`. This is enough to restore an import on reload without a server or account. The submitted PDF and extracted raw text are not part of the stored record.

| Record | Fields | Purpose |
| --- | --- | --- |
| Workspace | `parsers`, `imports` | Holds both collections in one write. An unused workspace starts with two empty arrays. |
| Parser | `id`, `name`, `code` | A UUID, the display name, and the saved JavaScript source. Older built-in entries only have an `engineId` and keep their saved transactions; edit one to supply a function for future imports. |
| Import | `id`, `parserId`, `importedAt`, `issuer`, `statementType`, `currency`, `period`, `sourceFile`, `fingerprint`, `transactions` | A UUID, the saved parser's UUID, a UTC timestamp, statement metadata, the original filename, SHA-256, and the extracted rows. Latest saved imports are placed first. |
| Period | `from`, `to` | Start and end as `YYYY-MM-DD`, inclusive. |
| Stored transaction | `date`, `description`, `amount`, `direction`, `balance` | The statement's values, with ISO date, `debit` or `credit` direction, and two-place decimal strings without grouping separators. A custom parser can omit the balance, which is stored as `null`. |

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

The example UUID is illustrative. Both previewed and saved rows include the matched parser's ID. An export omits internal row keys, import metadata, and validation issues. It is a transaction export rather than a full workspace backup.

Do not convert monetary strings to floating-point values in storage or the export. The UI formats the values for display with `Intl` and adds a minus sign for debits or plus for credits. ISO dates are interpreted in UTC for display to keep the calendar day consistent across time zones.

## Confirmation, duplicate handling, and retries

1. Preview constructs an in-memory statement. It does not write any parser or transaction.
2. Save reads the latest stored workspace. If the eligible parser list changed since preview, the PDF must be previewed again. Parser names are normalized and compared case-insensitively; Unicode width differences and surrounding spaces do not make a name unique. Saving an edit checks that its original version has not changed in another tab.
3. The exact PDF is identified by its hash. The uniqueness rule is **`parserId` plus fingerprint**: renaming a file does not bypass the check for the same parser, but different parser IDs can each import the same file. This is not transaction-level matching and does not detect overlapping statements or PDFs whose bytes differ.
4. When available, the Web Locks API serializes parser and import saves using the workspace storage key. Browsers without Web Locks use a direct write without the same cross-tab serialization.
5. A failed write does not publish a new workspace to the UI. The current preview remains available for retry. Browser `storage` events refresh other open tabs on the same origin after a successful write.

## Lifespan and browser origin

- Data stays with the browser profile and origin (scheme, host, and port). `http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost:4173`, and the test origin are separate workspaces.
- Refreshing restores confirmed saves. Clearing site data, switching profiles, or changing the origin can leave the current page without the earlier data. There is no cross-device sync.
- If the saved JSON cannot be read, Ledger displays a workspace error and uses an empty view. Save re-reads storage and reports the error instead of silently overwriting the invalid JSON. The loader checks the top-level collections; it does not perform a full schema validation or migration.
- Parser Library lets you edit parsers. The app does not provide a delete action. Clearing site data removes all saved records for that origin.
