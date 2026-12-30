# Development and testing

[Wiki home](Home.md)

## Start the app

Use Node.js 24 and run these commands from the project folder:

```bash
npm ci
npm start
```

Open [http://localhost:5173](http://localhost:5173/) or the URL printed by Vite. Use the same origin each time when you want to see previously saved data. In this project `npm start` and `npm run dev` both run Vite in development mode.

| Command | What it does |
| --- | --- |
| `npm start` / `npm run dev` | Start the dev server, usually on port 5173. |
| `npm run build` | Create the production assets under `dist/`. |
| `npm run preview` | Serve the built app locally, default port 4173. Build first. |
| `npm run test:unit` | Run the Node.js tests under `tests/unit/`. |
| `npm run test:e2e` | Build and run Playwright against the production preview on `127.0.0.1:4174`. |
| `npm test` | Run both suites. |

## Cloud sync setup

Sync works on the Netlify site. `npm start` and `npm run preview` do not serve the sign-in or the function, so Ledger stays local there.

1. In the Netlify project, open **Identity** and select **Enable Identity**.
2. In **Identity > Registration > Registration preferences**, choose **Invite only**.
3. Deploy, then invite the user from **Identity > Users**. The email link opens Ledger to choose a password.

The function in `netlify/functions` is found without a configuration file, and Blobs needs no setup. Deploy previews use the same accounts and the same cloud data as the live site.

## Run the automation

After installing dependencies, install the Playwright browser once:

```bash
npx playwright install chromium
npm test
```

See the [test case matrix](../tests/README.md) for the expected behaviours. The suites contain 42 unit tests and 57 browser tests.

- [statementParser.test.js](../tests/unit/statementParser.test.js) tests the sample parser used as a fixture: multi-page tables, dates, periods, amounts and unreadable rows.
- [statementHistory.test.js](../tests/unit/statementHistory.test.js) tests reconciliation: overlapping periods, account separation, references, ambiguous rows and merchant aliases.
- [calendar.test.js](../tests/unit/calendar.test.js) tests month lengths, date order and the date range in the page address.
- [enrichment.test.js](../tests/unit/enrichment.test.js) tests helper validation, matching, conflicts, exclusions and protection of manual edits.
- [statement-import.spec.js](../tests/e2e/statement-import.spec.js) tests the app in a browser, including imports, review, every page, storage failures, several tabs, phone layouts, and backup and restore.
- Tests use a [synthetic statement](../tests/e2e/fixtures/statement.pdf), controlled variants, and a [test-only encrypted fixture](../tests/e2e/fixtures/protected.pdf.base64). The browser tests use an isolated origin and contexts, separate from the dev workspace.
- Playwright manages the preview server on port 4174 and retains traces for failures in `test-results/`. Traces can be opened with `npx playwright show-trace` followed by the trace file path.

For a focused rerun after building:

```bash
npx playwright test --grep "filters by calendar dates"
```

## Common issues

| Symptom | What to check |
| --- | --- |
| `npm error Missing script: "start"` | Confirm the terminal is in the project folder and `npm run` lists `start`. The current package defines both `start` and `dev`. |
| Vite reports another dev or preview process | A second command is unnecessary if the printed URL already works. To restart, stop the known existing server in its terminal with `Ctrl+C`, then run the command again. The Vite message includes the URL and process ID to identify it. |
| Test server cannot bind port 4174 | Check whether another test run or process is using the port. Playwright starts its own server and does not reuse an existing listener. Its `--bypass-lock` flag permits its separate-port preview alongside another preview of this project. |
| Browser executable is missing during tests | Run `npx playwright install chromium` with the installed Playwright version. |
| Preview is slow, or an expected parser is not offered | A parser may be hanging or failing. Its error is hidden when another parser matches; see [Matching a parser](Import-and-Parsers.md#matching-a-parser). |
| Import works on localhost but not on a plain HTTP LAN address | Use localhost or HTTPS. PDF fingerprinting depends on Web Crypto in a secure context. |
| Saved rows disappeared after opening a different URL | Compare scheme, hostname, port, and browser profile. The dev, preview, and test origins do not share `localStorage`. |
| No matching parser, no selectable text, or password error | Check the [import rules](Import-and-Parsers.md#errors-and-recovery) and the function saved in Parser Library. |
| Save reports unavailable or full storage | The last saved review remains available. Check browser storage settings or available capacity, then retry. Avoid clearing site data if you still need the earlier imports. |

## Change checklist

- **Parsing:** update the [parser contract](Import-and-Parsers.md#custom-parser-contract), the Claude prompt and the hint in Parser Library together. Test with a synthetic PDF.
- **Reconciliation or enrichment:** start with the unit tests, then add a browser test if the review changes.
- **Saved data:** review the [data contract](Data-and-Storage.md), the backup checks in [workspaceBackup.js](../src/workspaceBackup.js) and existing `ledger-workspace-v2` data.
- **Pages:** check navigation, reload, two open tabs and a 320 px width.
- **Documentation:** update this wiki, the [test case matrix](../tests/README.md) and the [implementation tracker](../FINANCIAL_TRACKER_TODO.md) with the change.
