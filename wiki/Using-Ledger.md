# Using Ledger

[Wiki home](Home.md)

## Navigation

| Page | Link fragment | Purpose |
| --- | --- | --- |
| Statement imports | `#import` or the root URL | Upload a statement PDF, let Ledger find a matching parser, preview the transactions, and save. The full transaction archive is on this page. |
| Expenses | `#expenses` | Review saved debit transactions and narrow them by search, month, parser, or merchant. |
| Merchants | `#merchants` | See expense counts and amounts grouped by the descriptions in the PDFs. |
| Parser Library | `#parsers` | Add, edit, view, and copy JavaScript parser functions. |

The application opens on Statement imports. `#transactions` links directly to the **Saved transactions** section of that page. Read [Development and testing](Development-and-Testing.md) for startup commands.

## Statement imports

1. Click **Choose PDF** or drop a single PDF into the upload area. The limit is 25 MiB, shown as **25 MB** in the form.
2. Click **Preview transactions**. Ledger checks the saved functions and shows the parser name when exactly one matches. Review the rows as a **Table** or as **JSON**.
3. Click **Save transactions**. The form clears the file and adds the rows to the archive.

**Back to import** closes the preview without saving. Changing the PDF clears the preview. If the parser library changes, preview again before saving. If some rows cannot be read, Ledger shows the readable rows and the reported issues, and disables saving.

### Saved transactions and JSON

- The archive contains all saved rows, including credits. **All parsers** shows everything; choosing a parser filters the table, JSON view, and download together.
- **Download JSON** writes `transactions.json` for the current archive selection. Each row identifies the source filename and parser. No PDF bytes are in the JSON.
- Downloads are available after saving, from the archive. The review step shows JSON for inspection before committing. The [JSON contract](Data-and-Storage.md#transaction-json) lists the exact fields.

## Expenses

This view lists saved **debits** across all parsers. The table shows the transaction date, description, signed amount, statement filename, and parser tag. It does not include credits, even when a credit is a refund. Those rows remain in the archive.

| Control | Behaviour |
| --- | --- |
| Search expenses | Matches a substring of the description, parser name, or filename. Case, leading/trailing whitespace, and repeated whitespace do not affect matching. |
| Month | Offers the months present in saved expenses, most recent first. The filter uses the transaction date, not the statement period or the date of import. |
| Parser | Shows expenses tagged with the selected saved parser. |
| Merchant | Filters by the same normalized description used on the Merchants page. |
| Sort by | Newest first (default), oldest first, highest amount, or lowest amount. Amount sorts use the debit magnitude; equal amounts are ordered newest first. |
| Reset | Clears search and filters and restores the default date sort. |

The filters can be combined. The result count and **Total spent** use only matching rows. If no rows match, Ledger displays an empty state and omits the total. The selectors draw their options from all saved debit rows, so you can keep a filter while changing another one. The month, parser, merchant and sort can be restored from the link or after a reload; the search box resets when you leave or reload the page.

Example link: `#expenses?month=2026-09&sort=highest`.

## Merchants

Ledger groups debit rows by their descriptions after trimming the text, collapsing extra spaces, normalizing Unicode, and ignoring case. Each group shows a display description, number of expenses, and total spent. A label such as **Electricity bill** is the description from the statement and may not be an actual merchant name.

Select a description to open Expenses filtered to that group. For example, **Fresh Market** opens `#expenses?merchant=fresh%20market`. You can combine that selection with a month or parser, or use **Show all expenses** to clear the filters.

## Parser Library

1. Click **Add parser**. To generate a new function, click **Copy Claude prompt**, then **Open Claude**.
2. Paste the prompt in Claude, attach one statement PDF, and send it. The PDF is the only example needed.
3. Paste the JavaScript Claude returns into **Parser function**, give the parser a name, and click **Save parser**. You can also paste a function you already have; see the [parser contract](Import-and-Parsers.md#custom-parser-contract).

- Preview the PDF in **Statement imports** to check the extracted rows and the automatic match.
- **View parser code** expands the source. **Copy code** copies the saved function to the clipboard.
- **Edit parser** lets you update the function or its name. Renaming updates the label on past imports. Code changes apply to future previews; existing transaction values are retained.
- The transaction-count link opens the archive filtered to that parser.
