# Using Ledger

[Wiki home](Home.md)

## Pages

| Page | Link | Purpose |
| --- | --- | --- |
| Statement imports | `#import`, the start page | Add PDFs and helper data to one review, then save or reject it. |
| Expenses | `#expenses` | Money out. |
| Credits | `#credits` | Money in, including refunds. |
| Analytics | `#analytics` | Where the money goes, what repeats and what changed. |
| Merchants | `#merchants` | Merchant profiles, defaults and totals. |
| Categories & Tags | `#labels` | Manage labels. |
| Parsers | `#parsers` | The Parser Library: functions that read your statements. |
| Backups | `#export-workspace` | Save or restore everything in Ledger. |

These pages open from within the others:

| Page | Link | Open it from |
| --- | --- | --- |
| Transaction archive | `#transactions` | **Manage saved statements** on Statement imports, or a parser's transaction count |
| Local data | `#local-data` | **Manage local data** at the bottom of every page |
| Merge Merchants | `#merge-merchants` | **Merge Merchants** on the Merchants page, once there are two |
| Cloud sync | `#sync` | The status badge at the top of every page: **On this device**, **Synced** or **Not synced** |
| Restore a backup | `#import-workspace` | The **Restore a backup** tab on Backups |

On phones the main pages are in a bar at the bottom, **Backups** is an icon at the top, tables become stacked rows, and the Expenses and Credits filters open from a **Filters** button beside the search box. The number on it shows how many filters are active.

## First use

1. [Add a parser](#parser-library) for your bank's statement.
2. Import a statement PDF and check the preview.
3. Save it, then browse Expenses and Credits.
4. [Download a backup](#backups).

## Statement imports

1. Choose or drop one PDF, up to 25 MB, and click **Preview transactions**. If several parsers match, choose one. If the PDF is locked, Ledger tries the passwords that worked before and asks only if none do. A password that works is saved for next time.
2. In **Tag statement transactions**, keep or change the tags. The first tag is the account, so use the same one each time for that account. To tag only some rows, select them, change the tags and click **Apply tags**.
3. Click **Add to review**. Repeat for more PDFs; they collect in the same review.
4. Resolve anything that blocks saving, and make any edits.
5. Click **Save transactions** to save everything, or **Reject import** to discard the review.

The review is kept if you reload or close the page. A PDF you have already imported skips the tag step.

### Row states

| State | Meaning | Blocks saving |
| --- | --- | --- |
| New transaction | Will be added. | No |
| Confirmed duplicate | Already saved; nothing is added. | No |
| Restore transaction | Matches one you deleted, and will bring it back. | No |
| Existing transaction | A saved transaction that enrichment can update. | No |
| Some details are missing | No title or category yet (yellow). | No |
| Time is assumed | The title and category are filled in, but the time is still the default 12:00 AM (yellow). | No |
| Merchant suggestion | A similar merchant exists (yellow). Use **Review merchant match**. | Yes |
| Needs resolution | An unclear overlap, merchant or helper match (red). Use the button on the row. | Yes |
| Excluded from import, or Timestamp update skipped | Left out by you. | No |

A statement with read issues also blocks saving, whatever its rows show.

#### Why an assumed time is yellow

Time, title and category are all expected. A missing time can be given a default of 12:00 AM, but a missing title or category cannot be guessed, so it stays blank.

- **You save an edit:** the time shown counts as accepted, even if you left it at 12:00 AM. The row is no longer yellow once it has a title and category.
- **A merchant's defaults fill in the title and category:** the row stays yellow, because you have not confirmed the time.
- **A helper supplies the time:** the time is real, so only a missing title or category keeps the row yellow.

### Row actions

- **Edit** changes the time, title, description, category and tags. Choose **Unlock statement facts** to correct the date, amount, currency or direction. **Reset and lock** discards changes to those fields made since you opened the editor, not corrections saved earlier. The original statement row is never changed.
- **Exclude row** leaves a row out without resolving its matches. Excluded rows move to the bottom, and **Include row** brings them back. Excluding a row does not affect a transaction that is already saved. Once the import is saved, excluded rows stay out when you import the same PDF again.
- **Click the merchant name** to see its earlier expenses. **Use this** opens the editor with that expense's title, description and category, and adds its tags to the row's own. If the accounts differ, the earlier account's tag is left out. The current date, time and amount are kept.
- **Edit → Edit merchant** updates the merchant profile. It saves immediately, separately from the import, and stays saved if you reject the import.
- **Edit → Edit merchant → Link to an existing merchant** remembers an unfamiliar statement name as an alias of a merchant you already have. Search for it by nickname, name or alias. It is offered only on new rows whose name does not already belong to a saved merchant.

Saving an edit accepts the time shown, even the default 12:00 AM, and marks the transaction enriched. An edit does not resolve a conflict. Editing a duplicate, restored or existing row changes the saved transaction once you save the import.

### Review filters and summary

**Review rows** and **Direction** filter the preview. Review options with matching rows are listed first, then the empty ones, each in alphabetical order. Saving and rejecting always apply to the whole review. Each count in the summary opens its rows in a new tab. After saving, the counts link to the affected expenses or credits.

### Helper data

Helper data adds real times to transactions when the statement only prints dates.

1. Under **Import helper data**, use **Download sample** to see the format, then drop your file on the card or click **Choose JSON** (up to 25 MB).
2. Check the rows and click **Add helpers**. Cancelling keeps nothing.
3. In the review, click **Enrich Data**.
4. For each **Resolve helper match**, pick a time or keep the current one.

Helpers never create transactions, and they stay saved for later imports. See [Helper data](Import-and-Parsers.md#helper-data) for the format and matching rules.

## Expenses and Credits

Both pages work the same way, with separate totals. The total covers only the rows that match your filters.

| Control | Behaviour |
| --- | --- |
| Search | Title, description, merchant, statement name, parser or PDF filename. Ignores case and extra spaces. Cleared when you leave the page. |
| Tags | Show transactions with any of the chosen tags. Tags used by a parser, such as your accounts, are listed first, above a line. |
| Merchant | Show one merchant. |
| Sort by | Newest, oldest, highest or lowest. |
| More filters | Parser, enrichment status, merchants with or without a nickname, and missing title, description or category. |
| Reset | Clears the search, filters and sorting, and returns to the current month. |

With several tags, a transaction needs only one of them to be shown.

Filters are kept in the page address, so they survive a reload and can be bookmarked. Example: `#expenses?from=2026-09-01&through=2026-09-30&sort=highest`.

### Saved filters

**Saved filters** sits above the filters. The same list appears on Expenses and Credits.

1. Set the search, filters, sorting and dates you want.
2. Click **Save current filter** and name it.
3. Tick **Also save the dates** to bring those dates back too. Without it, the filter works with whichever dates you are viewing. **This month** and **All time** stay up to date instead of being fixed.

Click a saved filter to replace the current filters with it, and click it again to turn it off. It is highlighted while it matches what is on screen. To change one, set the new filters and save them under the same name. **X** deletes only the saved filter.

If you merge merchants, saved filters follow the merged merchant. A filter for a deleted tag or merchant stays in the list and shows no matches for it.

### Choosing dates

The calendar at the top decides which dates are shown. It opens on the current month, from the first day to the last.

| Action | Result |
| --- | --- |
| Click a date, then another | Shows everything between them, including both days. The earlier date is always the start, whichever you click first. Click the same date twice for one day. |
| Left or right arrow | Shows that whole month. If you have clicked only one date, it just turns the page so the second date can be in another month. |
| Click the month name | Opens the year and month picker. Choosing a month works like the arrows. |
| Select all of (month) | Selects the month on the calendar from its first day to its last. Also cancels a first date that is waiting for a second. |
| This month | Returns to the current month. |
| All time | Sets the dates to your first and last transaction. |

The list changes after the second click; press Escape to cancel the first. A pink dot marks days and months with transactions. Links from Merchants and from a saved import open with **All time**, so older transactions are not hidden.

### Working with a row

- Click a row to see its merchant details, statement file, parser and account.
- The pencil opens the same editor as the import review.
- To move a transaction to another merchant, click the pencil and choose one under **Merchant**, or type a new name and add it. Clear it with **X** to leave the transaction unassigned. Only this transaction moves; later imports still follow the statement name. To move everything from a merchant, use [Merge Merchants](#merge-merchants).
- The bin removes it from the page after confirmation. Import the statement again to restore it.
- The **Enriched** or **Not enriched** badge controls whether later enrichment can update the transaction. Changing it does not alter the time or other details.

### Bulk actions

Select rows with the checkboxes; the top one selects every visible row. Changing a filter clears the selection.

| Action | Effect |
| --- | --- |
| Delete | Removes the selected rows from the page. |
| Change category | Sets one category, or **Unassign category**. |
| Assign tags | Adds tags to the existing ones. **Unassign tags** removes them all. |
| Mark as enriched, Reset enrichment | Changes only the enrichment status. |
| Advanced → Export as PDF | Downloads `expenses.pdf` or `credits.pdf`. |
| Advanced → Copy JSON format | Copies the rows. If the clipboard is blocked, the text is shown for manual copying. |

Changing the category or tags in bulk also marks the transactions enriched.

### Entering a time

Type the hour and minute, and choose AM or PM. The cursor moves to the minutes once the hour is complete. A time is required.

## Analytics

Everything on the page follows the period and account at the top. It opens on the latest month with transactions. Longer periods, financial years (April to March) and single months are in the list, and the arrows move one month at a time. Amounts are rounded to whole rupees. Most figures open the exact transactions behind them.

| View | What it shows |
| --- | --- |
| Overview | Spent, money in, what is left over, daily average, month by month, the running total through a month, things worth a look, and how complete your statements are. |
| Spending | Categories, merchants, accounts and tags; categories month by month; biggest payments; small and large payments. |
| Habits | Repeating payments and when the next is due, spending by day, weekday and time, and merchants you had not paid before. |
| Money in | Where money came from, the largest amounts, and money back from merchants you had paid. |

### What is left out of totals

A payment of Rs. 500 or more that reaches another of your accounts for the same amount, from a day before to 5 days after, is treated as a card bill or your own transfer. Neither side is counted. **Left out of totals** lists each one, and **Count it** puts it back. You can also leave out any tag, such as one for loans or investments. These choices are saved and included in backups. They change only Analytics; Expenses and Credits still total every row.

### How figures are worked out

- **Comparisons** use the period before, of the same length. If the latest month stops on the 14th, it is compared with the first 14 days of the month before. There is no comparison when the earlier period starts before your first statement.
- **Money back** is any credit from a merchant you had already paid. It is shown separately and never subtracted from **Spent**.
- **Repeating payments** go to one merchant at a steady interval (every 1, 2 or 3 months, or yearly), with every amount within half of the usual one. Three payments are needed, or two for yearly ones.
- **Possible double charge** means the same amount, merchant, account and day. **Larger than usual** means at least Rs. 1,000 and three times what you normally pay there, after at least four other payments.
- **Time of day** leaves out payments whose time is unknown or midnight.
- **How complete is this?** covers the latest six months. A month counts as covered when at most five days are missing. Without a printed statement period, the first and last transaction dates are used.

## Merchants

The directory lists every merchant profile with its number of expenses and total spent. Credits are not counted. Click a row for its details and **View expenses**.

Use the pencil to edit:

| Field | Effect |
| --- | --- |
| Nickname | Replaces the statement name everywhere it is displayed. A merchant with a nickname counts as **Known** in the filters. |
| Default title, description, category and tags | Filled in on new transactions. Saved transactions do not change, but [enrichment](Import-and-Parsers.md#enrichment-rules) can apply defaults to ones not marked enriched. |
| Aliases | Other statement names for the same merchant. Press Enter after each. A name can belong to only one merchant. |
| Custom fields | Any extra details, as a name and a value. |

Deleting a merchant keeps its transactions. They show their statement names, and the Merchant filter groups them as **Unassigned**.

### Merge Merchants

1. Choose the merchant to keep.
2. Choose one or more to merge into it.
3. Review the final profile and the number of transactions that will move, then click **Merge merchants**.

The merged names become aliases, so future imports recognise them. Transactions keep their own titles, labels and statement names. A merge cannot be undone, so download a backup first if you are unsure.

## Categories & Tags

- A transaction has one category and any number of tags. A tag has a name and a colour.
- You can also create either while editing: type a new name in the picker and choose **Add**.
- Renaming or recolouring a label updates it everywhere it is shown as a label. Deleting removes it from every merchant and saved transaction.
- **Renaming a tag does not rename the account on rows already imported.** The account is stored separately by name and is part of overlap matching. If you rename an account's tag, later statements use the new name and will not be matched with earlier ones, so overlapping payments are added again. Keep account tag names stable.
- Titles and names must be unique, ignoring capital letters.
- **Used by a parser** means the tag cannot be deleted until you remove it from that parser.

## Parser Library

1. Click **Add parser**, then **Copy Claude prompt** and **Open Claude**.
2. Paste the prompt there and attach one statement PDF. This sends the PDF to Claude, so use a redacted copy if you prefer, or write the function yourself.
3. Paste the returned JavaScript into **Parser function**, name it and choose its tags. With no tags, Ledger uses a tag with the parser's name, creating it if needed.
4. Click **Save parser**, then test it with a real preview.

- **Edit parser** applies to future previews. Saved and pending rows keep their values, tags and account. A new parser name also appears on past imports.
- **Copy code** and **View parser code** show the exact saved function.
- **Delete parser** keeps its tags, statements and transactions.
- Only one parser can be edited at a time. Leaving the page discards unsaved changes.

See the [parser contract](Import-and-Parsers.md#custom-parser-contract) for the function's input and output.

## Transaction archive

The archive shows the rows from every saved statement, including overlapping copies, but not excluded rows. Filter by parser, switch between **Table** and **JSON**, or use **Download JSON**.

**Delete all imported statements** removes every statement and transaction after confirmation. Parsers, merchants, labels and helper records are kept.

## Local data

- **Saved helper records:** view the original JSON, or select and delete records. Saved transaction times are kept.
- **Saved statement files:** view one statement's rows, or delete it. Transactions that also appear in another saved statement are kept.

[What deleting does](Data-and-Storage.md#what-deleting-does) lists the effect of every delete action.

## Cloud sync

Open the status badge at the top and sign in to continue on another device. Accounts are by invitation only.

- Ledger loads the latest cloud copy when it opens. Reload the page to get changes made on another device.
- Changes upload 5 minutes after the first one, or as soon as you leave the tab. Undoing a change before then cancels the upload. A banner shows while something is unsynced, with **Sync now**.
- If this device and the cloud both changed, choose **Keep this device** or **Use cloud copy**. The one you do not choose is replaced.
- Signing out keeps the data on the device.

[Data and storage](Data-and-Storage.md#cloud-sync) explains what is stored.

## Backups

The page has two tabs: **Save a backup** and **Restore a backup**. Each lists what its backup contains, leaving out anything with a count of zero.

**Download backup** saves one file with everything in Ledger: transactions, statements, parsers, merchants, labels, helpers, statement passwords and any pending review. It is not encrypted and contains your financial data, so keep it somewhere private. Original PDFs are not included.

To restore or move to another browser:

1. On **Backups**, open **Restore a backup**, then drop the file there or click **Choose backup file**.
2. Check what’s inside.
3. Click **Restore workspace** and confirm.

Restoring replaces everything in the current browser. Download a backup of it first if you might need it. Only restore files you trust, because they can contain parser code.

**Download JSON** and **Copy JSON format** are for using transactions elsewhere. They cannot be restored.
