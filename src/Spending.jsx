import { useMemo, useState } from "react";
import { ChevronDown, ReceiptText, Search } from "lucide-react";
import SelectableExpenses from "./ExpenseBulkActions.jsx";
import {
  compareExpenseAmounts, countLabel, formatExpenseMonth, getMerchantGroups, getMerchantKey,
  getSpendingTotals,
} from "./transactionData.js";

const newestFirst = (a, b) => b.date.localeCompare(a.date);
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

export function Expenses({ rows, merchantDetails, taxonomy, params, onParamsChange, onMerchantSave }) {
  const [search, setSearch] = useState("");
  const merchants = useMemo(() => getMerchantGroups(rows, merchantDetails), [rows, merchantDetails]);
  const merchantsByKey = useMemo(() => new Map(merchants.map((merchant) => [merchant.key, merchant])), [merchants]);
  const parsers = useMemo(() => new Map(rows.map(({ parserId, parserName }) => [parserId, parserName])), [rows]);
  const months = useMemo(() => [...new Set(rows.map(({ date }) => date.slice(0, 7)))].sort().reverse(), [rows]);
  const query = getMerchantKey(search);
  const merchant = params.get("merchant") ?? "";
  const parser = params.get("parser") ?? "";
  const month = params.get("month") ?? "";
  const requestedSort = params.get("sort");
  const sort = Object.hasOwn(expenseSorts, requestedSort) ? requestedSort : "newest";
  const merchantName = merchantsByKey.get(merchant)?.name;
  const expenses = rows.filter((row) => {
    const key = getMerchantKey(row.description);
    const group = merchantsByKey.get(key);
    return (!merchant || key === merchant) &&
      (!parser || row.parserId === parser) &&
      (!month || row.date.slice(0, 7) === month) &&
      (!query || [row.description, group.title, group.name, row.parserName, row.sourceFile]
        .some((text) => getMerchantKey(text).includes(query)));
  }).sort(expenseSorts[sort].compare);
  const canReset = Boolean(search || merchant || parser || month || sort !== "newest");
  const noMatches = rows.length > 0 || Boolean(merchant || parser || month);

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
        <span className="heading-icon mint"><ReceiptText size={21} /></span>
        <div>
          <h2 id="expenses-title">{merchant ? `Expenses at ${merchantName ?? merchant}` : "All expenses"}</h2>
          <p aria-live="polite">{countLabel(expenses.length, "expense")}</p>
        </div>
        {expenses.length > 0 && (
          <div className="spending-total">
            <span>Total spent</span>
            <strong>{getSpendingTotals(expenses).join(" · ")}</strong>
          </div>
        )}
      </div>
      {(rows.length > 0 || canReset) && (
        <div className="expense-filters" role="group" aria-label="Expense filters">
          <label className="field expense-search">
            <span className="field-label">Search expenses</span>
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
            {merchants.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
          </ExpenseSelect>
          <ExpenseSelect label="Sort by" wideOnSmallPhones value={sort} onChange={(value) => changeFilter("sort", value === "newest" ? "" : value)}>
            {Object.entries(expenseSorts).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
          </ExpenseSelect>
          <button type="button" className="button secondary" onClick={resetFilters} disabled={!canReset}>Reset</button>
        </div>
      )}
      {merchant && (
        <div className="filter-note">
          <a href="#expenses" className="text-link" onClick={() => setSearch("")}>Show all expenses</a>
        </div>
      )}
      <SelectableExpenses key={JSON.stringify([query, merchant, parser, month])}
        rows={expenses} merchantsByKey={merchantsByKey} taxonomy={taxonomy} onSave={onMerchantSave}
        empty={(
          <div className="empty-state transaction-empty">
            <span className="empty-icon"><ReceiptText size={22} /></span>
            <strong>{noMatches ? "No matching expenses" : "No saved expenses yet"}</strong>
            <p>{noMatches ? "Change your search or clear the filters." : "Debit transactions appear here after you save a statement import."}</p>
          </div>
        )} />
    </section>
  );
}
