# Architecture

[Wiki home](Home.md) · [Development and testing](Development-and-Testing.md)

## Stack and decisions

| Choice | Why |
| --- | --- |
| React, Vite, and JavaScript modules | A small client-side app with one dev server and a static production build. React holds form and view state. |
| Lucide icons and shared CSS | A consistent sidebar, cards, form controls, and tables without a UI framework. |
| PDF.js in a local worker | Read real PDF text and coordinates in the browser. The heavyweight PDF module loads on first preview, and the worker is bundled by Vite. |
| Named JavaScript parsers | A saved name identifies its JavaScript function. Imports require one saved function to recognize the PDF. |
| A confirmation step before saving | Allows review of the original parser tag, dates, and amounts before committing data. Partial imports are rejected. |
| Native hash navigation | Makes the four views and deep links work without a routing dependency or server-side URL rewrites. |
| Browser storage and derived views | Avoids a backend and keeps the archive, expenses, and merchants based on the same saved records. |

Dependency ranges are in [package.json](../package.json); [package-lock.json](../package-lock.json) defines the reproducible install. Node's built-in test runner and Playwright are used for verification.

## Source map

| File | Responsibility |
| --- | --- |
| [index.html](../index.html), [src/main.jsx](../src/main.jsx) | Vite HTML entry and React root, with `StrictMode` and the shared stylesheet. |
| [src/App.jsx](../src/App.jsx) | Sidebar, page header, hash routes, document titles and focus, saved workspace state, and cross-tab refresh. |
| [src/StatementImport.jsx](../src/StatementImport.jsx) | File controls, the shared statement review, save and reject actions, and parser issues. |
| [src/pdf.js](../src/pdf.js) | PDF.js setup, secure-context check, SHA-256, text positioning and grouping, and automatic parser matching. |
| [src/workspace.js](../src/workspace.js) | Storage loading and saving, parser name and import duplicate checks, and tagged transaction rows. |
| [src/statementHistory.js](../src/statementHistory.js) | Normalized source occurrences, stable transaction history and one-to-one review matching. |
| [src/merchantData.js](../src/merchantData.js) | Merchant defaults, normalized aliases, and exact and fuzzy merchant matching. |
| [src/MergeMerchants.jsx](../src/MergeMerchants.jsx) | Primary and source merchant selection, with live configuration review before merging. |
| [src/Transactions.jsx](../src/Transactions.jsx) | Shared transaction table, saved transaction archive with a parser filter, table/JSON switch, and JSON file download. |
| [src/Spending.jsx](../src/Spending.jsx) | Expense selection, search, month/parser/merchant filters, sorting, summaries, and merchant directory. |
| [src/transactionData.js](../src/transactionData.js) | Date and money formatting, exact amount comparisons and totals, and normalized merchant grouping. |
| [src/ParserLibrary.jsx](../src/ParserLibrary.jsx) | Parser list, add and edit forms, source viewing and copying, and filtered archive links. |
| [src/customParser.js](../src/customParser.js), [src/parserSandbox.html](../src/parserSandbox.html), [src/parserWorker.js](../src/parserWorker.js) | Custom source validation and execution in an isolated worker, with a timeout and output validation. |
| [src/styles.css](../src/styles.css) | Responsive layouts, bottom navigation on phones, width-aware table layouts, empty/error/success states, focus styles, and reduced-motion styling. |
| [vite.config.js](../vite.config.js), [playwright.config.js](../playwright.config.js), [tests/README.md](../tests/README.md) | Build configuration, isolated browser test server, and test cases. |

## State and navigation

```text
PDF file
  -> the PDF adapter reads positioned text with PDF.js and hashes the bytes with Web Crypto
  -> use the single matching function's results, or let the user choose among matches
  -> persist the shared review and reconcile it against saved transactions
  -> resolve any conflicting matches
  -> explicit save commits source rows and reconciled transactions together
  -> archive shows the source rows; Expenses and Credits show reconciled transactions by direction
```

- `App` listens to `hashchange` and `storage`. The current route selects the page and updates the active link, breadcrumb and title. The archive route scrolls to and focuses the transaction section.
- `StatementImport` stays mounted during in-app navigation so the file picker and in-flight work are retained. The staged review is stored in the workspace and survives a reload. Staging, saving and rejecting hand the updated workspace back to `App`.
- Saved parser links use `#transactions?parser=<id>`. The archive opens with that parser selected; its local filter can then be changed without editing the URL.
- Expense controls use `#expenses?month=YYYY-MM&parser=<id>&merchant=<merchant-id>&sort=<order>`. The sort keys are `newest`, `oldest`, `highest`, and `lowest`; no sort parameter uses newest first. `replaceState` updates the current URL without creating a history entry for each selection.
- Merchant groups and expense filters use the linked merchant ID. The list is sorted by nickname or original name. Group membership and spending totals are recalculated from saved debits.
- The sidebar includes a skip link and current-page indication. The parser editor and import preview bring their headings into view and move keyboard focus there. On phones the navigation links move to a fixed bottom bar with safe-area padding and space below the content. Form controls and actions grow for touch.
- Container queries reflow populated transaction and merchant tables into stacked rows when the table area is narrow. The markup retains table roles and hidden column headings for assistive technology; the inline labels are visual only. The JSON preview wraps on phones.
