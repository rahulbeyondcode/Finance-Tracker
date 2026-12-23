# Using Ledger

[Wiki home](Home.md)

## Navigation

| Page | Link fragment | Purpose |
| --- | --- | --- |
| Statement imports | `#import` or the root URL | Add PDFs to a single review, then save or reject the batch. |
| Expenses | `#expenses` | Review saved debit transactions and narrow them by search, month, parser, or merchant. |
| Credits | `#credits` | Review saved credit transactions separately, with their own filters and total. |
| Merchants | `#merchants` | See expense counts and amounts grouped by the descriptions in the PDFs. |
| Categories & Tags | `#labels` | Add, edit, and delete merchant categories and coloured tags. |
| Parser Library | `#parsers` | Add, edit, view, and copy JavaScript parser functions. |

The application opens on Statement imports. Read [Development and testing](Development-and-Testing.md) for startup commands.

On phones, the pages are available from the bottom navigation. Transaction and merchant rows stack into cards when space is tight. Use **Choose PDF** to open the phone's file picker.

## Statement imports

1. Click **Choose PDF** or drop a single PDF into the upload area. The limit is 25 MiB, shown as **25 MB** in the form.
2. Click **Preview transactions**. If multiple parsers match, choose one. In **Tag statement transactions**, all parser tags are already selected. The first tag is the account used for matching. Remove tags you don't need, search for saved tags, or add a new tag from the search menu. Select all rows to apply the same tags to every transaction in the statement. Keep at least one tag before clicking **Add to review**.
3. Repeat for any other statements you want to review together. The pending review remains available after a reload.
4. Use **Edit** on any preview row to change its time, title, description or labels. Date, amount, currency and direction are disabled until you select **Edit statement facts**. Corrections are stored on the transaction, with the original statement kept in the archive. An edit does not resolve any red conflict or fuzzy match.
5. Resolve red conflicts and fuzzy merchant matches. Missing titles or categories show a yellow warning and can still be saved. Description is optional. Saving a row edit accepts the time shown, including the default 12:00 AM.
6. Click **Save transactions** to commit the batch, or confirm **Reject import** to clear the pending review. Previously saved statements and merchant profiles are kept when you reject a batch.

Choosing another PDF keeps the existing preview rows. Reuploading an identical PDF reuses the original rows and can restore a deleted transaction without creating another statement entry. If some rows cannot be read, Ledger shows the readable rows and the reported issues, and disables saving the batch.

Click a count in the statement or enrichment summary to open its filtered rows in a new tab. Statement counts describe parsed rows; warning and enrichment counts can describe the same rows. **Review rows** and **Direction** let you filter the preview directly. Filters do not change the batch that **Save transactions** or **Reject import** acts on. After saving, the summary links open the affected expenses or credits.

Click a merchant in the preview to see its saved expenses. **Use this** opens the preview editor with the previous title, description, category, and tags, while keeping the current transaction’s date, time, and amount.

Use **Exclude row** to skip a transaction or timestamp update without resolving its matches. Excluded rows move to the bottom and are highlighted in red. Choose **Include row** to undo the exclusion before saving. Excluding a preview row leaves any already-saved transaction intact.

### Helper data

1. In **Import helper data**, click **Download sample** for the required JSON structure. Use **Choose JSON** to open a `.json` file up to 25 MB.
2. Review the validated rows and click **Add helpers** to retain them. Cancelling the review leaves the file unimported.
3. Click **Enrich Data** in the statement review. It is available once at least one helper has been added. Ledger finds candidates by exact date, amount, currency and direction, then compares merchant names when more than one match is plausible.
4. Open **Resolve helper match** on a red row. An unclear match or an account-tag mismatch needs your decision. Choose a helper or keep the current time.

Each row requires `date`, `time`, `spentFrom` (your funding account), `paidTo` (the merchant or other party), `amount` and `transaction_type` (`debit` or `credit`). For INR use a decimal string such as `"1249.24"` with no commas or currency prefix. For another currency, supply a `currency` field or prefix the amount (for example, `"USD 12.50"`). Helper imports never create transactions, and the records stay available after saving or rejecting a statement batch.

### Manage local data

Click **View saved helpers** below the helper upload, or **Manage local data** at the bottom of any page. Ledger saves this data in your current browser profile for this site address.

- In **Saved helper records**, open **View JSON** to inspect a row. Select individual rows or select all, then click **Delete selected helpers**. Saved transaction times stay in place. A pending enrichment review updates using its remaining helpers.
- In **Saved statement files**, use **View rows** or **Delete statement**. Deleting one file removes transactions supported only by that file; overlapping transactions backed by another saved statement stay.
- **Parser Library** can delete parser code and keep the statements it already read. **Merchants** can delete a profile and leave the transactions under their original statement merchant names. **Categories & Tags** can delete individual labels.
- **Expenses** removes selected transactions from spending views while keeping their statement evidence. **Reject import** discards the pending statement review.

## Saved transactions and JSON

- Open the transaction archive at `#transactions` or select a parser's transaction count in **Parser Library**.
- The archive contains all saved rows, including credits. **All parsers** shows everything; choosing a parser filters the table, JSON view, and download together.
- **Download JSON** writes `transactions.json` for the current archive selection. Each row identifies the source filename and parser. No PDF bytes are in the JSON.
- Downloads are available after saving, from the archive. The review step shows JSON for inspection before committing. The [JSON contract](Data-and-Storage.md#transaction-json) lists the exact fields.
- In **Statement imports → Manage saved statements**, select **Delete all imported statements** and confirm to clear the saved statements and transactions across all parsers. Saved parser functions and merchant details are kept.

## Expenses and credits

**Expenses** lists saved debits. **Credits** lists saved credits, including refunds. Each view calculates its own total. Expand a row to see its statement filename and parser.

Both views use the [reconciled history](Data-and-Storage.md#overlapping-statements). The archive keeps all source rows for each statement.

Click an expense row to see its labels, merchant details and original statement alias. **Edit expense** uses the same editable details and locked statement facts as the preview. Saving a manual edit marks the transaction enriched. The trash icon removes it from spending views while keeping the source row. Reimport the statement to restore the expense.

Displayed times use `hh:mm AM/PM`. Rupee amounts use Indian grouping, such as `Rs. 1,25,000.50`. Enter amounts without commas or a currency prefix when editing.

Use the checkboxes to select expenses. The top checkbox selects all visible results; click it again to clear the selection. Changing filters clears the selection. Bulk actions can delete the selected expenses, change their category, or add tags alongside their existing tags. To clear the category, choose **Unassign category** from the **Change category** dropdown and click **Apply**. To remove all tags from the selection, use **Unassign tags** inside **Assign tags**. **Advanced** downloads the selection as a PDF or copies it as JSON.

Click a row’s **Not enriched** badge to protect it from future automatic enrichment, or **Enriched** to make it eligible again. To set the status for multiple rows, select them and choose **Mark as enriched** or **Reset enrichment**. Confirming changes the status only. The timestamp and other fields remain as they were until a future enrichment run updates an eligible transaction.

| Control | Behaviour |
| --- | --- |
| Search expenses | Matches a substring of the description, parser name, or filename. Case, leading/trailing whitespace, and repeated whitespace do not affect matching. |
| Month | Offers the months present in saved expenses, most recent first. The filter uses the transaction date, not the statement period or the date of import. |
| Parser | Shows expenses tagged with the selected saved parser. |
| Merchant | Filters by the linked merchant identity. |
| Sort by | Newest first (default), oldest first, highest amount, or lowest amount. Amount sorts use the debit magnitude; equal amounts are ordered newest first. |
| More filters | Set an inclusive date range, filter by account or classification tag, select enriched or not enriched, find merchants with or without a nickname, or look for missing titles, descriptions, or categories. |
| Reset | Clears search and filters and restores the default date sort. |

Filters can be combined. The result count and total use only matching rows. If none match, Ledger omits the total. Filters are kept in the page link, so they survive a reload. The search box resets when you leave or reload the page.

Example link: `#expenses?month=2026-09&sort=highest`.

## Merchants

Ledger links imported transactions to a merchant. Exact matching uses the original name and aliases, ignoring case and extra spaces. A fuzzy suggestion appears as a blocking yellow row. Confirm it, select a different merchant, or create a new merchant.

Use the pencil icon to configure the nickname, default title and description, category, tags and custom fields. Type a merchant alias and press Enter to add it. A nickname immediately changes the displayed name on linked transactions. Defaults are copied to new transactions; changing a default does not rewrite historical transaction values.

In an import, open **Edit** on a transaction and choose **Edit merchant** to save the profile separately. New or eligible rows already in the preview pick up changed defaults immediately and keep their individual edits. The edit dialog lists missing details and points to the action for any unresolved match. The merchant profile remains saved if you reject the import. For an unrecognised statement name, choose **Link to an existing merchant** to remember it for future imports without moving saved transactions. If the name already belongs to a saved profile, use **Merge Merchants** to combine the profiles.

Use **Merge Merchants** to select one primary merchant, then select the others to merge into it. Configure and review the surviving merchant, aliases and counts before submitting. The merge relinks transactions and keeps their original statement aliases and transaction fields.

Select **View expenses** in an expanded merchant row to filter by its ID. You can combine that selection with a month or parser, or use **Show all expenses** to clear it.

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
