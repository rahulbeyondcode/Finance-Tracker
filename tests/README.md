# Statement import test cases

Run from the project root with Node.js 24:

```bash
npm ci
npx playwright install chromium
npm test
```

`npm run test:unit` runs the parser tests with Node. `npm run test:e2e` builds the app and runs the browser tests against the Vite preview server on port 4174. Playwright starts the server and uses an isolated browser context for each test.

| Test case | Expected result |
| --- | --- |
| Read a synthetic PDF and a supported table spanning two pages | Extract every row with the correct date, description, debit or credit, amount and balance. Monetary values remain decimal strings. |
| Save a supplied JavaScript function, reload and import using it | The exact source is restored, the matching function reads the PDF, and saved debit rows can be filtered by parser name. |
| Copy the Claude prompt for one statement PDF, with clipboard access allowed or denied | The prompt contains Ledger's parser contract. If copying fails, Ledger reveals and selects the prompt for manual copying. |
| Save code without the required function, or run a parser that produces an invalid row | The parser or import is rejected with an error, respectively. |
| Run a parser that tries to make a network request or never returns | The request is blocked and a hung parser times out without saving an import. |
| Preview and discard an import, or change the PDF | No transaction is persisted. Discarding clears the file and returns focus to the preview button. Changing the file clears the old preview. |
| Edit a parser's name and function | The parser ID and past rows are preserved, the displayed name updates, and new previews use the edited function. An existing preview must be rerun before it can be saved. |
| More than one saved function recognizes the same PDF | Only matching parsers are offered. The selected parser supplies the preview and saved rows. A single match opens the preview directly. |
| Load a retired built-in entry with saved transactions | Past rows stay visible, and a replacement function can be saved under the existing ID. |
| Create named parsers, reuse one for a different PDF, and reload | Each import keeps the correct parser tag, and all saved data is restored after reload. |
| Filter by parser, switch to JSON, and download | The downloaded JSON matches the filtered preview and contains a parser ID and name on every row. |
| Try an empty name, no file, a non-PDF, a file over 25 MB, or a multi-file drop | The app displays the relevant validation message and does not write data. |
| Supply a damaged, unsupported, password-protected, or text-free PDF | The app explains the error without writing data. |
| Supply an unreadable row, invalid statement period, or missing table | The parser identifies the problem. A partial preview cannot be saved. |
| Repeat an import with the same bytes, or reuse a parser name with different case, spacing or Unicode width | The duplicate is rejected without adding rows or parsers. The PDF check applies across all parsers. |
| Import different PDFs with overlapping rows, repeated debits, or different accounts | Every statement row is saved. Expenses and Merchants count only proven exact overlaps once, with repeated rows matched one-to-one. |
| Save the same PDF from two tabs using different parsers at the same time | One import is persisted. The other tab reports the duplicate. |
| Simulate a browser storage failure and retry | The preview remains available and the retry saves one complete import. |
| Drop a PDF at a 320 px viewport width | The import works and the transaction table does not widen the page. |
| Import a PDF while monitoring network requests | Parsing makes no external requests and does not upload the PDF. |
| Open Expenses, Merchants, Statement imports, and Parser Library from the navigation | Each page has the correct heading and initial content, works at 320 px, and can be opened directly after reload. |
| Use all four pages with a touch viewport, long names, and a resize to tablet widths | Bottom navigation and primary controls are tappable. The parser editor, preview, export, expense filters and merchant drill-down fit at 320 px. Transactions stack on phones and return to columns when there is enough space. |
| Look at Expenses after importing two statements | All debit rows appear with their parser tags and the correct total. Credits stay in the statement archive. |
| Search and sort expenses | Search matches descriptions, parser names, and PDFs without case sensitivity. Date and amount sorts reorder the visible rows. |
| Combine month, parser, and merchant filters | Only matching expense rows count toward the total; the filters persist on reload and resetting shows all expenses. |
| Import the same merchant description with different capitalization | The merchant appears once with summed expenses, and its link filters the Expenses page. |
| Open a saved parser and copy its function | The clipboard contains the exact saved code, and the parser's transaction link opens the filtered archive. |

The tests use synthetic statements and controlled variants. The encrypted fixture is a blank one-page PDF generated with `qpdf` and a test-only password. The tests do not send PDFs to Claude.
