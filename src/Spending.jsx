import { useMemo, useState } from "react";
import { ChevronDown, ReceiptText, Search } from "lucide-react";
import Mascot from "./Mascot.jsx";
import SelectableExpenses from "./ExpenseBulkActions.jsx";
import {
  compareExpenseAmounts, countLabel, decodeTransactionIds, formatExpenseMonth, getMerchantGroups, getMerchantKey,
  getSpendingTotals,
} from "./transactionData.js";

const newestFirst = (a, b) => b.date.localeCompare(a.date);
const detailFields = ["title", "description", "categoryId"];
const expenseSorts = {
  newest: { label: "Newest first", compare: newestFirst },
  oldest: { label: "Oldest first", compare: (a, b) => newestFirst(b, a) },
  highest: { label: "Highest amount", compare: (a, b) => compareExpenseAmounts(b, a) || newestFirst(a, b) },
  lowest: { label: "Lowest amount", compare: (a, b) => compareExpenseAmounts(a, b) || newestFirst(a, b) },
};

function ExpenseSelect({ label, wideOnSmallPhones = false, value, onChange, children }) {
  return (
    <label className={wideOnSmallPhones ? "field expense-wide" : "field"}>
      <span className="field-label">{label}</span>
      <span className="select-wrap">
        <select value={value} onChange={(event) => onChange(event.target.value)}>{children}</select>
        <ChevronDown size={16} />
      </span>
    </label>
  );
}

export function Expenses({ rows, direction, merchants, taxonomy, params, onParamsChange, onMerchantSave }) {
  const [search, setSearch] = useState("");
  const credit = direction === "credit";
  const itemName = credit ? "credit" : "expense";
  const page = credit ? "#credits" : "#expenses";
  const plural = credit ? "credits" : "expenses";
  const groups = useMemo(() => getMerchantGroups(rows, merchants), [rows, merchants]);
  const merchantsByKey = useMemo(() => new Map(groups.map((merchant) => [merchant.key, merchant])), [groups]);
  const parsers = useMemo(() => new Map(rows.map(({ parserId, parserName }) => [parserId, parserName])), [rows]);
  const accounts = useMemo(() => [...new Set(rows.map(({ accountTag }) => accountTag))].sort(), [rows]);
  const months = useMemo(() => [...new Set(rows.map(({ date }) => date.slice(0, 7)))].sort().reverse(), [rows]);
  const query = getMerchantKey(search);
  const merchant = params.get("merchant") ?? "";
  const parser = params.get("parser") ?? "";
  const month = params.get("month") ?? "";
  const from = params.get("from") ?? "";
  const through = params.get("through") ?? "";
  const account = params.get("account") ?? "";
  const tag = params.get("tag") ?? "";
  const enrichment = params.get("enrichment") ?? "";
  const familiarity = params.get("familiarity") ?? "";
  const requestedMissing = params.get("missing");
  const missing = requestedMissing === "any" || detailFields.includes(requestedMissing) ? requestedMissing : "";
  const result = params.get("result") ?? "";
  const selectionParam = params.get("selection");
  const importedIds = selectionParam === null ? null : decodeTransactionIds(selectionParam);
  const requestedSort = params.get("sort");
  const sort = Object.hasOwn(expenseSorts, requestedSort) ? requestedSort : "newest";
  const merchantName = merchantsByKey.get(merchant)?.name;
  const advancedFilters = [from, through, account, tag, enrichment, familiarity, missing];
  const filterKey = [query, merchant, parser, month, selectionParam, ...advancedFilters];
  const filtering = filterKey.some(Boolean);
  const invalidDates = from && through && from > through;
  const filteredRows = rows.filter((row) => {
    const group = merchantsByKey.get(row.merchantId);
    const known = Boolean(group.details?.nickname?.trim());
    return (!merchant || row.merchantId === merchant) &&
      (!parser || row.parserId === parser) &&
      (!month || row.date.slice(0, 7) === month) &&
      (!from || row.date >= from) && (!through || row.date <= through) &&
      (!account || row.accountTag === account) &&
      (!tag || row.tagIds.includes(tag)) &&
      (!enrichment || row.enriched === (enrichment === "enriched")) &&
      (!familiarity || known === (familiarity === "known")) &&
      (!missing || (missing === "any" ? detailFields.some((field) => !row[field].trim()) : !row[missing].trim())) &&
      (!importedIds || importedIds.has(row.id)) &&
      (!query || [row.title, row.description, row.merchantAlias, group.name, row.parserName, row.sourceFile]
        .some((text) => getMerchantKey(text).includes(query)));
  }).sort(expenseSorts[sort].compare);
  const canReset = filtering || sort !== "newest";
  const noMatches = rows.length > 0 || filtering;

  function changeFilter(name, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    onParamsChange(next);
  }

  function resetFilters() {
    setSearch("");
    onParamsChange(new URLSearchParams());
  }

  return (
    <section className="card" aria-labelledby="expenses-title">
      <div className="card-heading spending-heading">
        <span className="heading-icon pink"><ReceiptText size={21} /></span>
        <div>
          <h2 id="expenses-title">{merchant ? `${credit ? "Credits" : "Expenses"} at ${merchantName ?? merchant}` : `All ${plural}`}</h2>
          <p aria-live="polite">{countLabel(filteredRows.length, itemName)}</p>
        </div>
        {filteredRows.length > 0 && (
          <div className="spending-total">
            <span>{credit ? "Total credited" : "Total spent"}</span>
            <strong>{getSpendingTotals(filteredRows).join(" · ")}</strong>
          </div>
        )}
      </div>
      {(rows.length > 0 || canReset) && (
        <div className="expense-filters" role="group" aria-label={credit ? "Credit filters" : "Expense filters"}>
          <label className="field expense-search">
            <span className="field-label">Search {plural}</span>
            <span className="search-wrap">
              <Search size={16} />
              <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Merchant, description, parser, or PDF" />
            </span>
          </label>
          <ExpenseSelect label="Month" wideOnSmallPhones value={month} onChange={(value) => changeFilter("month", value)}>
            <option value="">All months</option>
            {month && !months.includes(month) && <option value={month}>Unavailable month</option>}
            {months.map((option) => <option key={option} value={option}>{formatExpenseMonth(option)}</option>)}
          </ExpenseSelect>
          <ExpenseSelect label="Parser" value={parser} onChange={(value) => changeFilter("parser", value)}>
            <option value="">All parsers</option>
            {parser && !parsers.has(parser) && <option value={parser}>Unavailable parser</option>}
            {[...parsers].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </ExpenseSelect>
          <ExpenseSelect label="Merchant" value={merchant} onChange={(value) => changeFilter("merchant", value)}>
            <option value="">All merchants</option>
            {merchant && !merchantName && <option value={merchant}>{merchant}</option>}
            {groups.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
          </ExpenseSelect>
          <ExpenseSelect label="Sort by" wideOnSmallPhones value={sort} onChange={(value) => changeFilter("sort", value === "newest" ? "" : value)}>
            {Object.entries(expenseSorts).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
          </ExpenseSelect>
          <button type="button" className="button secondary" onClick={resetFilters} disabled={!canReset}>Reset</button>
        </div>
      )}
      {(rows.length > 0 || filtering) && (
        <details className="transaction-filters" open={advancedFilters.some(Boolean) || undefined}>
          <summary>More filters</summary>
          <div className="transaction-filter-fields">
            <label className="field">
              <span className="field-label">From date</span>
              <input type="date" value={from} onChange={(event) => changeFilter("from", event.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Through date</span>
              <input type="date" value={through} onChange={(event) => changeFilter("through", event.target.value)} />
            </label>
            <ExpenseSelect label="Account tag" value={account} onChange={(value) => changeFilter("account", value)}>
              <option value="">All accounts</option>
              {account && !accounts.includes(account) && <option value={account}>{account}</option>}
              {accounts.map((name) => <option key={name} value={name}>{name}</option>)}
            </ExpenseSelect>
            <ExpenseSelect label="Classification tag" value={tag} onChange={(value) => changeFilter("tag", value)}>
              <option value="">All tags</option>
              {tag && !taxonomy.tags.some(({ id }) => id === tag) && <option value={tag}>Unavailable tag</option>}
              {taxonomy.tags.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </ExpenseSelect>
            <ExpenseSelect label="Enrichment status" value={enrichment} onChange={(value) => changeFilter("enrichment", value)}>
              <option value="">Any status</option>
              <option value="enriched">Enriched</option>
              <option value="unenriched">Not enriched</option>
            </ExpenseSelect>
            <ExpenseSelect label="Merchant familiarity" value={familiarity} onChange={(value) => changeFilter("familiarity", value)}>
              <option value="">Any merchant</option>
              <option value="known">Known (has a nickname)</option>
              <option value="unknown">Unknown (no nickname)</option>
            </ExpenseSelect>
            <ExpenseSelect label="Missing field" value={missing} onChange={(value) => changeFilter("missing", value)}>
              <option value="">All transactions</option>
              <option value="any">Any missing field</option>
              <option value="title">Missing title</option>
              <option value="description">Missing description</option>
              <option value="categoryId">Missing category</option>
            </ExpenseSelect>
          </div>
          {invalidDates && <p className="field-hint" role="alert">Choose an end date on or after the start date.</p>}
        </details>
      )}
      {(merchant || importedIds) && (
        <div className="filter-note">
          {importedIds && <p className="field-hint">Showing {result || "transactions from the import summary"}.</p>}
          <a href={page} className="text-link" onClick={() => setSearch("")}>Show all {plural}</a>
        </div>
      )}
      <SelectableExpenses key={JSON.stringify(filterKey)}
        rows={filteredRows} itemName={itemName} merchantsByKey={merchantsByKey} taxonomy={taxonomy} onSave={onMerchantSave}
        empty={(
          <div className="empty-state transaction-empty">
            <Mascot pose={noMatches ? "confused" : "asleep"} />
            <strong>{noMatches ? `No matching ${plural}` : `No saved ${plural} yet`}</strong>
            <p>{noMatches ? "Change your search or clear the filters."
              : `${credit ? "Credit" : "Debit"} transactions appear here after you save a statement import.`}</p>
          </div>
        )} />
    </section>
  );
}
