# Using Ledger

[Wiki home](Home.md)

## Navigation

| Page | Link fragment | Purpose |
| --- | --- | --- |
| Statement imports | `#import` or the root URL | Upload a statement PDF, preview the transactions, then save or discard the import. |
| Expenses | `#expenses` | Review saved debit transactions and narrow them by search, month, parser, or merchant. |
| Merchants | `#merchants` | See expense counts and amounts grouped by the descriptions in the PDFs. |
| Categories & Tags | `#labels` | Add, edit, and delete merchant categories and coloured tags. |
| Parser Library | `#parsers` | Add, edit, view, and copy JavaScript parser functions. |

The application opens on Statement imports. Read [Development and testing](Development-and-Testing.md) for startup commands.

On phones, the pages are available from the bottom navigation. Transaction and merchant rows stack into cards when space is tight. Use **Choose PDF** to open the phone's file picker.

## Statement imports

1. Click **Choose PDF** or drop a single PDF into the upload area. The limit is 25 MiB, shown as **25 MB** in the form.
2. Click **Preview transactions**. One match opens the preview directly. If multiple parsers match, choose one to see its results. Review the rows as a **Table** or as **JSON**.
3. Click **Save transactions** to add the rows to the archive, or **Discard import** to clear the PDF and preview without saving.

Changing the PDF clears the preview. The same PDF cannot be saved twice, even if renamed or imported with a different parser. If the parser library changes, preview again before saving. If some rows cannot be read, Ledger shows the readable rows and the reported issues, and disables saving.

## Saved transactions and JSON

- Open the transaction archive at `#transactions` or select a parser's transaction count in **Parser Library**.
- The archive contains all saved rows, including credits. **All parsers** shows everything; choosing a parser filters the table, JSON view, and download together.
- **Download JSON** writes `transactions.json` for the current archive selection. Each row identifies the source filename and parser. No PDF bytes are in the JSON.
- Downloads are available after saving, from the archive. The review step shows JSON for inspection before committing. The [JSON contract](Data-and-Storage.md#transaction-json) lists the exact fields.
- In **Statement imports → Manage saved statements**, select **Delete all imported statements** and confirm to clear the saved statements and transactions across all parsers. Saved parser functions and merchant details are kept.

## Expenses

This view lists saved **debits** across all parsers. The table shows the transaction date, merchant or description, and signed amount, plus transaction time and reference when available. Expand a row to see its statement filename and parser. Credits remain in the archive.

Expenses and Merchants count [exact overlaps](Data-and-Storage.md#overlapping-statements) once. The preview and archive keep all rows from each statement.

Click an expense row to see its category and tags alongside the merchant's title, nickname, and custom fields. In **Edit expense**, category and tag changes apply only to that expense. Title, nickname, and custom field edits are still shared merchant details. The table shows the nickname when set, and the expanded row keeps the original statement description visible if it differs. The trash icon removes the expense from spending views after confirmation and keeps the imported row in the archive.

Use the checkboxes to select expenses. The top checkbox selects all visible results; click it again to clear the selection. Changing filters clears the selection. Bulk actions can delete the selected expenses, change their category, or add tags alongside their existing tags. To clear the category, choose **Unassign category** from the **Change category** dropdown and click **Apply**. To remove all tags from the selection, use **Unassign tags** inside **Assign tags**. **Advanced** downloads the selection as a PDF or copies it as JSON.

| Control | Behaviour |
| --- | --- |
| Search expenses | Matches a substring of the description, parser name, or filename. Case, leading/trailing whitespace, and repeated whitespace do not affect matching. |
| Month | Offers the months present in saved expenses, most recent first. The filter uses the transaction date, not the statement period or the date of import. |
| Parser | Shows expenses tagged with the selected saved parser. |
| Merchant | Filters by the same normalized description used on the Merchants page. |
| Sort by | Newest first (default), oldest first, highest amount, or lowest amount. Amount sorts use the debit magnitude; equal amounts are ordered newest first. |
| Reset | Clears search and filters and restores the default date sort. |

The filters can be combined. The result count and **Total spent** use only matching rows. If no rows match, Ledger displays an empty state and omits the total. The selectors draw their options from the expenses before filters are applied, so you can keep a filter while changing another one. The month, parser, merchant and sort can be restored from the link or after a reload; the search box resets when you leave or reload the page.

Example link: `#expenses?month=2026-09&sort=highest`.

## Merchants

Ledger groups debit rows by their descriptions after trimming the text, collapsing extra spaces, normalizing Unicode, and ignoring case. Each group shows a display description, number of expenses, and total spent. A label such as **Electricity bill** is the description from the statement and may not be an actual merchant name.

Click a merchant row to see its details. The pencil icon opens a modal where you can update the title, add an optional nickname, choose one category and multiple tags, and add or remove named custom fields. Type in **Category** or **Tags** to search. **Add** appears if no entry matches. Use the **×** inside either field to clear the category or remove a selected tag. Tags added from the merchant form use the default colour; change it in **Categories & Tags**. If present, the nickname is the displayed merchant name. Edits do not change the original statement description or move transactions between groups. The trash icon deletes the merchant's saved details and hides it from the directory after confirmation; its expenses and statements remain.

Merchant categories and tags are copied to new expenses when a statement is saved. Changing the defaults later leaves existing expenses unchanged, even if they appear again in an overlapping statement.

Select **View expenses** in an expanded row to open Expenses filtered to that group. For example, the **Fresh Market** group opens `#expenses?merchant=fresh%20market`. You can combine that selection with a month or parser, or use **Show all expenses** to clear the filters.

## Categories & Tags

Categories have a title. Tags have a name and colour and appear as pills in merchant details. Renaming an entry updates it wherever it is used. Deleting an entry requires confirmation and removes it from every merchant that uses it.

## Parser Library

1. Click **Add parser**. To generate a new function, click **Copy Claude prompt**, then **Open Claude**.
2. Paste the prompt in Claude, attach one statement PDF, and send it. The PDF is the only example needed.
3. Paste the JavaScript Claude returns into **Parser function**, give the parser a name, and click **Save parser**. You can also paste a function you already have; see the [parser contract](Import-and-Parsers.md#custom-parser-contract).

- Preview the PDF in **Statement imports** to check the extracted rows and the automatic match.
- **View parser code** expands the source. **Copy code** copies the saved function to the clipboard.
- **Edit parser** lets you update the function or its name. Renaming updates the label on past imports. Code changes apply to future previews; existing transaction values are retained.
- The transaction-count link opens the archive filtered to that parser.
