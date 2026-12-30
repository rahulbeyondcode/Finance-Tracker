# Financial Tracker implementation tracker

Requirements and acceptance scenarios: [Developer handoff](FINANCIAL_TRACKER_HANDOFF.md).

## Progress

| Priority | Status | Work |
| --- | --- | --- |
| 0 | Verified | Audit the existing import, storage, transaction and merchant flows. Baseline: 13 unit and 34 browser tests passed. |
| 1 | Verified | Original parser output and parser identity are saved alongside validated rows. One cumulative statement review persists across reloads. Batch save and confirmed rejection use one write each. Verified failed-save retry and two-tab staging/rejection. |
| 2 | Verified | Stable transaction history powers Expenses and Merchants. Pending and saved occurrences reconcile one-to-one, decisions survive reload, and reimport can restore deleted transactions. Both directions record `enriched` and `timeSource`. |
| 3 | Verified | Transactions link to stable merchants. Profiles support defaults and free-text aliases; fuzzy matches block save until resolved. The merge wizard previews the final configuration and relinks transactions in one write. |
| 4 | Verified with synthetic data | One JSON helper uploader offers a downloadable sample, validates every row and retains helpers only after table review. Enrichment uses date and amount, compares merchants for competing matches, and flags account mismatches and ambiguity for review. |
| 5 | Verified | Any preview row can be edited. Statement facts require an explicit unlock. Manual edits survive reload, preserve the parsed source, and leave outstanding conflicts blocking. Reject discards preview edits and staged labels. |
| 6 | Verified | Separate debit and credit views use reconciled transactions. Confirmed single and bulk enrichment actions, saved filters, and operation-scoped summary links are available. Editing, deletion, labelling and exports remain available. |
| 7 | Real BOBCARD and BHIM verified; email overlap pending | The automated [acceptance scenarios](FINANCIAL_TRACKER_HANDOFF.md#11-acceptance-test-checklist) pass with synthetic inputs. Real Gold X and Gold X UPI statements and a BHIM export also passed in an isolated Brave profile. The updated mail extractors supply the required merchant and direction fields; the overlap check still needs a fresh export for the same period. |
| Added later | Implemented | Beyond the original priorities: full workspace backup and restore, excluding preview rows, editable parser tags, saving or linking merchants from the preview, reusing earlier expenses, and managing individual helpers and statements. |
| Redesign | Complete | Lavender and baby pink theme with a Labrador puppy mascot across every page. Workflows are unchanged. See [Visual design](wiki/Architecture.md#visual-design). |

## Decisions and open evidence

- Rahul confirmed the optional AI-assisted parser creation workflow stays. Using saved parsers, importing helpers and enriching transactions all run locally.
- The app is local and has no users. Build against the handoff and the current model, without migration or compatibility paths for earlier data and workflows. Clearing browser storage starts with an empty workspace.
- The archive retains all statement rows as source evidence; Expenses and Credits use separate reconciled records. Use one category by ID, multiple tag IDs and named merchant custom fields.
- Any helper exporter can supply the same JSON array: `date`, `time`, `spentFrom`, `paidTo`, `amount` and `transaction_type`. The AmazonPay ICICI, GoldX UPI and SBI Octane mail extractors now include `"transaction_type": "debit"` for the purchase alerts they extract.
- Parsers have one or more editable tags; a new parser without a choice gets a tag with its own name. The tagging modal starts with the parser’s saved tags and uses one searchable field to pick or add tags. At least one tag is required; the first identifies the funding account. Apply the tag set to selected rows before adding them to review. The parsed rows scroll within the modal.
- Date, amount, currency, and direction start locked in the editor. **Unlock statement facts** permits a correction to the transaction only. The original parsed facts continue to drive matching. Time, title, description and labels can be edited immediately.
- **Manage local data** lists saved helpers and individual statement files. Selective deletion preserves unrelated records. Deleting a helper keeps saved transaction times; deleting a statement keeps transactions backed by other statements. Parser and merchant deletion also preserve saved transactions.
- An assumed time keeps a review row yellow, even when merchant defaults fill in the title and category, because the user has not confirmed the time. Saving an edit accepts the time shown.
- Merchant profiles edited or linked during an import are saved whether the import is saved or rejected.
- Dates always have the month in the middle, with a four-digit year first or last. Helper amounts can be plain numbers or text; signs and currency symbols are rejected.
- Backups is one page with **Save a backup** and **Restore a backup** tabs. The interface avoids “import” and “export” for backups, because “import” already means statements.
- Expenses and Credits open on the current month. Two calendar clicks choose a range, in either order; the arrows select a whole month unless a second date is awaited. **All time** fills in the first and last transaction dates.
- Typing in a merchant picker keeps the merchant already picked until another is chosen or it is cleared with **X**. So picking one merchant, typing something else and then using **Link merchant** links the first one. This was confirmed in a browser for Edit merchant; the merchant match dialog shares the code but was not tested. On 29 December 2026 Rahul reviewed this and chose to leave it as is, rather than clear the pick on typing.

## Known issues

- A parser that crashes, times out or returns invalid data is not reported when another parser matches the PDF.
- A parser's transaction count in Parser Library includes excluded rows; the archive it links to does not.
- Renaming a tag that is used as an account stops later statements from matching earlier ones.
- Deleting a category that a pending review edit uses leaves that edit pointing to the deleted category.

## Latest verification

On 26 December 2026 all 33 unit tests passed, and so did 51 of 52 browser tests, which cover the redesign, Backups tabs, date calendar, tag filter and assumed-time warning. The remaining test found that a very long tag name squeezed transaction titles on tablets. After that was fixed, the six tests closest to the layout passed, including that one. The full browser suite has not been repeated since the fix, which changed only styles. Every page and the main dialogs were also checked for overflow, cut-off text and small touch targets at 360 and 390 px, and the busiest pages at ten more sizes from 320 to 2,560 px wide. The dialogs for resolving helper, statement and merchant matches were not part of that check.

The figures below were recorded earlier.

`npm test`: 28 unit tests and 43 Playwright tests passed. Follow-up browser checks verified that summary links cannot reuse a closed batch even when its PDF is reimported, and that Credits fits at 320 px. The status tests confirm that marking and resetting enrichment leave the stored transaction details intact.

Real-file acceptance: A temporary parser read 42 Gold X UPI rows and 10 Gold X rows; their dates, amounts and directions matched an independent PDF text extraction. The BHIM PDF was converted locally into 123 helper JSON records. Of 52 saved transactions, 28 Gold X UPI rows received a verified BHIM time, 14 Gold X UPI rows and all 10 Gold X rows remained unmatched, and no extra transaction was created. Reimporting both statements ignored all 52 duplicate rows. The overlapping email JSON was rejected for missing `paidTo` and `transaction_type`; rejection left stored data unchanged. The regular Brave profile and saved parser were not modified.

Saved parser verification: Ledger now accepts the unwrapped rows returned by the existing bank/card parsers, defaulting to INR and keeping their original rows. In a separate Brave profile, the unchanged saved parsers imported Gold X (10 rows), Gold X UPI (42), AmazonPay ICICI (9), ICICI Bank (106) and SBI Octane (26). The BHIM PDF was directed to helper JSON and created no statement rows.
