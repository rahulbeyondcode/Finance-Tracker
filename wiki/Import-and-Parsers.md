# Import and parsers

[Wiki home](Home.md) · [Using Ledger](Using-Ledger.md) · [Data and storage](Data-and-Storage.md)

## Why the pipeline is split

[StatementImport.jsx](../src/StatementImport.jsx) handles file selection, preview, and save. [pdf.js](../src/pdf.js) reads PDF geometry, checks the saved functions for a match, and captures the original JSON output alongside the validated statement. [workspace.js](../src/workspace.js) stores the cumulative review and commits confirmed batches.

Each saved parser holds a name and JavaScript source. Ledger keeps the name of the parser used for the import on the transactions.

## PDF extraction

1. The form accepts one file with a `.pdf` extension or PDF MIME type and checks its size. PDF.js ultimately decides whether it is a readable PDF.
2. Preview loads the PDF module on demand. PDF.js runs with a bundled worker, and the document is opened with `isEvalSupported: false`. No issuer or AI service is called.
3. The browser reads the file into memory and computes a SHA-256 fingerprint of its bytes using Web Crypto. This requires a secure context such as localhost or HTTPS.
4. PDF.js extracts text from each page. The code keeps each nonblank text item's horizontal (`x`) and vertical (`y`) positions, applies Unicode NFKC normalization, and trims and collapses whitespace.
5. Items are sorted top to bottom, grouped into lines using a two-point vertical tolerance, then sorted left to right within a line. Preserving positions keeps a debit, credit, and balance in separate columns even when one of them is blank.
6. Each saved function receives the extracted pages. The PDF task is destroyed after reading, even when reading fails. Ledger keeps the filename and fingerprint in the parsed result; it does not retain the PDF in workspace storage.

The document input to the pure parser has this shape:

```text
pages[pageIndex][lineIndex] = [{ text: "Date", x: 52 }, { text: "Description", x: 126 }, ...]
```

The extraction objects also carry their `y` coordinate. The parser consumes the line order and `x` positions.

## Custom parser contract

Paste self-contained JavaScript defining `function parseStatement(pages) { ... }`. The input has the shape shown above, including `y` on each item. Save checks that the entry function exists; preview runs it on the PDF text and validates its output. Custom functions run in an isolated worker with no network access and a five-second execution limit.

Return `null` for an unrelated layout or return an array of transaction rows. To report issues or include statement metadata, return an object with these fields:

| Field | Expected value |
| --- | --- |
| `currency` | Optional three-letter uppercase currency code. Ledger defaults to `INR` when omitted. |
| `transactions` | An array of rows with `date` (`YYYY-MM-DD`), `description`, `direction` (`debit` or `credit`), and `amount` (an unsigned decimal string such as `"125.00"`). A row can also return `balance` as a signed or unsigned two-place decimal string, and `time` and `reference` as the printed text. Omit these fields when the statement does not provide them. |
| `issues` | Optional array of messages for incomplete or unreadable data. Any issue prevents saving the import. |
| `issuer`, `accountId`, `statementType`, `period` | Optional statement metadata. `accountId` is a stable string identifying the same account across statements from that issuer. Omit it when the account cannot be identified. `period`, when provided, has ISO `from` and `to` dates. |

Ledger also accepts saved statement parsers that use `DD-MM-YYYY`, `merchant`, and `transaction_type`. It preserves the original rows and treats their `12:00 am` placeholder as an assumed time.

Statements and helper JSON share date validation and default to INR. Reconciliation and enrichment compare normalized timestamps and exact amounts in minor units. The original fields stay available for review.

## Automatic matching

- A parser returns `null` for layouts it does not recognize. Use a distinctive issuer or statement heading along with the table structure to avoid matching unrelated statements.
- One valid match opens the preview directly. With multiple valid matches, choose which parser's results to preview.
- The preview shows any reported issues and complete rows. An import with issues or no rows cannot be saved.

## Errors and recovery

| Situation | Result |
| --- | --- |
| Missing file, invalid file type, oversized file, or dropping multiple PDFs | The form reports the problem before parsing. |
| No saved parser has a function | Add or edit a parser in Parser Library before starting preview. |
| Malformed or unreadable PDF | A general PDF-open error is shown. |
| Password-protected PDF | The app asks for an unlocked copy. It does not prompt for the password. |
| PDF with no selectable text | The app reports that scanned statements are not supported. There is no OCR. |
| Payment activity report | Convert it to the common helper JSON format and use the helper uploader. |
| Unrecognized layout | The app reports that no saved parser matched. |
| Recognized layout with reported issues | The review shows any readable rows and the issues; saving is disabled. |
| PDF already pending or saved | A pending PDF is left in the review. For a saved PDF, the app reviews the existing source rows as duplicates or restores. |
| Failed browser storage write | If the final save fails, the review remains available after reloading. |

## Adding parser support

- Test new layouts using synthetic or redacted PDFs. Cover correct dates and amounts, repeated page headers, and failure on unrelated or incomplete statements.
- **Parser Library** provides a Claude prompt with the input and output contract. The user attaches the example PDF in Claude and pastes the returned function into Ledger. Ledger makes no Claude API calls.
