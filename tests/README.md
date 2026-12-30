# Test cases

Run from the project root with Node.js 24:

```bash
npm ci
npx playwright install chromium
npm test
```

`npm run test:unit` runs the parser, reconciliation, enrichment and calendar tests with Node. `npm run test:e2e` builds the app and runs the browser tests against the Vite preview server on port 4174. Playwright starts the server and uses an isolated browser context for each test.

| Test case | Expected result |
| --- | --- |
| Read a synthetic PDF and a supported table spanning two pages | Extract every row with the correct date, description, debit or credit, amount and balance. Monetary values remain decimal strings. |
| Save a supplied JavaScript function, reload and import using it | The exact source is restored, the matching function reads the PDF, and saved debit rows can be filtered by parser name. |
| Copy the Claude prompt for one statement PDF, with clipboard access allowed or denied | The prompt contains Ledger's parser contract. If copying fails, Ledger reveals and selects the prompt for manual copying. |
| Save code without the required function, or run a parser that produces an invalid row | The parser or import is rejected with an error, respectively. |
| Run a parser that tries to make a network request or never returns | The request is blocked and a hung parser times out without saving an import. |
| Preview multiple statements, reload, then reject the batch | The previews accumulate and are restored after reload. Cancelling rejection retains the review; confirming clears it without touching saved statements. |
| Replace the account tag on selected parsed rows; download the helper sample and review a JSON upload | Only selected statement rows get the replacement tag. Invalid helper files never reach review. Cancelling retains no helpers. Confirming enables enrichment; duplicate uploads do not add records, account mismatches block saving until resolved, and statement results stay pending until save. |
| Edit a parser's name and function | The parser ID and past rows are preserved, the displayed name updates, and new previews use the edited function. Already staged rows retain the original parser output. |
| More than one saved function recognizes the same PDF | Only matching parsers are offered. The selected parser supplies the preview and saved rows. A single match opens the preview directly. |
| Create named parsers, reuse one for a different PDF, and reload | Each import keeps the correct parser tag, and all saved data is restored after reload. |
| Filter by parser, switch to JSON, and download | The downloaded JSON matches the filtered preview and contains a parser ID and name on every row. |
| Try an empty name, no file, a non-PDF, a file over 25 MB, or a multi-file drop | The app displays the relevant validation message and does not write data. |
| Supply a damaged, unsupported, or text-free PDF | The app explains the error without writing data. |
| Supply a password-protected PDF | The app asks for the password. Wrong passwords are not saved. A working one is saved and unlocks later PDFs. Cancelling saves nothing, and previewing asks again. |
| Supply an unreadable row, invalid statement period, or missing table | The parser identifies the problem. A partial preview cannot be saved. |
| Repeat an import with the same bytes, or reuse a parser name with different case, spacing or Unicode width | An identical PDF has no new records, regardless of filename or parser. Parser names remain unique. |
| Import different PDFs with overlapping rows, repeated debits, or different accounts | Every statement row is archived and the history keeps one record per matched occurrence. Ambiguous repeats block the batch until resolved. |
| Resolve an ambiguous overlap and then reload | The decision survives reload and each occurrence is linked at most once per statement. |
| Edit a preview row, unlock its statement facts, save the edit, and reload | The edited transaction and staged labels are restored. The original statement stays unchanged, and reimport still matches the original amount and date. |
| Edit a row before resolving an ambiguous overlap | The edit is retained but the row stays blocking until the match is resolved. |
| Delete an expense and reimport its statement | The archive and transaction ID are preserved and the review restores the deleted expense. |
| Stage the same PDF from two tabs using different parsers at the same time | One statement is added to the shared review. The other tab reports the duplicate. |
| Open the rejection dialog, then stage another statement from another tab | The stale confirmation fails and both statements remain pending. |
| Simulate a final save failure, reload, and retry | No statement is committed on failure. The review and raw parser output survive reload; retry saves the whole batch. |
| Drop a helper JSON or a backup, several files at once, or a file outside a drop zone | A single file is handled as if chosen with the button. Several files are refused. A missed drop does not leave the app. |
| Drop a PDF at a 320 px viewport width | The import works and the transaction table does not widen the page. |
| Import a PDF while monitoring network requests | Parsing makes no external requests and does not upload the PDF. |
| Open every page from the navigation | Each page has the correct heading and initial content, works at 320 px, and can be opened directly after reload. |
| Use the main pages with a touch viewport, long names, and a resize to tablet widths | Bottom navigation and primary controls are tappable. The parser editor, preview, export, expense filters and merchant drill-down fit at 320 px. Transactions stack on phones, take two or three lines on tablets, and return to columns when there is enough space. |
| Compare Expenses, Credits and the archive after importing statements | Expenses contains debits; Credits contains credits and has its own total. The archive still shows both directions. |
| Search and sort expenses | Search matches descriptions, parser names, and PDFs without case sensitivity. Date and amount sorts reorder the visible rows. |
| Combine month, tag, and merchant filters | Only matching expense rows count toward the total; the filters persist on reload and resetting shows all expenses. |
| Save a filter with and without dates, apply it, replace it, merge its merchant and delete it | One click restores every saved choice. Without saved dates, the dates on screen are kept. The filter survives reload, is shared with Credits and follows a merged merchant. |
| Combine date range, tag, parser, merchant familiarity, missing details and enrichment status filters | Each view lists only matching rows. Status changes are reflected immediately when the status filter is active. |
| Mark and reset enrichment for single rows and selections | Confirmation is required. Only the enrichment flag changes, and saved timestamps, titles and other details remain intact. |
| Follow new-row, matched-helper, conflict and saved-summary counts | Each summary link opens a new tab with the relevant subset. A saved link opens the correct debit or credit view. |
| Import the same merchant description with different capitalization or an exact alias | The transactions use one merchant identity, and its link filters the Expenses page. |
| Import a fuzzy merchant alias and confirm it, then reload | Save is blocked until confirmation. The decision survives reload, and the source alias stays with the transaction. |
| Merge more than one merchant into a primary | The wizard shows the resulting configuration and linked record count. Transaction fields and statement aliases survive, with future imports recognising the source names. |
| Open a saved parser and copy its function | The clipboard contains the exact saved code, and the parser's transaction link opens the filtered archive. |
| Download a backup and restore it in another browser profile | The whole workspace, including a pending review with edits and excluded rows, is identical after restoring. Cancelling changes nothing. |
| Restore an invalid file, or one chosen before another tab changed the workspace | The file is refused and the current workspace is unchanged. |
| Exclude unresolved rows, save, then import the PDF again | Excluded rows are not imported then or on the repeat, and saved transactions are unchanged. |
| Select expenses, then change labels, export or delete | Actions apply only to the selection. PDF and JSON exports contain the selected rows. |
| Create, assign, edit and delete categories and tags | Changes appear wherever the label is used. Deleting removes every assignment. |
| Edit parser tags, or delete a tag a parser uses | Saved and pending rows keep their tags. The tag cannot be deleted until no parser uses it. |
| Import statements for different accounts with saved tags | Parser tags are preselected, and saved tags can be reused. |
| Edit a merchant from the preview, or link a statement name to an existing one | The profile saves without saving the batch. Related rows update, and saved transactions do not move. A row filled in by merchant defaults stays yellow until its assumed time is confirmed. |
| Reuse a previous expense from a preview merchant | Title, description and labels are copied. The date, time and amount are not. |
| Change merchant defaults after saving transactions | Only new transactions use the new defaults. |
| Delete a parser and a merchant profile | Saved statement rows and expenses remain. |
| Delete all imported statements | Statements and transactions are removed. Parsers and merchant details remain. |
| Enter a time by keyboard | Focus moves between hour and minute, and incomplete or invalid times show an error. |
| Import a payment activity report | The app directs the user to the helper uploader and stages nothing. |

The tests use synthetic statements and controlled variants. Locked PDFs are generated during the test, apart from one encrypted fixture: a blank one-page PDF generated with `qpdf` and a test-only password. The tests do not send PDFs to Claude.
