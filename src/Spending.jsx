import { useMemo, useState, useSyncExternalStore } from "react";
import { ChevronDown, ReceiptText, Search } from "lucide-react";
import { getCurrentMonth, readDateRange, writeDateRange } from "./calendar.js";
import DateRangeCalendar from "./DateRangeCalendar.jsx";
import { Collapse, Disclosure, DisclosureArrow } from "./Disclosure.jsx";
import { LabelPicker } from "./Labels.jsx";
import Mascot from "./Mascot.jsx";
import { applyFilter, clearFilter } from "./savedFilters.js";
import SavedFilters from "./SavedFilters.jsx";
import SelectableExpenses from "./ExpenseBulkActions.jsx";
import {
  compareExpenseAmounts, countLabel, decodeTransactionIds, formatTransactionDate, getMerchantGroups, getMerchantKey,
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

const enrichmentLabels = { enriched: "Enriched", unenriched: "Not enriched" };
const familiarityLabels = { known: "Known merchants", unknown: "Unknown merchants" };
const missingLabels = {
  any: "Any missing field", title: "Missing title", description: "Missing description", categoryId: "Missing category",
};
const advancedKeys = ["parser", "enrichment", "familiarity", "missing"];

// Matches the phone layout in styles.css.
const phoneLayout = matchMedia("(max-width: 700px)");

function subscribeToPhoneLayout(onChange) {
  phoneLayout.addEventListener("change", onChange);
  return () => phoneLayout.removeEventListener("change", onChange);
}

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

export function Expenses({ rows, direction, merchants, taxonomy, parserTagIds, savedFilters, params, onParamsChange, onMerchantSave }) {
  const [search, setSearch] = useState("");
  const [resetCount, setResetCount] = useState(0);
  const credit = direction === "credit";
  const itemName = credit ? "credit" : "expense";
  const page = credit ? "#credits" : "#expenses";
  const plural = credit ? "credits" : "expenses";
  const groups = useMemo(() => getMerchantGroups(rows, merchants), [rows, merchants]);
  const merchantsByKey = useMemo(() => new Map(groups.map((merchant) => [merchant.key, merchant])), [groups]);
  const parsers = useMemo(() => new Map(rows.map(({ parserId, parserName }) => [parserId, parserName])), [rows]);
  const dates = useMemo(() => [...new Set(rows.map(({ date }) => date))], [rows]);
  const query = getMerchantKey(search);
  const merchant = params.get("merchant") ?? "";
  const parser = params.get("parser") ?? "";
  const currentMonth = getCurrentMonth();
  const range = readDateRange(params, dates, currentMonth);
  const { from, through } = range;
  const tagIds = params.getAll("tag");
  // Parser tags name the accounts, so they come first. Each part is in alphabetical order.
  const sortedTags = taxonomy.tags.map((tag) => ({ ...tag, group: parserTagIds.has(tag.id) ? "parser" : "other" }))
    .sort((a, b) => b.group.localeCompare(a.group) || a.name.localeCompare(b.name));
  const tagOptions = [...sortedTags, ...tagIds.filter((id) => !taxonomy.tags.some((tag) => tag.id === id))
    .map((id) => ({ id, name: "Unavailable tag", color: "#8a8198" }))];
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
  const advancedFilters = [parser, enrichment, familiarity, missing];
  const filters = [query, tagIds.join(), merchant, selectionParam, ...advancedFilters];
  // Phones fold the filters behind a button so the list starts sooner.
  const [showFilters, setShowFilters] = useState(false);
  const onPhone = useSyncExternalStore(subscribeToPhoneLayout, () => phoneLayout.matches);
  const filtersOpen = !onPhone || showFilters;
  const activeFilters = [tagIds.join(), merchant, sort !== "newest", ...advancedFilters].filter(Boolean).length;
  const [showMore, setShowMore] = useState(() => advancedFilters.some(Boolean));
  const filterKey = [...filters, from, through];
  const filtering = filters.some(Boolean);
  const filteredRows = rows.filter((row) => {
    const group = merchantsByKey.get(row.merchantId);
    const known = Boolean(group.details?.nickname?.trim());
    return (!merchant || row.merchantId === merchant) &&
      (!parser || row.parserId === parser) &&
      row.date >= from && row.date <= through &&
      (!tagIds.length || tagIds.some((id) => row.tagIds.includes(id))) &&
      (!enrichment || row.enriched === (enrichment === "enriched")) &&
      (!familiarity || known === (familiarity === "known")) &&
      (!missing || (missing === "any" ? detailFields.some((field) => !row[field].trim()) : !row[missing].trim())) &&
      (!importedIds || importedIds.has(row.id)) &&
      (!query || [row.title, row.description, row.merchantAlias, group.name, row.parserName, row.sourceFile]
        .some((text) => getMerchantKey(text).includes(query)));
  }).sort(expenseSorts[sort].compare);
  const canReset = filtering || range.type !== "current" || sort !== "newest";
  const noMatches = rows.length > 0 || filtering;

  function changeFilter(name, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    onParamsChange(next);
  }

  function changeTags(ids) {
    const next = new URLSearchParams(params);
    next.delete("tag");
    for (const id of ids) next.append("tag", id);
    onParamsChange(next);
  }

  function describeFilter(filter) {
    const saved = new URLSearchParams(filter.params);
    const parts = [];
    const add = (key, describe) => saved.has(key) && parts.push(describe(saved.get(key)));
    if (filter.search) parts.push(`Search “${filter.search}”`);
    add("parser", (id) => parsers.get(id) ?? "Unavailable parser");
    add("merchant", (id) => merchantsByKey.get(id)?.name ?? merchants.find((entry) => entry.id === id)?.name ?? "Unavailable merchant");
    for (const id of saved.getAll("tag")) parts.push(taxonomy.tags.find((tag) => tag.id === id)?.name ?? "Unavailable tag");
    add("enrichment", (value) => enrichmentLabels[value] ?? value);
    add("familiarity", (value) => familiarityLabels[value] ?? value);
    add("missing", (value) => missingLabels[value] ?? value);
    add("sort", (value) => expenseSorts[value]?.label ?? value);
    if (filter.dates !== null) {
      const savedRange = readDateRange(new URLSearchParams(filter.dates), dates, currentMonth);
      parts.push(filter.dates === "dates=all" ? "All time" : savedRange.type === "current" ? "This month"
        : `${formatTransactionDate(savedRange.from)} to ${formatTransactionDate(savedRange.through)}`);
    }
    return parts.join(" · ");
  }

  function applySavedFilter(filter) {
    setSearch(filter.search);
    if (advancedKeys.some((key) => new URLSearchParams(filter.params).has(key))) setShowMore(true);
    onParamsChange(applyFilter(filter, params));
  }

  function clearSavedFilter(filter) {
    setSearch("");
    onParamsChange(clearFilter(filter, params));
  }

  function resetFilters() {
    setSearch("");
    setResetCount(resetCount + 1);
    onParamsChange(new URLSearchParams());
  }

  return (
    <>
      {(rows.length > 0 || canReset) && (
        <DateRangeCalendar key={resetCount} range={range} dates={dates} itemName={plural} currentMonth={currentMonth}
          onChange={(value) => onParamsChange(writeDateRange(params, value, currentMonth))} />
      )}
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
        {(rows.length > 0 || canReset || savedFilters.length > 0) && (
          <SavedFilters filters={savedFilters} params={params} search={search} datesChosen={range.type !== "current"}
            describe={describeFilter} onApply={applySavedFilter} onClear={clearSavedFilter} onSave={onMerchantSave} />
        )}
        {(rows.length > 0 || canReset) && (
          <div className="expense-filters" role="group" aria-label={credit ? "Credit filters" : "Expense filters"}>
            <label className="field expense-search">
              <span className="field-label">Search {plural}</span>
              <span className="search-wrap">
                <Search size={16} />
                <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Merchant, description, parser, or PDF" />
              </span>
            </label>
            <button type="button" className="button secondary filter-toggle" aria-expanded={showFilters}
              onClick={() => setShowFilters(!showFilters)}>
              <DisclosureArrow /> Filters
              {activeFilters > 0 && <span className="count-badge">{activeFilters}<span className="sr-only"> active</span></span>}
            </button>
            <Collapse open={filtersOpen} className="expense-filter-panel">
              <div className="expense-filter-fields">
                <LabelPicker kind="tags" labels={tagOptions} selectedIds={tagIds} openOnFocus
                  onSelect={(id) => changeTags([...tagIds, id])}
                  onRemove={(id) => changeTags(tagIds.filter((tagId) => tagId !== id))} />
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
            </Collapse>
          </div>
        )}
        {(rows.length > 0 || filtering) && (
          <Collapse open={filtersOpen}>
            <Disclosure className="transaction-filters" label="More filters" open={showMore} onToggle={setShowMore}>
              <div className="transaction-filter-fields">
                <ExpenseSelect label="Parser" value={parser} onChange={(value) => changeFilter("parser", value)}>
                  <option value="">All parsers</option>
                  {parser && !parsers.has(parser) && <option value={parser}>Unavailable parser</option>}
                  {[...parsers].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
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
            </Disclosure>
          </Collapse>
        )}
        {(merchant || importedIds) && (
          <div className="filter-note">
            {importedIds && <p className="field-hint">Showing {result || "transactions from the import summary"}.</p>}
            <a href={`${page}?dates=all`} className="text-link" onClick={() => setSearch("")}>Show all {plural}</a>
          </div>
        )}
        <SelectableExpenses key={JSON.stringify(filterKey)}
          rows={filteredRows} itemName={itemName} merchantsByKey={merchantsByKey} taxonomy={taxonomy} onSave={onMerchantSave}
          empty={(
            <div className="empty-state transaction-empty">
              <Mascot pose={noMatches ? "confused" : "asleep"} />
              <strong>{noMatches ? `No matching ${plural}` : `No saved ${plural} yet`}</strong>
              <p>{noMatches ? filtering ? "Change your search, dates or filters."
                : `Nothing from ${formatTransactionDate(from)} to ${formatTransactionDate(through)}. Try other dates or All time.`
                : `${credit ? "Credit" : "Debit"} transactions appear here after you save a statement import.`}</p>
            </div>
          )} />
      </section>
    </>
  );
}
