# Financial Tracker — Developer Handoff

**Status:** Agreed functional requirements following Rahul's design discussion  
**Scope:** Modifications to the existing Financial Tracker application only  
**Purpose:** Implementation context for a coding agent/developer; not a greenfield rebuild

> Read this entire document before modifying the application. The decisions below consolidate the full discussion, with later decisions taking precedence over earlier suggestions. Inspect the existing code, storage model, parsers, UI conventions and custom-field support before deciding how to implement these changes. Do not replace working functionality unnecessarily.

---

## 1. Background and objective

Rahul and his wife both earn and share household expenses. Their separate SplitSlate application handles shared expenses, individual expenses, splits (50:50, 100:0, 0:100), balances and settlements. Rahul previously entered expenses into SplitSlate as soon as transactions happened, often after receiving an SMS. This gave him meaningful titles, descriptions and accurate contextual information, but the repeated manual entry became burdensome and created a backlog.

The existing Financial Tracker can parse financial documents into JSON. The aim is to turn it into a reliable, data-rich transaction history with minimal recurring effort, while avoiding loss of transaction detail.

### Product principles

- **No mandatory real-time expense entry.** Making Rahul enter data or respond to notifications after every purchase defeats the purpose of this project.
- **Bank and credit card statements are the source of truth.** Never lose a genuine statement transaction or create unnecessary duplicates.
- **Use helpers to enrich, not to create transactions.** Standard JSON exports provide transaction timestamps and matching evidence.
- **Learn through configured merchant defaults and aliases, not AI.** Rahul frequently visits the same shops, restaurants, hotels and other merchants. Reuse this recurring knowledge.
- **Review exceptional cases, not every transaction.** Automate reliable matches; clearly surface ambiguous matches and incomplete data.
- **Privacy-first, deterministic processing.** No paid AI service, external LLM, or upload of personal financial data to an AI provider is needed. Use normal parsing, rule-based reconciliation, exact/fuzzy string matching and database operations.
- Keep original data available and protect completed transactions from unwanted automatic changes.

### Explicit scope boundaries

The Financial Tracker identifies transactions and enriches them with accurate dates/times, meaningful titles, descriptions, merchant information, tags and categories. It does **not** calculate expense splits, track who owes whom, or implement household settlements.

A future CSV export can feed SplitSlate in its required format, but that is not a priority in this iteration. Do not modify SplitSlate, build a new integration, introduce split-ratio rules, or use splitting as a condition for transaction enrichment. No manual creation of transactions is required in this iteration; transactions originate from statement imports. Manual editing and deletion of imported transactions remain supported.

Debit transactions are the main focus. Provide separate debit and credit views; postpone further credit-specific business decisions.

---

## 2. Existing payment methods and data sources

### 2.1 Funding source versus payment channel

BHIM is a payment application, not a funding account. The same BHIM app supports multiple ways of paying, and the same funding source can appear in several exports.

| Funding source | Payment channel |
| --- | --- |
| Bank account | BHIM UPI |
| BOB Gold X UPI credit card | BHIM UPI |
| BOB Gold X credit card | Direct card payment |
| SBI Octane credit card | Card payment |
| ICICI Amazon Pay credit card | Card payment |

The BOB Gold X and Gold X UPI variants must be distinguishable. Do not assume their statements are separate or combined without checking the existing parser and actual data. Use parser-specific/account tags for identification, supplemented by parsed funding-source data where available. Never treat every BHIM payment as a bank-account debit.

### 2.2 All extractors already exist

Do not spend this iteration building replacement parsers. Rahul has implemented:

1. Bank statement parsers.
2. Credit card statement parsers.
3. BHIM statement/export parser.
4. A Proton Mail script that retrieves transaction emails and converts them into JSON.

Each source therefore already produces structured JSON. Adapt the existing outputs to the reconciliation/enrichment logic as necessary, preserving the existing parser contracts where practical.

### 2.3 How inputs are obtained

- Bank statements and credit card statements can be downloaded from their applications or received by email, as available.
- Bank statements may cover one, two, three or more months, or a custom date range. Ranges will frequently overlap.
- BHIM can export transactions for a user-selected start and end date.
- The Proton Mail script already produces JSON. Convert its output to the downloadable helper format before uploading; the application does not access or parse mail itself.

### 2.4 Source authority

| Source | Role | Date/time information |
| --- | --- | --- |
| Bank / credit card statement | Primary, authoritative record of posted transactions | Transaction date; generally no time |
| Helper JSON export | Timestamp enrichment for matching statement transactions | Date and time supplied by the export |

Every genuine posted statement entry must be represented. A statement can include annual/renewal fees, GST/taxes, interest, markups and other fees/charges that are missing from BHIM and emails. A helper may miss transactions, contain duplicates, or contain a transaction not yet present in an uploaded statement. Keep such helper information available but do not promote it to a main transaction without a corresponding statement entry.

Statements determine transaction existence and financial facts. Treat helper exports from all providers alike. If plausible helpers disagree and the match cannot be resolved confidently, ask the user. Date-only imports must not be treated as having a real midnight transaction time.

---

## 3. Import architecture

### 3.1 Two distinct uploaders

**Statement Uploader**

- Accept bank and credit card statements through the respective existing parsers.
- Parse and validate their output.
- Produce new transaction candidates, check existing/pending transactions and map merchants.
- Apply merchant defaults for new transactions.
- Default missing transaction time to 12:00 AM (midnight).
- Show everything relevant in a persistent transaction review/preview table before committing any transaction to the main list.

**Helper Uploader**

- Accept only `.json` files. Offer a downloadable sample and validate every row before review. The common format requires `date`, `time`, `spentFrom`, `paidTo`, `amount` and `transaction_type`.
- Show validated rows in a scrollable, table-only review modal, without labels or tags. Retain rows only once the user confirms **Add helpers**.
- Store helper records separately from authoritative transactions.
- Helpers must never create standalone entries in the main transaction list.
- Retain helpers for reuse in subsequent statement imports/enrichment, including those that have not yet matched an imported transaction.
- Enable the **Enrich Data** action when helper data is available for processing. A statement-only import is still useful and can be reviewed and saved without a helper upload.

Allow the two source types to arrive independently; the statement is required to establish the transaction, not necessarily to upload helper data. Use retained helpers rather than requiring Rahul to upload the same helpers again.

### 3.2 One persistent import workspace

There is only **one active import/review workspace**. Do not create multiple independent pending import sessions or a session-management UI.

- Upload multiple statements cumulatively into the same workspace and review table.
- New uploads are compared with both the main transaction table and pending records in the workspace.
- Preserve uploaded/parsed information needed to resume, the statement/account/date scope, preview rows, manual edits, warning confirmations and conflict decisions across reloads.
- Pending transactions must not appear as committed transactions in the main list before saving.
- Enrichment operates within the combined scope of the statements uploaded into this workspace, using available retained helper data. If an uploaded statement covers a particular account and period, do not enrich unrelated accounts or dates.
- Do not use an upload date as a transaction date or as the entire enrichment scope.

Two final actions are available:

**Save to Transactions**

- Enabled only when all blocking conflicts and unconfirmed fuzzy matches have been resolved.
- Non-blocking warnings do not prevent the final save.
- Commit all accepted new transactions and any eligible transaction enrichment updates atomically.
- On successful save, clear the pending workspace, preview, forms and temporary session state; keep the main history and retained helpers.
- If any write fails, do not leave a partially committed batch. Keep the workspace intact so Rahul can retry.

**Reject Import**

- Confirm before rejecting.
- Discard the entire pending import, preview edits, pending resolutions and upload/form state; return the workspace to a fresh state.
- Do not delete previously committed transactions or retained helper records.
- No pending transaction or pending update is to be applied to the main transaction table.

Implementation should stage import-specific merchant creations and other import-related writes where feasible so rejection does not silently commit changes the user rejected (see Section 12 for the remaining implementation details).

---

## 4. Deduplication and transaction matching

### 4.1 Statement import rules

The overlapping statement use case is essential:

- Import three months of statements, then import the current month: add only genuinely new transactions.
- Import a six-month statement covering three months already imported: add only the remaining transactions in its uncovered/previously missing portion.
- Reimport the same statement: silently ignore already existing transactions; do not generate extra entries or overwrite completed transactions.
- If a transaction has been deleted from the main list, a subsequent statement upload may bring it back.
- If an incoming record conflicts with an existing one and the system cannot reconcile the conflict reliably, create a dispute rather than silently changing/removing the record.

**Important distinction:** The intention is to ignore confirmed duplicates, not to discard valid statement entries merely because they share an amount, date or merchant. If a statement contains two genuine identical-looking transactions, preserve both. The statement determines how many transactions exist.

### 4.2 Matching logic (deterministic)

Use available matching evidence, in particular:

- Funding account/card and its parser/account tags; do not reconcile statements across funding accounts. A proposed helper match with a different funding label requires review.
- Transaction direction (debit/credit), currency and amount.
- Exact parsed transaction date. The current requirements assume all sources supply consistent transaction dates; do not implement automatic multi-day posting-date tolerance now. If real inputs later demonstrate a posting-date discrepancy, revisit that separately.
- Original merchant text, known aliases and standardised merchant identity.
- Transaction reference/identifier where the existing parser provides one, without requiring every source to contain one.
- Actual/helper timestamps to distinguish multiple otherwise-similar transactions.

Normalise data internally for matching (dates, time, currency amounts and merchant comparison), but retain the raw values. Use exact monetary comparison rather than floating-point approximations. Timestamps are central for distinguishing genuine similar transactions; never use the assumed 12:00 AM value as evidence of identity.

Find helper candidates by matching the exact date, amount, currency and direction. If there is more than one plausible match, compare the merchant using exact names, known aliases or close spellings. An ambiguous match or a disagreement between the statement account tag and `spentFrom` requires a red row and an explicit resolution.

Use one-to-one occurrence matching: one helper may supply a timestamp to one statement transaction. Preserve the number of genuine occurrences represented by authoritative statement rows, including repeated imports with overlapping ranges.

### 4.3 Match outcomes

| Situation | Behaviour |
| --- | --- |
| New authoritative occurrence, no existing match | Stage as a new transaction |
| Confirmed same occurrence already in main list or workspace | Ignore duplicate for insertion; keep existing values |
| Two real occurrences in one statement | Preserve both; match helpers individually if possible |
| Corresponding helper match is unambiguous | Automatically enrich the eligible transaction |
| More than one plausible transaction/helper match, conflicting records, or otherwise unsafe automatic identification | Blocking conflict; require row-level resolution |
| No corresponding helper | Retain statement transaction with assumed time and a non-blocking warning |
| Helper with no corresponding statement transaction | Retain as unmatched helper; no main transaction created |
| Fuzzy-only merchant match | Blocking yellow review; explicit confirmation/rejection required |

A matching implementation must retain multiplicity, not use a Set/hash of date + merchant + amount as the sole identity. When reference IDs are missing, repeated identical date-only statement rows require occurrence-aware reconciliation. If they cannot be assigned confidently, preserve the records and request manual resolution rather than arbitrarily merging them. Avoid overwriting stored transaction facts simply because a statement or helper has been re-uploaded.

---

## 5. Transaction enrichment and protection

### 5.1 Stored enrichment state

Each transaction has:

- `enriched: true | false`
- `timeSource: "assumed" | "actual"`

Only two timeSource values are wanted:

| Value | Meaning |
| --- | --- |
| assumed | Time was defaulted to 12:00 AM because no usable time was available |
| actual | A helper supplied a usable time, or Rahul manually edited the transaction and took responsibility for the supplied time |

`actual` means accepted/non-placeholder from the application's perspective. A helper time can still be approximate; manually editing the transaction also marks the time actual even if Rahul leaves it at midnight. Source attribution can be obtained from retained parsed records, if necessary.

### 5.2 Lifecycle

| Operation | Result |
| --- | --- |
| New statement transaction | Apply merchant defaults, use assumed midnight if no time is available; enriched=false |
| Successful automatic timestamp enrichment | Store the selected helper time; timeSource=actual; enriched=true |
| Merchant defaults applied, but no matching timestamp | Remain enriched=false (assumed time until a time is accepted) |
| Manually save an edit to a transaction (including in preview) | enriched=true and timeSource=actual |
| Already enriched transaction during automatic import/enrichment | Do not edit automatically |
| Reset enrichment | Set enriched=false; do not immediately change any other data |
| Mark enriched through the status/bulk action | Set enriched=true, excluding it from further automatic enrichment |

A manual transaction edit constitutes the user's explicit assumption of responsibility for all transaction fields. Do not keep automatically fixing a transaction Rahul has manually edited. The status-only actions are distinct from manually editing transaction data.

### 5.3 Enrichment action

The **Enrich Data** action processes new/pending transactions and already committed transactions with `enriched: false` that fall within the uploaded statement scope. This exception is necessary when a statement was saved before its helper was uploaded. It must not insert an additional copy of an existing transaction.

- Do not process transactions with `enriched: true` unless explicitly reset.
- Apply current configured merchant defaults to eligible transactions (see Section 6), and enrich timestamps from retained helpers as available.
- If a reliable helper time is unavailable, preserve the best available data and leave enriched=false unless the user expressly marks/edits the transaction as enriched.
- Raise ambiguous/conflicting matches for review; do not automatically guess.
- Re-running on eligible data must not create duplicates.
- Existing completed transactions are not automatically rewritten during statement reimports or merchant default updates.
- Dynamic merchant nickname changes/merchant merges are exceptions because merchant identity is linked data, not transaction-specific enrichment.
- Resetting enrichment intentionally permits future overwriting of manually entered transaction metadata. It does not immediately overwrite anything.

Warning/normal/error state in the preview is independent of the transaction's enrichment state. A transaction can be saved, have no outstanding blocking conflict, and still be enriched=false.

### 5.4 Transaction list enrichment controls

Show a clickable enrichment status badge/tag on each transaction: **Enriched** or **Not Enriched**.

Clicking Enriched to reset it must display a confirmation such as:

> Reset enrichment? This transaction will be considered for future enrichment. Any data you added may get overwritten.

Allow marking an unenriched transaction as enriched as well. Provide selection checkboxes and bulk actions to **Mark as Enriched** and **Reset Enrichment**. Confirm before applying status/bulk changes. A status reset changes eligibility, not the actual stored data or timestamp until a later enrichment operation. An explicit mark-enriched action protects the record even if some information is missing.

---

## 6. Merchant management and automatic defaults

### 6.1 Merchant identity

Use the existing merchant list and editing interface as the foundation. The app already supports editing nickname, tags, category and arbitrary custom fields. Extend it rather than removing that functionality.

Merchant entries are created automatically when a new statement merchant is encountered and confirmed to be new. Every merchant has a default/original name from the parsed statement. A user-configured nickname is optional in storage, but Rahul intends to provide nicknames for familiar merchants.

- **Known merchant:** A non-empty configured nickname exists.
- **Unknown merchant:** No nickname has been configured; show the default/original merchant title.
- Merchant known/unknown status is determined by nickname, not by whether the transaction has been enriched or whether defaults are filled.
- Merchant nickname is a common display value shared by every associated transaction, past and future. Changing the nickname is reflected in all linked historical and future transactions, including enriched transactions.
- Link a transaction to a persistent merchant ID; do not rely exclusively on copied nickname strings.

### 6.2 Merchant configuration fields

The Merchant section allows configuration of:

- Merchant nickname.
- Default transaction title.
- Default transaction description.
- Merchant aliases: array of strings.
- Default tags (existing tag picker/conventions).
- Default category/categories (use existing category model).
- Existing supported custom fields; preserve compatibility with them.

No redundant special merchant-identification tag is required. Aliases and merchant identity handle merchant recognition. Configured merchant default tags are still wanted as transaction labels.

### 6.3 Aliases and search/matching

The aliases editor should be similar visually to the current tag chip UI, but **not a picker**: free-text input, press Enter to create a chip, remove a chip as needed. Store alias values as strings in an array. Preserve original alias text in transaction JSON and parsed records, alongside the merchant link/standardised identity.

- Allow different statement descriptions from different payment mechanisms to map to the same merchant.
- Use normal/exact matching (case-insensitive with whitespace normalisation where appropriate), supplemented by deterministic fuzzy matching.
- Exact unambiguous merchant matches may be applied automatically.
- Fuzzy matches must be shown as yellow even when all fields are available; they require an explicit row-level action before saving to the main table.
- Prevent an alias from silently pointing to multiple merchants. If a collision makes the assignment ambiguous, surface a conflict.
- Do not require AI for alias matching.

Example: `ZOMATO CYBS` and `ZOMATO LTD` can be aliases of a merchant with nickname `Zomato`. Preserve the original alias that appeared in each transaction.

### 6.4 Defaults versus linked identity

| Merchant configuration | Behaviour |
| --- | --- |
| Nickname | Dynamic: all linked existing and future transactions reflect it |
| Aliases | Support matching and future recognition; retain original aliases |
| Default transaction title | Copied into new/eligible enrichment transactions only |
| Default transaction description | Copied into new/eligible enrichment transactions only |
| Default category | Copied into new/eligible enrichment transactions only |
| Default tags | Added to new/eligible enrichment transactions only |

Title, description, category and tags are transaction-specific values. They must not change retroactively on already-enriched transactions merely because merchant defaults change. Apply updated defaults to newly added or subsequently enriched eligible transactions (including records explicitly reset to enriched=false). This lets Rahul configure a familiar merchant once and minimise future work.

Illustration: A biryani store is frequently visited to purchase biryani and salad. The merchant nickname can be the store's familiar name, title can be `Biryani and salad`, description can describe the usual purchase, and category/tags can be configured once. If an unusual purchase occurs, Rahul may edit just that transaction without changing the standard defaults.

Never replace the statement parser/account tag with merchant default tags. Add applicable defaults alongside the parser tag(s).

---

## 7. Merchant merge workflow

### 7.1 Navigation and steps

The Merchant List page contains a **Merge Merchants** button. Clicking it navigates to a dedicated merge page/wizard.

**Step 1 — Select primary merchant**

- Show merchants with radio buttons.
- Select exactly one merchant; Next advances only with a valid selection.
- This is the surviving/target merchant.

**Step 2 — Select merchants to merge into primary**

- Show every other merchant except the primary.
- Use checkboxes, allow selecting multiple applicable merchants.
- Next advances after selecting the merchant(s) to merge.

**Step 3 — Configure and review, side by side**

- Left panel: editable final merchant configuration, including nickname, default title, default description, category/categories, tags, aliases, and existing supported custom fields.
- Start from the primary merchant's configuration. The user can modify it in this panel; do not silently combine incompatible default settings.
- Right panel: live merge review displaying the surviving merchant, combined aliases and affected linked transaction counts. Show the final configuration/result clearly enough to avoid surprises. Identify the source merchants being merged.
- Submit commits the merge.

### 7.2 Merge behaviour

- Keep the selected primary merchant as the surviving identity.
- Combine all aliases from selected merchants, including their original names as needed for future recognition; avoid duplicate aliases.
- Relink **all** transactions of the merged merchants (old and future matching, regardless of enrichment status) to the surviving merchant.
- The surviving nickname must now display for all those historical transactions and new ones.
- Retain the final primary merchant configuration chosen on Step 3.
- Preserve existing transaction-specific titles, descriptions, categories and tags. Merge is a merchant identity operation, not an automatic rewrite of historical expense data.
- Preserve raw transaction merchant aliases and original parsed information.
- Remove redundant merchant entries once their links are safely transferred.

The review must make the resulting configuration visible if different source merchants had different defaults. The user can choose the final settings before submitting. Prefer an atomic merge to avoid partial relinking or orphaned merchants if something goes wrong.


## 8. Preview table, warnings and conflict resolution

### 8.1 Preview behaviour

Provide one review table containing the pending import candidates and eligible enrichment updates. Rahul must be able to inspect all relevant transactions before committing anything to the main transaction table.

Support direct editing of **any** preview transaction, not just conflicts. Show the data needed to recognise the transaction: date, time, funding source/parser tag, merchant/nickname/original alias, amount, direction, title, description, categories, tags and status (use sensible column visibility and detail controls for wide tables).

Display three visual status types:

| Status | Visual appearance | Meaning | Blocks final save? | Required action |
| --- | --- | --- | --- | --- |
| Normal | Normal row | No unresolved issues or a completed review | No | None |
| Warning — incomplete | Yellow row | Missing fields, assumed timestamp, or other non-blocking incompleteness | No | Optional edit/review |
| Warning — fuzzy match | Yellow row | Merchant assigned/proposed using fuzzy rather than exact matching | **Yes** | Confirm or resolve the fuzzy match explicitly |
| Error | Red row | Conflicting data or ambiguous transaction/helper matching | **Yes** | Resolve conflict explicitly |

A fuzzy-match warning must remain yellow even when all transaction fields are filled, until its proposed merchant assignment is explicitly confirmed/resolved. Do not treat it like an ordinary non-blocking warning.

### 8.2 Row-level actions

- **Resolve Conflict:** On red rows, show the relevant existing and incoming transaction information and possible candidates. Let Rahul decide which is the correct match or whether the records represent separate genuine occurrences, using the source-of-truth rule. Preserve the raw inputs and decision. Resolve the row only once the ambiguity is actually settled.
- **Confirm Match / resolve fuzzy match:** On blocking yellow rows, show the original merchant alias and proposed merchant match(es), and allow confirmation or rejection/correction of the match. A rejected suggestion must allow resolving to the correct merchant or a new merchant rather than silently forcing the wrong match.
- **Edit:** Allow manual field edits on normal, warning and error rows. An ordinary warning becomes normal when the missing information is addressed and saved; it does not require a dedicated conflict resolution if it is only incomplete. A manual edit also sets enriched=true and timeSource=actual as previously agreed.
- A row that still has an unresolved blocking match must remain blocking even if its other fields have been manually edited. Explicitly resolve the underlying issue.

Save unresolved non-blocking warning rows as ordinary transactions if Rahul chooses to save the batch without editing them. Their preview warning status is implicitly acknowledged because Rahul has been shown the warning. This does not invent missing values, change an assumed timestamp into an actual timestamp, or mark the transaction enriched.

The final Save to Transactions button must be disabled whenever **any** red unresolved conflict or blocking yellow fuzzy match remains in the workspace. Since this is one combined workspace, an unresolved blocker in any uploaded statement blocks the entire batch.

### 8.3 Persistence

Persist all pending rows and warning/error classifications, manual edits, chosen match resolutions and relevant original parser/helper records. If the page is reloaded, the workspace must be restored with the same work-in-progress. Do not make Rahul re-upload or resolve already resolved rows again.

---

## 9. Main transaction list and filters

### 9.1 Separate debits and credits

- Separate views for debit and credit transactions, rather than combining them indiscriminately.
- Prioritise debit tracking in this iteration.
- Do not drop credits from the authoritative record; defer detailed credit-related handling and presentation decisions.
- No split/payment-settlement calculations in this application.

### 9.2 Tags, account identification and classification

Every statement parser automatically adds a tag corresponding to its parser name/account. The tag is central to visually identifying the source and filtering transaction groups, e.g. SBI Octane, Amazon Pay ICICI, BOB Gold X and BOB Gold X UPI as applicable.

Use tags for transaction classification as well. Examples include expenses, card bill repayments, own-account transfers, refunds, reversals, cashback, income, fees, GST and interest. Preserve all authoritative statement entries; don't remove transactions merely because they are not ordinary purchases. Tags can later support excluding non-expense movements from expense totals, rather than creating a new complex classification system now.

Merchant default tags supplement source/account tags. No separate mandatory merchant-ID tag. Helper uploads must not replace the authoritative statement parser/account tag.

### 9.3 Display, editing and filters

The transaction listing should expose meaningful title, description, merchant identity and transaction date/time rather than requiring Rahul to interpret raw bank text on every visit. Use the merchant nickname if configured; otherwise show the merchant's default name. Keep access to raw parsed information and original merchant alias for review/debugging.

Support the agreed filters:

- Date range.
- Account/parser tags (and normal tag filtering).
- Enriched / not enriched.
- Known / unknown merchant (based on nickname).
- Missing title, description or category.
- Disputed transactions for preview/import review; avoid implying unresolved disputes can be committed to the main table.
- Credit/debit separation.

Retain manual editing/deletion features and implement the single/bulk enrichment status actions from Section 5.4. Deleted transactions can return when a statement containing them is uploaded again; they are not permanently blacklisted.

### 9.4 Import and enrichment summaries

After an import or enrichment operation, provide a concise summary with counts that reconcile logically.

Example import summary (illustrative):

| Result | Count |
| --- | ---: |
| Parsed | 150 |
| Confirmed duplicates | 100 |
| Newly identified transactions | 48 |
| Conflicting records | 2 |
| Total | 150 |

Include counts for applied enrichment, remaining unenriched transactions, normal rows, non-blocking warnings, blocking fuzzy warnings and errors, as applicable. Distinguish mutually exclusive row categories from supplementary counts so totals are not misleading.

Each meaningful summary count has an **Open in new tab** link/action, showing the corresponding filtered records (in the appropriate main or pending review view). The link must reflect the relevant import/enrichment operation and filter so Rahul can go straight to the affected rows without manually reconstructing the search.

---

## 10. Data model and preservation requirements

This is a logical model, not a mandate to redesign the existing database. Adapt it to the actual schema and existing app conventions.

### 10.1 Example existing parser output

Rahul provided this example of the JSON already available:

```json
{
  "date": "8 December 2026",
  "time": "9:13 AM",
  "spentFrom": "AmazonPay ICICI",
  "paidTo": "ZOMATO CYBS",
  "amount": "INR 149.24"
}
```

The parser may provide a few additional fields such as category, tags, statement-specific reference, or transaction direction. Some statement inputs will not provide real time. Do not assume every parser has identical output fields or reference IDs.

### 10.2 Logical main transaction record

Illustrative only — names and storage types should fit the existing schema.

```json
{
  "id": "stable-transaction-id",
  "direction": "debit",
  "date": "2026-12-08",
  "time": "09:13",
  "timeSource": "actual",
  "spentFrom": "AmazonPay ICICI",
  "amount": "149.24",
  "currency": "INR",
  "merchantId": "stable-merchant-id",
  "merchantAlias": "ZOMATO CYBS",
  "title": "Food delivery",
  "description": "Online food order",
  "category": "Food",
  "tags": ["AmazonPay ICICI", "Online"],
  "enriched": true,
  "originalParsedData": {
    "parser": "AmazonPay ICICI",
    "data": {
      "date": "8 December 2026",
      "spentFrom": "AmazonPay ICICI",
      "paidTo": "ZOMATO CYBS",
      "amount": "INR 149.24"
    }
  }
}
```

This example depicts a statement-derived transaction after helper timestamp enrichment. It is not a fixed field or parser-name specification. Merchant nickname should be resolved from the linked merchant (rather than duplicated as an independently editable transaction field). Use the existing category representation and tags/custom fields. Store original parsed source data separately with parser/source identity as agreed. Do not overwrite it when the enriched title, merchant, time or other fields change. Preserve the original merchant alias in the transaction's JSON even though it is also present in the original record.

### 10.3 Other logical records

**Merchant:** Stable ID, default/raw name, optional nickname, alias string array, optional default title/description/category/tags, existing custom fields.

**Helper record:** Stable identity or reliable source occurrence, original filename, unmodified parsed record, normalised matching data and timestamp, and a durable linkage or equivalent mechanism to prevent reusing the same helper occurrence for multiple distinct transactions. Retain unmatched helpers for future use.

**Persistent import workspace:** Pending statement scope(s), candidates/updates, duplicate and dispute information, preview warnings and blockers, manual edits and decisions, operation summaries, and the information required to resume after reload. Only one workspace is active.

Record enough statement/account/range and occurrence information to handle overlapping imports and reconcile gaps. This is an internal reliability requirement, not a request to build a separate statement-coverage dashboard.

Preserve source attribution with raw data rather than adding more enum values to timeSource. It is not necessary to expose which helper supplied a timestamp in the main list.

### 10.4 Integrity and privacy

- Use a permanent transaction identity independent of user-editable title, nickname, tags and enrichment status.
- Deduplicate against immutable authoritative/source occurrence information, not changed enriched text.
- Keep raw parsed values and parser identity separate from enriched fields. Preserve the underlying information needed to reprocess if rules improve.
- Financial data should remain inside the existing privately managed app and storage; avoid external AI processing and unnecessary third-party disclosure.
- Use existing storage/backup mechanisms as appropriate; do not destroy or migrate existing data without checking compatibility.
- Atomic save and merge operations should prevent partial writes and retain pending work if a save fails.

---

## 11. Acceptance test checklist

Use these scenarios to verify the implementation. The key success condition is that Rahul spends substantially less time managing transactions while the authoritative record stays complete.

### A. Source ingestion and deduplication

- [ ] Existing bank/card parsers continue working. The helper sample opens in a table-only review, invalid files are rejected, and cancelling leaves all rows unimported.
- [ ] Bank/card upload alone generates a preview with the correct date, assumed 12:00 AM, and parser tag; helper upload alone creates no main transactions.
- [ ] All primary statement entries, including fees/charges not present in any helper, are preserved.
- [ ] Import three months, then an overlapping current-month statement, then a six-month statement. Only genuinely new occurrences enter the pending list/main history.
- [ ] Import the identical statement repeatedly, both before and after saving. No duplicate transactions are created.
- [ ] Two genuine same-day, same-value, same-merchant purchases remain two distinct records. Reimporting overlapping ranges does not make the count three or four.
- [ ] Identical-looking purchases on different funding accounts or opposite directions are not merged.
- [ ] A BOB Gold X UPI transaction appearing in BHIM, email and card statement becomes exactly one authoritative transaction; a bank-funded BHIM transaction remains separately identified.
- [ ] A deleted transaction reappears when its statement is reimported.
- [ ] A conflicting existing record raises a blocking dispute instead of being silently overwritten.

### B. Helper matching and enrichment

- [ ] Helper imports support any provider that follows the common JSON format. Enrichment can run once a helper has been reviewed and retained.
- [ ] A unique date/amount match can supply a timestamp. Exact and fuzzy merchant names distinguish competing candidates; assumed midnight is not matching evidence.
- [ ] Helpers outside a reliable match remain retained; no timestamp is invented.
- [ ] One helper occurrence cannot be assigned to two distinct transactions.
- [ ] Multiple plausible matching occurrences or mismatched funding labels generate a red conflict; the user resolves it by row.
- [ ] No helper match yields a yellow non-blocking warning and enriched=false, timeSource=assumed.
- [ ] New merchant defaults are applied on import; successful automatic time match gives enriched=true and timeSource=actual.
- [ ] Statement saved before helper upload: a later import/enrichment within the same account/date scope can update the existing enriched=false transaction without inserting a duplicate.
- [ ] Re-enrichment ignores enriched=true transactions.
- [ ] Editing and saving any transaction manually sets both enriched=true and timeSource=actual, including a preview edit.
- [ ] Individual reset and bulk reset require confirmation and only change enrichment eligibility immediately; later enrichment may overwrite eligible fields.
- [ ] Explicit mark-enriched actions protect records from automatic updates.
- [ ] Enrichment is limited to the uploaded statement scope and does not update unrelated accounts or dates.

### C. Merchants

- [ ] Exact normalised aliases link automatically to a known merchant; unseen statement merchants can be created automatically.
- [ ] No nickname = unknown; adding a nickname changes it to known and updates display across all linked transactions.
- [ ] Aliases are editable using free-text chips and Enter; original aliases remain in transaction JSON.
- [ ] Fuzzy-only matching produces a yellow blocking row, including when all fields are already available.
- [ ] Explicit fuzzy confirmation/rejection resolves the match; no unconfirmed fuzzy result gets committed.
- [ ] Conflicting alias associations cannot silently produce the wrong merchant.
- [ ] Updated title, description, tags and category defaults affect new/eligible enrichment records, not the already-enriched transaction-specific fields.
- [ ] Account/parser tags remain present when merchant tags are applied.
- [ ] Merchant merge wizard requires one primary radio selection, followed by checkbox selection of other merchants only.
- [ ] Final side-by-side edit/review shows aliases, affected transactions and configuration before submission.
- [ ] Merge relinks every historical transaction, preserves original aliases and transaction-specific fields, and removes redundant merchant entries safely.

### D. Workspace, review and persistence

- [ ] Multiple statement uploads pile into the single pending review table.
- [ ] Deduplication covers both committed and pending transactions.
- [ ] Any row can be manually edited in preview.
- [ ] Normal rows, non-blocking yellow warnings, blocking yellow fuzzy warnings and red errors are visually and behaviourally distinct.
- [ ] Final save blocks for unresolved red errors and unconfirmed fuzzy matches, but allows ordinary yellow warnings.
- [ ] Saving non-blocking warnings accepts the review without falsely enriching or changing timeSource.
- [ ] Reload restores the workspace, all manual edits and conflict decisions.
- [ ] Successful final save commits the whole batch then clears the workspace and forms.
- [ ] Failed save leaves the main state unchanged and pending work available for retry.
- [ ] Reject confirms, clears all pending import work, and leaves committed history and retained helpers untouched.

### E. Transaction list and summary

- [x] Separate debit and credit views exist; credits are not lost.
- [x] Transaction list enrichment badges and filters behave correctly.
- [x] Known/unknown merchant, missing fields, date and account tags can be filtered.
- [x] Import/enrichment summary counts are accurate; Open in new tab links show matching filtered records.
- [x] Existing merchant configuration/custom-field functionality and parser behaviour continue working.
- [x] No AI service, SplitSlate mutation, mandatory real-time input or splitting logic is introduced.

---

## 12. Implementation choices and boundaries

The product decisions above are agreed. The following lower-level details were not explicitly fixed in the conversation. Implement conservatively within the existing application; do not reinterpret them as new product requirements.

| Item | Expected handling |
| --- | --- |
| Database schema, APIs, storage format and matching infrastructure | Inspect the existing app first. Reuse compatible components; logical field names in this document are illustrative except the explicitly chosen enrichment and timeSource flags. |
| Existing transaction migration | Inspect current records and the presence/quality of timestamps and metadata. Do not automatically overwrite historically edited values or misclassify legacy records without checking. |
| Exact fuzzy algorithm and threshold | Deterministic local string matching; use conservative candidate thresholds and require explicit review. No AI. |
| Identical statement rows lacking usable reference/time | Occurrence-aware reconciliation; never drop genuine rows. Require manual resolution when identity assignment is ambiguous. |
| Which optional missing fields warrant a yellow warning | Align with existing field validation and desired data richness. Ordinary missing fields remain non-blocking; merchant defaults are optional. |
| Single versus multiple categories | Use existing category implementation. User explicitly wants category/categories configurable, but cardinality was not separately fixed. |
| Merchant deletion outside the merge operation | Not decided. Preserve linked transaction history; do not introduce destructive cascade deletion. |
| Merchant creation during an unfinished import | Suggested implementation: stage new import-generated merchants and associated changes until the batch is accepted, or otherwise ensure reject cannot leave unwanted import effects. The exact staging mechanism was not specified. |
| Confirming a fuzzy match without editing transaction fields | Treat match confirmation as distinct from manual editing of transaction data. Preserve enriched eligibility when no timestamp has been obtained, unless the user also manually saves an edit or explicitly marks it enriched. |
| Status-only Mark as Enriched action | Toggles enriched only. Setting timeSource=actual is required on actual timestamp enrichment/manual transaction edits, not on a mere status toggle. |
| BOB statement layouts and funding identification | Verify whether the two variants have separate or joint statements using the real existing parsers. Never guess based solely on BHIM. |
| Posting-date differences beyond the currently consistent dates | Deferred. Use exact date matching for now; revisit only if actual data demonstrates the issue. |
| Further credit processing, detailed expense reports and CSV export/integration | Deferred. Current task focuses on reliable, rich debit/credit transaction history; SplitSlate remains out of scope. |

### Recommended implementation sequence (not a change to the agreed scope)

1. Inspect current code, parsers, data model, transaction list and merchant UI.
2. Establish preserved raw records, normalised matching data, durable identity/occurrence handling and enrichment flags.
3. Build the two upload paths and persistent single workspace, including safe duplicate detection.
4. Extend merchant defaults, exact/fuzzy alias mapping and merchant merge wizard.
5. Implement helper retention and timestamp enrichment, preview statuses, edit/resolve actions and atomic save/reject.
6. Update debit/credit views, enrichment status actions, filters and summary links.
7. Verify against the acceptance checklist with representative overlapping statements, helper exports and synthetic edge cases before using Rahul's actual financial history.

**Final instruction to the coding agent:** Do not add complexity that requires Rahul to supervise every ordinary transaction. The app should automatically do whatever it can determine reliably, preserve the statement's complete financial history, and only ask him for the decisions it genuinely cannot make safely.
