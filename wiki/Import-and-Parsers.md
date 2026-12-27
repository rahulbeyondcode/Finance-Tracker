# Import and parsers

[Wiki home](Home.md) · [Using Ledger](Using-Ledger.md) · [Data and storage](Data-and-Storage.md)

An import goes through these stages: read the PDF, match a parser, tag the rows, reconcile them with earlier statements, link merchants, optionally add times from helper data, then save.

## PDF extraction

1. The form accepts one file with a `.pdf` extension or PDF type, up to 25 MiB.
2. [pdf.js](../src/pdf.js) computes a SHA-256 fingerprint of the file. This needs localhost or HTTPS.
3. **A PDF that is already pending or saved stops here.** Its stored rows are reused, so no parser runs and no tags are asked for. This works even if the parser has since been edited or deleted.
4. A locked PDF is opened with the [saved statement passwords](Data-and-Storage.md#records), newest first. If none work, Ledger asks for the password and saves it once it opens the PDF, even if no parser matches. This check runs as soon as the file is chosen.
5. PDF.js extracts the text in a bundled worker, with `isEvalSupported: false`. Each nonblank item keeps its `x` and `y` position. Text is normalised with Unicode NFKC, trimmed, and has repeated spaces collapsed.
6. Items are grouped into lines from top to bottom with a two-point tolerance, then sorted left to right. Positions keep the debit, credit and balance columns apart even when one is blank.
7. A payment activity report (a transaction history with payment IDs, pay/collect and Dr/Cr columns, such as a BHIM export) is refused. Convert it to [helper JSON](#helper-data) instead.
8. Every saved parser runs on the extracted pages.

The PDF itself is never stored. Ledger keeps its filename and fingerprint.

## Custom parser contract

Define `parseStatement(pages)` in self-contained JavaScript. The input looks like this:

```text
pages[pageIndex][lineIndex] = [{ text: "Date", x: 52, y: 710 }, { text: "Description", x: 126, y: 710 }, ...]
```

Return `null` when the layout is not yours. Otherwise return an array of transaction rows, or an object with these fields:

| Field | Expected value |
| --- | --- |
| `transactions` | Required array of rows, described below. |
| `issues` | Optional array of non-empty messages about incomplete or unreadable data. Any issue prevents saving. A returned array can also carry an `issues` property. |
| `currency` | Optional three-letter uppercase code. Defaults to `INR`. |
| `issuer`, `statementType` | Optional text. |
| `accountId` | Optional stable text that identifies the same account on every statement from that issuer. Leave it out if the statement does not identify the account. |
| `period` | Optional `{ from, to }` in ISO dates. The start cannot be after the end. |

| Row field | Expected value |
| --- | --- |
| `date` | `YYYY-MM-DD` is preferred. The other [date formats](#date-formats) are also accepted. |
| `description` | Non-empty text. `merchant` is accepted instead. |
| `direction` | `debit` or `credit`. `transaction_type` is accepted instead. |
| `amount` | Unsigned text with exactly two decimals and no commas, such as `"1250.00"`. |
| `balance` | Optional text with two decimals; it can be negative. |
| `time`, `reference` | Optional non-empty text, as printed. |

- A row can also carry `paidTo`, `spentFrom`, `accountId` and `issuer`. When present, `paidTo` becomes the merchant name, and the row's own account details take priority over the statement's.
- For rows that use `merchant` without `description`, a time of `12:00 am` is treated as a placeholder, not a real time.
- The output must be JSON-compatible. The original output is stored next to the validated rows.
- A statement with no transactions gets an issue automatically, so it cannot be saved.

### How parsers run

- Each parser runs one at a time in a hidden sandboxed iframe with its own worker. A content security policy blocks network access, and the sandbox has no access to Ledger's storage.
- Each run has a five-second limit.
- Saving new or changed code loads it once to check that it defines `parseStatement`, without calling the function. Markdown code fences around pasted code are removed.

## Matching a parser

| Outcome | What happens |
| --- | --- |
| One valid match | The tag dialog opens for it. |
| Several valid matches | **Choose a parser** lists them. While that panel is open you can switch to another one, which replaces that statement in the review. It closes when you choose another file, save, reject or reload. |
| No match, but a parser returned invalid data | The first validation error is shown. |
| No match | A message says so and names any parser that crashed or timed out. |

> If at least one parser matches, failures in the others are not shown. A broken parser can go unnoticed, and one that hangs adds up to five seconds to every preview. Check **Parser Library** if previews become slow or an expected parser is not offered.

Make each parser check for a distinctive issuer name or heading so it does not match other banks' statements.

## Tags and the account tag

The tag dialog starts with all of the parser's tags selected. The first tag on a row is its **account tag**: it stands for the account the money moved from or to, and it is part of overlap matching. Use the same account tag each time you import the same account.

- Applying tags to all rows sets the statement's default tags.
- Applying tags to some rows changes the account tag of those rows and adds the other tags. **The statement's default tags are still added to those transactions**, even if you removed them from the selected rows. To leave one out, remove it in the review with **Edit**.
- When only some rows get a new account tag, it is stored as text and shown on those rows. It is not added to Categories & Tags unless it is also used as an ordinary tag.
- Every row needs at least one tag.

## Reconciliation

Statements can overlap, for example a monthly and a half-yearly PDF. Ledger keeps the rows from both but links them to one transaction.

Two rows can be the same payment only when all of these agree:

- Account: issuer and account ID when both are known, otherwise the parser; plus the account tag
- Date, direction, currency and exact amount
- Merchant: the same name ignoring case and spacing, or the same linked merchant profile

The remaining details decide the result:

| Evidence | Result |
| --- | --- |
| Times or references match, with one clear candidate | Linked as a duplicate. |
| No time or reference to compare, with one clear candidate | Linked as a duplicate. |
| Both have a time, or both have a reference, and they differ | Treated as separate payments. |
| Balances differ, with no matching time or reference | Treated as separate payments. |
| Balances differ, but a time or reference matches | Conflict to resolve. |
| Same account, date, direction and reference, but another fact differs | Conflict to resolve. |
| Several equally good candidates, or several rows that fit the same transaction | Conflict to resolve. |

- Matching is one-to-one. Two identical rows in the same statement are never merged into each other.
- An assumed 12:00 AM is never used as evidence.
- Known rows and your own decisions are applied first, then strong matches, then weaker ones.
- A duplicate keeps the existing transaction's values and gains the new statement's default tags. A row linked to a deleted transaction restores it.

## Merchant matching

- An exact name or alias match, ignoring case and spacing, links automatically.
- A close spelling is only suggested. Names need at least five characters and may differ by one character, or two when the shorter name has ten or more.
- If a name belongs to more than one profile, you must choose one.
- A name with no match creates a new profile when the import is saved.
- Suggestions compare against saved profiles only. Two similar new names in the same review become two profiles, which you can merge later.

Suggestions and conflicts block saving until resolved.

## Helper data

A helper file adds times to statement transactions. The data can come from any source: collect it, convert it to the JSON array below, save it as a `.json` file and upload it. Ledger checks only the format, and keeps the records as helpers for this and later imports.

```json
[
  {
    "date": "8 December 2026",
    "time": "9:13 AM",
    "spentFrom": "Main bank",
    "paidTo": "Sample Market",
    "amount": "1249.24",
    "transaction_type": "debit"
  }
]
```

| Field | Required | Accepted values | Used for |
| --- | --- | --- | --- |
| `date` | Yes | Day or year first, with the month in the middle. See [Date formats](#date-formats). | Must match the transaction exactly. |
| `time` | Yes | `9:13 AM`, `09:13` or `21:13:44`. Seconds and AM/PM are optional. | The time given to the transaction. Also breaks ties. |
| `spentFrom` | Yes | Any text. Use the same name as the account tag. | A different account always needs your review. |
| `paidTo` | Yes | Any text: the merchant or other party. | Choosing between several candidates. |
| `amount` | Yes | A number (`1249.24`) or text (`"1249.24"`), with up to two decimals. Text can also have comma grouping (`"1,25,000.50"`) or a currency code (`"INR 1249.24"`); both are converted. | Must match exactly. |
| `transaction_type` | Yes | `debit` or `credit`, in any letter case. | Must match exactly. |
| `currency` | No | A three-letter code. Leave the field out for INR; an empty value is invalid. | Must match exactly, and must agree with any code in `amount`. |

- The file needs a `.json` extension, a size of at most 25 MB, and a non-empty array at the top level.
- Amounts cannot have a plus or minus sign, `₹`, `Rs.` or other text. The only prefix allowed is a three-letter code followed by a space. Direction comes from `transaction_type`.
- Any other field is ignored for matching but kept with the record, and shown under **View JSON** in Local data.
- One invalid row rejects the whole file. The message names the first bad row and its invalid fields.
- A record is a duplicate when the date, time, type, currency, amount, `paidTo` and `spentFrom` all match a saved one, ignoring case and spacing in the names. Duplicates of saved records are skipped, but genuine repeats within a file are kept.

### Date formats

Parser rows and helper data use the same rules. **The month is always in the middle.** The day comes first and the year last, or the year first and the day last.

| Accepted | Examples |
| --- | --- |
| Day first | `08-12-2026`, `8/12/2026`, `08.12.2026`, `8 December 2026`, `08-Dec-2026` |
| Year first | `2026-12-08`, `2026/12/8`, `2026 Dec 8` |

- Separators can be spaces, commas, dots, slashes or hyphens.
- Month names can be in full or shortened to three or more letters, in English and any letter case.
- The year needs four digits, because `08/12/26` does not show which end is the year.
- `08/12/2026` is always 8 December. A month-first date such as `12/31/2026` or `December 8 2026` is rejected, as are impossible dates and dates with a time attached. **A month-first date whose day is 12 or lower cannot be detected**, so convert those before uploading.

### Enrichment rules

**Enrich Data** covers the pending statements' accounts and periods, or the range of their row dates when no period is given. It can also update earlier saved transactions in that range that are not yet enriched.

1. Candidates must have the same date, direction, currency and amount.
2. Merchant similarity ranks them first, then a matching account, then a matching time.
3. A time is applied only when the helper and the transaction are each other's single best match and the accounts agree. The merchant name does not have to match if there is no competition.
4. Other remaining candidates become a conflict to resolve. A helper from a different account is offered only when its merchant fits better than for any transaction on its own account, and it is never applied automatically.
5. Each helper record is used at most once.

A match sets the time and marks the transaction enriched. Merchant defaults are applied to every eligible transaction in range, even without a time match: a default title, description or category replaces the current one, and default tags are added. Transactions already marked enriched are skipped, and details you edited in the review are kept. A time you saved in the review stays, even if you then choose a helper for that row.

Helper records added after a run are used only when you click **Enrich Data** again.

## Errors and recovery

| Situation | Result |
| --- | --- |
| No file, wrong type, over 25 MB, or several files dropped | The form reports it before reading anything. |
| No saved parsers | You are asked to add one, unless the PDF is already known. |
| Damaged PDF | A general "could not be opened" message. |
| Password-protected PDF | Saved passwords are tried first. If none work, you are asked for the password. |
| Scanned PDF with no text | Not supported; there is no text recognition. |
| Payment activity report | You are directed to the helper uploader. |
| Parser reported issues | Readable rows are shown, but the batch cannot be saved. Fix the parser, reject the import and preview again. Rejecting clears every statement in the review. |
| Parser changed while the PDF was being read | Preview the PDF again. |
| PDF already in the review | Ledger says so and adds nothing. |
| Browser storage full or unavailable | An error is shown. The last saved review stays available, including after a reload. |

## Adding support for a statement

1. Use the [Claude prompt](Using-Ledger.md#parser-library) or write the function by hand.
2. Check the preview against the PDF: dates, amounts, direction, and the first and last rows of each page.
3. For automated tests, use synthetic or redacted statements only. Cover repeated page headers, unreadable rows and unrelated layouts.

When the contract changes, update [customParser.js](../src/customParser.js), [claudeParserPrompt.js](../src/claudeParserPrompt.js), the hint in [ParserLibrary.jsx](../src/ParserLibrary.jsx) and this page together.
