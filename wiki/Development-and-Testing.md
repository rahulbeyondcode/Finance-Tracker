# Development and testing

[Wiki home](Home.md)

## Start the app

Use Node.js 24 and run these commands from `Finance_Tracking`:

```bash
npm ci
npm start
```

Open [http://localhost:5173](http://localhost:5173/) or the URL printed by Vite. Use the same origin each time when you want to see previously saved data. In this project `npm start` and `npm run dev` both run Vite in development mode. The original workstation's `s` and `d` aliases are shell shortcuts, not project commands.

| Command | What it does |
| --- | --- |
| `npm start` / `npm run dev` | Start the dev server, usually on port 5173. |
| `npm run build` | Create the production assets under `dist/`. |
| `npm run preview` | Serve the built app locally, default port 4173. Build first. |
| `npm run test:unit` | Run the Node.js tests under `tests/unit/`. |
| `npm run test:e2e` | Build and run Playwright against the production preview on `127.0.0.1:4174`. |
| `npm test` | Run both suites. |

## Run the automation

After installing dependencies, install the Playwright browser once:

```bash
npx playwright install chromium
npm test
```

See the [test case matrix](../tests/README.md) for the expected behaviours.

- [Parser tests](../tests/unit/statementParser.test.js) pass positioned text to the test fixture parser. They check multi-page layouts, calendar dates, period boundaries, debit and credit amounts, malformed rows, missing tables, and empty statements.
- [Playwright tests](../tests/e2e/statement-import.spec.js) cover Parser Library changes and automatic matching, imports, exact JSON, duplicate detection, partial or unreadable PDFs, local-only parsing, storage failures and retries, concurrent tabs, navigation, and the expense and merchant views.
- Tests use a [synthetic statement](../tests/e2e/fixtures/statement.pdf), controlled variants, and a [test-only encrypted fixture](../tests/e2e/fixtures/protected.pdf.base64). The browser tests use an isolated origin and contexts, separate from the dev workspace.
- Playwright manages the preview server on port 4174 and retains traces for failures in `test-results/`. Traces can be opened with `npx playwright show-trace` followed by the trace file path.

For a focused rerun after building:

```bash
npx playwright test --grep "filters by transaction month"
```

## Common issues

| Symptom | What to check |
| --- | --- |
| `npm error Missing script: "start"` | Confirm the terminal is in `Finance_Tracking` and `npm run` lists `start`. The current package defines both `start` and `dev`. |
| Vite reports another dev or preview process | A second command is unnecessary if the printed URL already works. To restart, stop the known existing server in its terminal with `Ctrl+C`, then run the command again. The Vite message includes the URL and process ID to identify it. |
| Test server cannot bind port 4174 | Check whether another test run or process is using the port. Playwright starts its own server and does not reuse an existing listener. Its `--bypass-lock` flag permits its separate-port preview alongside another preview of this project. |
| Browser executable is missing during tests | Run `npx playwright install chromium` with the installed Playwright version. |
| Import works on localhost but not on a plain HTTP LAN address | Use localhost or HTTPS. PDF fingerprinting depends on Web Crypto in a secure context. |
| Saved rows disappeared after opening a different URL | Compare scheme, hostname, port, and browser profile. The dev, preview, and test origins do not share `localStorage`. |
| No matching parser, no selectable text, or password error | Check the [import rules](Import-and-Parsers.md#errors-and-recovery) and the function saved in Parser Library. |
| Save reports unavailable or full storage | The preview remains open. Check browser storage settings or available capacity, then retry. Avoid clearing site data if you still need the earlier imports. |

## Change checklist

- For parsing changes, start with the parser tests and a synthetic PDF test covering the full import.
- For changes to the saved shape, review the [data contract](Data-and-Storage.md) and existing `v1` records before changing fields or IDs.
- For page changes, verify navigation, reload behaviour and mobile layout in Playwright. Update this wiki and the test case matrix when user-facing behaviour changes.
