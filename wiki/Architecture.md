# Architecture

[Wiki home](Home.md) · [Development and testing](Development-and-Testing.md)

## Stack and decisions

| Choice | Why |
| --- | --- |
| React, Vite and plain JavaScript modules | A small client-side app with one dev server and a static production build. |
| Lucide icons and one shared stylesheet | Consistent cards, forms and tables without a UI framework. |
| PDF.js in a local worker | Reads real PDF text and coordinates in the browser. The module loads on the first preview. |
| User-supplied JavaScript parsers in a sandbox | New statement layouts need no app release, and parser code cannot reach saved data or the network. |
| One persistent review before saving | Several statements can be checked together, survive a reload, and commit in one write. |
| Source rows kept apart from transactions | Overlaps and edits never destroy the original evidence, and a deleted transaction can be restored. |
| Nunito, bundled with the app | A rounded, friendly typeface that loads without contacting a font service. |
| Hash navigation | Pages, filters and summary links work without a router or server rewrites. |
| One JSON document in browser storage | Every page derives its view from the same records, and the app works without a connection. |
| Netlify Identity, one function and Blobs for sync | The whole document is copied as one file, so no database or data model is needed on the server. |
| jsPDF, loaded on demand | Exports selected transactions as a PDF. The browser draws the text on a canvas first, so any script it can display also appears in the export. |

Dependency ranges are in [package.json](../package.json), and [package-lock.json](../package-lock.json) defines the reproducible install.

## Data flow

```text
statement PDF
  -> pdf.js            fingerprint the file, extract positioned text
  -> customParser.js   run every saved parser in a sandbox, validate the output
  -> StatementTagging  choose the account tag and other tags
  -> workspace.js      add the statement to the pending review (persisted)
  -> statementHistory  match rows one-to-one with saved and pending rows
  -> merchantData      link each row to a merchant, or flag it
  -> enrichment        optional: add times from helper records
  -> save              commit source rows and transactions in one write
```

The review is recalculated from the saved workspace each time. `pendingImport` stores its inputs: the parsed statements, tags, edits, exclusions, decisions and enrichment run. Row outcomes and warnings are not stored.

## Source map

### App shell and shared logic

| File | Responsibility |
| --- | --- |
| [index.html](../index.html), [main.jsx](../src/main.jsx) | HTML entry and React root in `StrictMode`. |
| [App.jsx](../src/App.jsx) | Navigation, routes, page titles, focus, workspace state and refresh from other tabs. |
| [workspace.js](../src/workspace.js) | All storage reads and writes, and the rules for each change to saved data. |
| [transactionData.js](../src/transactionData.js) | Dates, times, money, totals, merchant keys and groups, review warnings and summary-link encoding. |
| [Mascot.jsx](../src/Mascot.jsx) | The furry Labrador puppy, drawn as SVG from generated fur shapes, in nine poses. See [Puppy poses](#puppy-poses). |
| [styles.css](../src/styles.css) | All styling, including the colour tokens, phone layouts, focus states and reduced motion. See [Visual design](#visual-design). |

### Import and review

| File | Responsibility |
| --- | --- |
| [StatementImport.jsx](../src/StatementImport.jsx) | The import page: file choice, preview, review filters, and save or reject. |
| [pdf.js](../src/pdf.js) | PDF reading, SHA-256 fingerprint, line grouping, payment-report detection and parser matching. |
| [customParser.js](../src/customParser.js), [parserSandbox.html](../src/parserSandbox.html), [parserWorker.js](../src/parserWorker.js) | Sandboxed parser execution, timeout and output validation. |
| [StatementTagging.jsx](../src/StatementTagging.jsx) | Tag dialog shown before a statement joins the review. |
| [statementHistory.js](../src/statementHistory.js) | Source rows, account identity, one-to-one reconciliation and transaction history. |
| [StatementConflict.jsx](../src/StatementConflict.jsx) | Dialog for an unclear or conflicting overlap. |
| [MerchantMatch.jsx](../src/MerchantMatch.jsx) | Dialog for a suggested or conflicting merchant. |
| [ImportSummary.jsx](../src/ImportSummary.jsx) | Review and post-save counts, with links to the matching rows. |
| [MerchantExpenseHistory.jsx](../src/MerchantExpenseHistory.jsx) | Previous expenses for a merchant, with **Use this**. |

### Helper data

| File | Responsibility |
| --- | --- |
| [helperData.js](../src/helperData.js) | Helper JSON validation, normalisation and duplicate handling. |
| [HelperUpload.jsx](../src/HelperUpload.jsx), [HelperReview.jsx](../src/HelperReview.jsx) | File choice, sample download and the review table. |
| [enrichment.js](../src/enrichment.js) | Matching helper times to transactions, merchant defaults and preview edits. |
| [useFileDrop.js](../src/useFileDrop.js) | Shared drag-and-drop for the statement, helper and backup uploads. Files dropped elsewhere on those pages are ignored. |
| [HelperConflict.jsx](../src/HelperConflict.jsx) | Dialog for choosing between helper records. |

### Transactions, merchants and labels

| File | Responsibility |
| --- | --- |
| [Spending.jsx](../src/Spending.jsx) | The Expenses and Credits pages: search, filters, sorting and totals. |
| [SavedFilters.jsx](../src/SavedFilters.jsx), [savedFilters.js](../src/savedFilters.js) | Saving, applying and deleting named filters on Expenses and Credits. |
| [DateRangeCalendar.jsx](../src/DateRangeCalendar.jsx), [calendar.js](../src/calendar.js) | The Expenses and Credits calendar, its month and year picker, and the date range in the page address. Missing or invalid dates mean the current month. |
| [Analytics.jsx](../src/Analytics.jsx), [AnalyticsCharts.jsx](../src/AnalyticsCharts.jsx), [analytics.js](../src/analytics.js) | The Analytics page, its charts, and every calculation behind it. |
| [ExpenseBulkActions.jsx](../src/ExpenseBulkActions.jsx), [expenseExport.js](../src/expenseExport.js) | Row selection, bulk changes, and PDF and JSON export. |
| [Transactions.jsx](../src/Transactions.jsx) | The shared transaction table, row states, table/JSON switch and transaction archive. |
| [TransactionEditor.jsx](../src/TransactionEditor.jsx), [transactionEdit.js](../src/transactionEdit.js), [TimePicker.jsx](../src/TimePicker.jsx) | Editing a transaction or preview row, including locked statement facts and time entry. |
| [Disclosure.jsx](../src/Disclosure.jsx) | Shared arrow and slide for every section that opens and closes. |
| [Merchants.jsx](../src/Merchants.jsx), [MerchantDetails.jsx](../src/MerchantDetails.jsx) | Merchant directory, expanded details and row actions. |
| [MerchantEditor.jsx](../src/MerchantEditor.jsx), [MerchantProfileFields.jsx](../src/MerchantProfileFields.jsx) | Merchant profile form, also used by the merge wizard. |
| [MergeMerchants.jsx](../src/MergeMerchants.jsx) | Three-step merge wizard. |
| [merchantData.js](../src/merchantData.js) | Aliases, defaults, and exact and similar-name matching. |
| [Labels.jsx](../src/Labels.jsx) | Categories & Tags page, tag pills and the searchable picker used across the app. |
| [ConfirmDelete.jsx](../src/ConfirmDelete.jsx) | Shared confirmation dialog, used for more than deletion. |

### Parsers, local data and backups

| File | Responsibility |
| --- | --- |
| [ParserLibrary.jsx](../src/ParserLibrary.jsx) | Parser list, form, tags, code viewing and copying. |
| [claudeParserPrompt.js](../src/claudeParserPrompt.js) | The prompt copied from the add-parser form. |
| [LocalData.jsx](../src/LocalData.jsx) | Saved helper records and statement files. |
| [WorkspaceBackup.jsx](../src/WorkspaceBackup.jsx), [workspaceBackup.js](../src/workspaceBackup.js) | The Backups tabs, backup download, validation, preview and restore. |

### Cloud sync

| File | Responsibility |
| --- | --- |
| [CloudSync.jsx](../src/CloudSync.jsx) | Sync timing, the banner, the status badge and the sign-in page. |
| [cloudSync.js](../src/cloudSync.js) | Session, transfer, and comparing this device with the cloud. |
| [workspace.mjs](../netlify/functions/workspace.mjs) | `GET` and `PUT` on `/api/workspace`. Confirms the signed-in user with Identity, then reads or writes that user's file. |

### Build and tests

| File | Responsibility |
| --- | --- |
| [vite.config.js](../vite.config.js), [playwright.config.js](../playwright.config.js) | Build configuration and the isolated browser-test server. |
| [tests/](../tests/README.md) | Unit tests, browser tests and synthetic fixtures. |

## Routes

| Route | Page | Parameters |
| --- | --- | --- |
| `#import` | Statement imports. Also used for an empty or unknown route. | `review`, `direction`, `batch`, `run`, `section` |
| `#expenses`, `#credits` | Expenses and Credits | `from` with `through`, or `dates=all`; `parser`, `merchant`, `sort`, `tag` (repeated for each one), `enrichment`, `familiarity`, `missing`, `selection`, `result` |
| `#analytics` | Analytics | `view`, `period` (`YYYY-MM`, `3m`, `6m`, `12m`, `fy-YYYY` or `all`), `account`, `currency` |
| `#merchants` | Merchants | None |
| `#merge-merchants` | Merge wizard | None |
| `#labels` | Categories & Tags | None |
| `#parsers` | Parser Library | None |
| `#export-workspace` | Backups: **Save a backup** tab | None |
| `#import-workspace` | Backups: **Restore a backup** tab | None |
| `#transactions` | Transaction archive | `parser`, `statement` |
| `#sync` | Cloud sync. Invite and password reset emails also lead here. | None |
| `#local-data` | Local data | `section=helpers` adds a link back to the import page |

- Filter changes replace the current URL, so they survive a reload without filling the browser history.
- `batch` and `run` tie a summary link to one review and one enrichment run. If either has changed, the page says the summary is unavailable instead of showing different rows.
- `selection` holds the transaction IDs from a post-save summary in a compact encoding.
- A filter whose value no longer exists stays selected. Parsers and tags are shown as unavailable; a merchant shows its ID.

## State

- `App` holds one copy of the workspace. Each change goes through `workspace.js`, which reads the latest saved data, applies the change, writes it back and returns the new workspace.
- A `storage` event reloads the workspace when another tab changes it. Most changes made from out-of-date data are refused; see [Data and storage](Data-and-Storage.md#changes-from-more-than-one-tab).
- `StatementImport` stays mounted while you visit other pages, so a chosen file or running preview is kept. Restoring a backup or loading a newer cloud copy resets it. Other pages reset their unsaved form state when you leave.
- If the saved data cannot be read, the app shows an error and leaves the stored data untouched.

## Layout and accessibility

- On phones the navigation becomes a fixed bottom bar with shorter labels, and controls grow for touch.
- Tables follow the width of their container, not the screen. Up to 620 px every row is a stacked card. From 620 to 900 px, expense, credit and review rows take two or three lines and the saved helper table uses tighter columns. Wider than that, the full table shows. All of them keep table roles and headings for screen readers.
- Up to 700 px wide, Expenses and Credits fold every filter except search behind a **Filters** button that shows how many are active. The list then starts sooner. The banner's **Import a statement** link is hidden because the bottom bar already has it, and import summaries hide results that are zero.
- Content is at most 1,390 px wide, or 1,680 px on screens of 1,800 px and wider. `--content-width` and `--page-gutter` keep the top bar in line with it.
- The page has a skip link. Changing page moves focus to the main content, or to the transaction section for the archive. The review, parser choice, parser form and editing dialogs focus their headings.
- Label suggestions open above dialogs and stay within the visible screen.

## Visual design

Ledger looks cute first: a lavender base, baby pink accents, rounded shapes and a Labrador puppy mascot. The owner chose this direction over a conventional finance dashboard.

- **Tokens:** shared colours, corner sizes and shadows are variables at the top of [styles.css](../src/styles.css). Use them before adding a new colour.
- **Lavender is for actions:** primary buttons, links, selected items and focus outlines.
- **Pink is decoration:** helper and merchant panels, icons and the sync status badge. The enrichment button is the one pink action.
- **Pink never means a problem.** Errors use a warmer red. Review rows keep their own colours: green for ready, yellow for needs attention, red for a conflict, and rose with a dark edge for excluded. Every state also has text.
- **The puppy’s look is final.** The owner approved its face, fur, light slim ears, closed mouth and lavender collar with a pink heart. New poses must be the same puppy; only the happy pose shows its tongue.
- **Mascot:** it is decorative and hidden from screen readers, so the text beside it must carry the meaning. It moves gently, and only when the system allows motion. The brand mark always stays still.
- **Tag colours belong to the user** and are not part of the theme.

### Puppy poses

Each pose has one job and follows what is on the page, never a timer. Nothing is slowed down to show one.

| Pose | Meaning | Where |
| --- | --- | --- |
| `awake` | Welcome | Page banner, brand mark, and the upload box while no PDF is chosen |
| `reading` | A PDF is chosen or being read | Upload box, beside the file name |
| `happy` | An import was saved, a helper file received, or a backup restored | Upload box, until another file is chosen or the page is reloaded; **Restore a backup** tab after a restore; helper upload box while its file is reviewed and after it is added |
| `asleep` | Nothing here yet | Empty Expenses, Credits, Merchants, Parser Library and transaction lists |
| `confused` | Filters or search match nothing | Expenses, Credits, the import review, and the archive filtered to a parser without rows |
| `saving` | Data goes into the chest | **Save a backup** tab |
| `guarding` | The chest is locked and safe | **Save a backup** tab, after a download starts |
| `restoring` | Data comes back out of the chest | **Restore a backup** tab |
| `timing` | Waiting for a helper file, which adds transaction times | Helper upload box |

While a file is dragged over an upload box, its puppy hops, wags and smiles with a closed mouth. It eases back to normal if the file leaves. This is the `--excite` value in [styles.css](../src/styles.css), not a pose, and it does not run once the box holds a file. With reduced motion, only the eyes change.

Keep the puppy out of review tables, editors, delete confirmations and error messages, where the user needs to concentrate on their money.
