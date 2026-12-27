import { useMemo, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, CircleAlert } from "lucide-react";
import {
  countedRows, findMoneyBack, findNewMerchants, findPossibleDoubles, findRepeating, findTransfers, findUnusual, formatDateSpan,
  formatWhole, getCoverage, getDailySpending, getDataSpan, getDayParts, getMonthlyTotals, getPaymentSizes, getPeriodOptions,
  getRunningTotals, getWeekdayAverages, groupRows, hasRealTime, medianOf, prepareRows, resolvePeriod, rowsWithin, sumOf,
} from "./analytics.js";
import {
  CategoryMonths, Change, CoverageTable, MonthlyChart, MonthTable, PaceChart, RankedBars, SpendingCalendar,
} from "./AnalyticsCharts.jsx";
import { getMonthDays, monthOf, shiftMonth } from "./calendar.js";
import { Disclosure } from "./Disclosure.jsx";
import { LabelPicker } from "./Labels.jsx";
import Mascot from "./Mascot.jsx";
import { countLabel, DEFAULT_CURRENCY, encodeTransactionIds, formatTransactionDate } from "./transactionData.js";
import { saveAnalyticsSettings } from "./workspace.js";

const views = [["overview", "Overview"], ["spending", "Spending"], ["habits", "Habits"], ["income", "Money in"]];

// Opens exactly the transactions behind a figure.
function transactionsHref(rows, result, page = "expenses") {
  return `#${page}?${new URLSearchParams({ dates: "all", selection: encodeTransactionIds(rows.map(({ id }) => id)), result })}`;
}

const share = (value, total) => (total ? `${Math.round((value / total) * 100)}%` : "0%");

function Card({ title, hint, wide, children }) {
  return (
    <section className="card analytics-card" data-wide={wide || undefined} aria-label={title}>
      <header><h2>{title}</h2>{hint && <p>{hint}</p>}</header>
      {children}
    </section>
  );
}

function Stat({ label, value, children }) {
  return <div className="analytics-stat"><dt>{label}</dt><dd><strong>{value}</strong>{children && <span>{children}</span>}</dd></div>;
}

function Select({ label, value, onChange, children }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="select-wrap">
        <select value={value} onChange={(event) => onChange(event.target.value)}>{children}</select>
        <ChevronDown size={16} />
      </span>
    </label>
  );
}

function PaymentList({ rows, currency, page = "expenses" }) {
  return (
    <ul className="analytics-list">
      {rows.map((row) => (
        <li key={row.id}>
          <a href={transactionsHref([row], "one transaction", page)}>
            <span><strong>{row.title?.trim() || row.merchantName}</strong>
              <small>{formatTransactionDate(row.date)} · {row.accountTag}</small></span>
            <strong>{formatWhole(row.value, currency)}</strong>
          </a>
        </li>
      ))}
    </ul>
  );
}

function CountedPanel({ transfers, settings, taxonomy, currency, onSave }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const { countedTransfers = [], leftOutTagIds = [] } = settings;
  const leftOut = transfers.filter(({ id }) => !countedTransfers.includes(id));
  const tagIds = leftOutTagIds.filter((id) => taxonomy.tags.some((tag) => tag.id === id));
  const summary = [
    leftOut.length && `${countLabel(leftOut.length, "own transfer")} of ${formatWhole(sumOf(leftOut.map(({ debit }) => debit)), currency)}`,
    tagIds.length && countLabel(tagIds.length, "tag"),
  ].filter(Boolean);

  async function save(field, id, add) {
    setPending(true);
    setError("");
    try {
      onSave((await saveAnalyticsSettings(field, id, add)).workspace);
    } catch (error) {
      setError(error.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <Disclosure className="analytics-counted" open={open} onToggle={setOpen}
      label={summary.length ? `Left out of totals: ${summary.join(" and ")}` : "Choose what to leave out of totals"}>
      <div className="analytics-counted-body">
        <h3>Money between your own accounts</h3>
        <p className="field-hint">
          A payment that reaches another of your accounts within 5 days, for the same amount, is usually a card bill or a transfer.
          It is left out so that nothing is counted twice. Your saved transactions do not change.
        </p>
        {transfers.length ? (
          <ul className="analytics-transfers">
            {transfers.map(({ id, debit, credit }) => {
              const counted = countedTransfers.includes(id);
              return (
                <li key={id}>
                  <span><strong>{formatWhole(debit.value, currency)}</strong> {debit.accountTag} to {credit.accountTag}
                    <small>{formatTransactionDate(debit.date)} · {debit.merchantName}</small></span>
                  <button type="button" className="button secondary" disabled={pending}
                    aria-label={`${counted ? "Leave out" : "Count"} ${formatWhole(debit.value, currency)} from ${debit.accountTag} on ${formatTransactionDate(debit.date)}`}
                    onClick={() => save("countedTransfers", id, !counted)}>{counted ? "Leave out" : "Count it"}</button>
                </li>
              );
            })}
          </ul>
        ) : <p className="field-hint">None found in this period.</p>}
        <LabelPicker kind="tags" label="Also leave out these tags" labels={taxonomy.tags} selectedIds={tagIds} disabled={pending}
          onSelect={(id) => save("leftOutTagIds", id, true)} onRemove={(id) => save("leftOutTagIds", id, false)} />
        {error && <p className="notice error" role="alert"><CircleAlert size={18} /> {error}</p>}
      </div>
    </Disclosure>
  );
}

function getNotices({ debits, allDebits, categories, repeating, period, currency }) {
  const money = (value) => formatWhole(value, currency);
  const on = (row) => `${row.merchantName} on ${formatTransactionDate(row.date)}`;
  const doubles = findPossibleDoubles(debits).slice(0, 3).map(({ key, rows }) => ({
    key, rows, title: "Possible double charge",
    text: `${rows.length} payments of ${money(rows[0].value)} to ${on(rows[0])}.`,
  }));
  const unusual = findUnusual(debits, allDebits).slice(0, 3).map(({ row, usual }) => ({
    key: `unusual:${row.id}`, rows: [row], title: "Larger than usual",
    text: `${money(row.value)} to ${on(row)}. You usually pay about ${money(usual)} there.`,
  }));
  const prices = repeating.filter(({ change, latest }) => change && latest.date >= period.from).slice(0, 3)
    .map(({ key, name, change, latest, rows }) => ({
      key: `price:${key}`, rows, title: change > 0 ? "Price went up" : "Price went down",
      text: `${name} went from ${money(latest.value - change)} to ${money(latest.value)}.`,
    }));
  const moved = period.previous ? categories.filter(({ key, value, previous, rows }) =>
    key && previous && rows.length && Math.abs(value - previous) >= Math.max(500_00, previous * 0.2)) : [];
  const byChange = [...moved].sort((a, b) => (b.value - b.previous) - (a.value - a.previous));
  const changes = [...new Set([byChange[0], byChange.at(-1)])].filter(Boolean).map(({ key, name, value, previous, rows }) => ({
    key: `category:${key}`, rows, title: `${name} is ${value > previous ? "up" : "down"}`,
    text: `${money(Math.abs(value - previous))} ${value > previous ? "more" : "less"} than ${period.previous.label}.`,
  }));
  return [...doubles, ...unusual, ...prices, ...changes];
}

function Overview({ data }) {
  const { currency, period, span, debits, credits, previousDebits, previousCredits, moneyBack, counted, allDebits, imports, onPeriodChange } = data;
  const [showTable, setShowTable] = useState(false);
  const spent = sumOf(debits);
  const income = sumOf(credits);
  const back = sumOf(moneyBack);
  const notices = getNotices(data);
  const firstMonth = span.months[0];
  const chartMonths = span.months.filter((month) => month <= period.endMonth).slice(-12);
  const tableMonths = span.months.filter((month) => month <= period.endMonth && (month >= period.startMonth || chartMonths.includes(month)));
  const coverageMonths = span.months.slice(-6).reverse();
  const coverage = getCoverage(imports, coverageMonths);
  const gaps = coverage.reduce((total, { months }) => total + months.filter(({ status }) => status !== "full").length, 0);
  const uncategorised = debits.filter(({ categoryId }) => !categoryId);
  const untimed = debits.filter((row) => !hasRealTime(row));
  const previousMonth = shiftMonth(period.endMonth, -1);
  const pace = period.singleMonth && debits.length > 0 && {
    current: getRunningTotals(allDebits, period.endMonth, period.through),
    previous: previousMonth >= firstMonth ? getRunningTotals(allDebits, previousMonth, `${previousMonth}-31`) : [],
  };

  return (
    <>
      <Card title="Summary" hint={formatDateSpan(period)} wide>
        <div className="analytics-summary">
          <div className="analytics-hero">
            <span>Spent</span>
            <strong>{formatWhole(spent, currency)}</strong>
            {period.previous && <p><Change value={spent} previous={sumOf(previousDebits)} currency={currency} comparedWith={period.previous.label} /></p>}
          </div>
          <dl className="analytics-stats">
            <Stat label="Money in" value={formatWhole(income, currency)}>
              {period.previous && <Change value={income} previous={sumOf(previousCredits)} currency={currency} />}
            </Stat>
            <Stat label="Left over" value={formatWhole(income - spent, currency)}>
              {income > 0 ? `${share(income - spent, income)} of money in` : "No money in for this period"}
            </Stat>
            <Stat label="Average per day" value={formatWhole(spent / period.days, currency)}>Over {countLabel(period.days, "day")}</Stat>
            <Stat label="Payments" value={debits.length}>
              {debits.length > 0 && `Typical payment ${formatWhole(medianOf(debits.map(({ value }) => value)), currency)}`}
            </Stat>
            {back > 0 && <Stat label="Money back" value={formatWhole(back, currency)}>Spent after money back: {formatWhole(spent - back, currency)}</Stat>}
          </dl>
        </div>
      </Card>

      {counted.length > 0 && chartMonths.length > 1 && (
        <Card title="Month by month" hint="Choose a month to open it.">
          <MonthlyChart months={getMonthlyTotals(counted, chartMonths)} period={period} currency={currency} onChoose={onPeriodChange} />
          <Disclosure label="Show as a table" open={showTable} onToggle={setShowTable}>
            <MonthTable months={getMonthlyTotals(counted, tableMonths)} currency={currency} />
          </Disclosure>
        </Card>
      )}
      {pace && (
        <Card title="Spending through the month" hint="The running total, day by day.">
          <PaceChart {...pace} month={period.endMonth} previousMonth={previousMonth} currency={currency}
            dayCount={Math.max(getMonthDays(period.endMonth).days.length, pace.previous.length)} />
        </Card>
      )}

      <Card title="Worth a look">
        {notices.length ? (
          <ul className="analytics-list">
            {notices.map(({ key, rows, title, text }) => (
              <li key={key}><a href={transactionsHref(rows, title.toLowerCase())}>
                <span><strong>{title}</strong><small>{text}</small></span><ChevronRight size={16} aria-hidden="true" />
              </a></li>
            ))}
          </ul>
        ) : <p className="field-hint">Nothing unusual in this period.</p>}
      </Card>

      <Card title="How complete is this?" hint={gaps
        ? "Totals are too low for any month without a full statement."
        : "Every account has statements for these months."}>
        <CoverageTable accounts={coverage} months={coverageMonths} />
        <ul className="analytics-list">
          {uncategorised.length > 0 && <li><a href={transactionsHref(uncategorised, "payments without a category")}>
            <span><strong>{countLabel(uncategorised.length, "payment")} without a category</strong>
              <small>{formatWhole(sumOf(uncategorised), currency)}, {share(sumOf(uncategorised), spent)} of spending</small></span>
            <ChevronRight size={16} aria-hidden="true" /></a></li>}
          {untimed.length > 0 && <li><a href={transactionsHref(untimed, "payments without a real time")}>
            <span><strong>{countLabel(untimed.length, "payment")} without a real time</strong>
              <small>Left out of the time of day chart.</small></span>
            <ChevronRight size={16} aria-hidden="true" /></a></li>}
        </ul>
      </Card>
    </>
  );
}

function Spending({ data }) {
  const { currency, period, span, debits, previousDebits, allDebits, categories, taxonomy, accountTags } = data;
  const spent = sumOf(debits);
  const compare = Boolean(period.previous);

  function toBars(groups, nameOf, colorOf) {
    return groups.filter(({ rows }) => rows.length).map(({ key, value, previous, rows }) => {
      const name = nameOf(key, rows);
      return {
        key, name, value, color: colorOf?.(key),
        detail: `${share(value, spent)} · ${countLabel(rows.length, "payment")}`,
        change: compare && <Change value={value} previous={previous} currency={currency} />,
        href: transactionsHref(rows, `${name}, ${period.label}`),
      };
    });
  }

  const merchants = toBars(groupRows(debits, ({ merchantKey }) => merchantKey, previousDebits), (_, rows) => rows[0].merchantName);
  const accounts = toBars(groupRows(debits, ({ accountTag }) => accountTag, previousDebits), (key) => key);
  const tagsById = new Map(taxonomy.tags.filter(({ name }) => !accountTags.has(name)).map((tag) => [tag.id, tag]));
  const tagKeys = ({ tagIds }) => tagIds.filter((id) => tagsById.has(id));
  const tags = toBars(groupRows(debits, tagKeys, previousDebits), (key) => tagsById.get(key).name, (key) => tagsById.get(key).color);
  const sizes = currency === DEFAULT_CURRENCY ? getPaymentSizes(debits).map(({ key, label, value, rows }) => ({
    key, name: label, value, detail: `${countLabel(rows.length, "payment")} · ${share(rows.length, debits.length)} of all payments`,
    href: rows.length ? transactionsHref(rows, `payments ${label.toLowerCase()}`) : undefined,
  })) : [];
  const months = span.months.filter((month) => month <= period.endMonth).slice(-6).reverse();
  const categoryMonths = groupRows(allDebits.filter(({ date }) => months.includes(monthOf(date))), ({ categoryId }) => categoryId || "")
    .slice(0, 10).map(({ key, rows }) => {
      const byMonth = new Map(groupRows(rows, ({ date }) => monthOf(date)).map((group) => [group.key, group.value]));
      return { key, name: data.categoryName(key), values: months.map((month) => byMonth.get(month) ?? 0) };
    });

  return (
    <>
      <Card title="Categories" hint={compare ? `Changes are against ${period.previous.label}.` : undefined}>
        <RankedBars items={toBars(categories, data.categoryName)} currency={currency} noun="categories" />
      </Card>
      <Card title="Merchants" hint={`${countLabel(merchants.length, "merchant")} paid.`}>
        <RankedBars items={merchants} currency={currency} noun="merchants" />
      </Card>
      {months.length > 1 && categoryMonths.length > 0 && (
        <Card title="Categories month by month" hint="Your 10 largest, newest month first. Darker means more." wide>
          <CategoryMonths categories={categoryMonths} months={months} currency={currency} />
        </Card>
      )}
      <Card title="Biggest payments">
        <PaymentList rows={[...debits].sort((a, b) => b.value - a.value).slice(0, 8)} currency={currency} />
      </Card>
      {sizes.length > 0 && (
        <Card title="Small and large payments" hint="How much of your spending comes from each size.">
          <RankedBars items={sizes} currency={currency} />
        </Card>
      )}
      {accounts.length > 1 && <Card title="Accounts"><RankedBars items={accounts} currency={currency} noun="accounts" /></Card>}
      {tags.length > 0 && (
        <Card title="Tags" hint="A payment with several tags counts under each one.">
          <RankedBars items={tags} currency={currency} noun="tags" />
        </Card>
      )}
    </>
  );
}

function Habits({ data }) {
  const { currency, period, span, debits, allDebits, repeating } = data;
  const dayParts = getDayParts(debits);
  const newMerchants = findNewMerchants(allDebits, period, span.months[0]);
  const active = repeating.filter(({ stopped }) => !stopped);
  const spendingDays = new Set(debits.map(({ date }) => date)).size;
  const hrefFor = (rows, result) => rows.length ? transactionsHref(rows, result) : undefined;

  return (
    <>
      <Card title="Repeating payments" wide hint={active.length
        ? `About ${formatWhole(active.reduce((total, { monthly }) => total + monthly, 0), currency)} a month, from all your payments up to ${formatTransactionDate(period.through)}.`
        : "Payments to the same merchant at a steady interval and of a similar size."}>
        {repeating.length ? (
          <ul className="analytics-list analytics-repeating">
            {repeating.map(({ key, name, cadence, latest, nextDate, stopped, steady, rows }) => (
              <li key={key}><a href={transactionsHref(rows, `repeating payments to ${name}`)}>
                <span><strong>{name}</strong>
                  <small>{cadence} · {stopped ? `Nothing since ${formatTransactionDate(latest.date)}` : `Next around ${formatTransactionDate(nextDate)}`}</small></span>
                <span><strong>{formatWhole(latest.value, currency)}</strong>
                  <small>{stopped ? "May have stopped" : steady ? "Same each time" : "Amount varies"}</small></span>
              </a></li>
            ))}
          </ul>
        ) : <p className="field-hint">None found yet. This needs at least three payments, or two for yearly ones.</p>}
      </Card>
      {period.singleMonth && (
        <Card title="Day by day" hint={`You spent on ${spendingDays} of ${countLabel(period.days, "day")}.`}>
          <SpendingCalendar {...getDailySpending(debits, period.endMonth)} currency={currency} hrefFor={transactionsHref} />
        </Card>
      )}
      <Card title="Days of the week" hint="Average spent on each day, counting days with no spending.">
        <RankedBars currency={currency} items={getWeekdayAverages(debits, period).map(({ key, label, value, rows }) => ({
          key, name: label, value, detail: countLabel(rows.length, "payment"), href: hrefFor(rows, `${label} payments`),
        }))} />
      </Card>
      <Card title="Time of day" hint={`Based on ${dayParts.timed} of ${countLabel(debits.length, "payment")} with a real time.`}>
        {dayParts.timed ? (
          <RankedBars currency={currency} items={dayParts.parts.map(({ key, label, hint, value, rows }) => ({
            key, name: label, value, detail: `${hint} · ${countLabel(rows.length, "payment")}`, href: hrefFor(rows, `${label.toLowerCase()} payments`),
          }))} />
        ) : <p className="field-hint">Add helper data on Statement imports to give payments a real time.</p>}
      </Card>
      {newMerchants.length > 0 && (
        <Card title="New this period" hint={`${countLabel(newMerchants.length, "merchant")} you had not paid before.`}>
          <RankedBars currency={currency} limit={5} noun="merchants" items={newMerchants.map(({ key, value, rows }) => ({
            key, name: rows[0].merchantName, value, detail: countLabel(rows.length, "payment"),
            href: transactionsHref(rows, `payments to ${rows[0].merchantName}`),
          }))} />
        </Card>
      )}
    </>
  );
}

function Income({ data }) {
  const { currency, period, credits, previousCredits, moneyBack } = data;
  const income = sumOf(credits);
  if (!credits.length) {
    return <Card title="Money in" wide><p className="field-hint">No money came in during this period, apart from anything left out of totals.</p></Card>;
  }
  function toBars(groups, nameOf) {
    return groups.filter(({ rows }) => rows.length).map(({ key, value, previous, rows }) => ({
      key, name: nameOf(key, rows), value, detail: `${share(value, income)} · ${countLabel(rows.length, "credit")}`,
      change: period.previous && <Change value={value} previous={previous} currency={currency} />,
      href: transactionsHref(rows, `money from ${nameOf(key, rows)}`, "credits"),
    }));
  }
  const accounts = toBars(groupRows(credits, ({ accountTag }) => accountTag, previousCredits), (key) => key);
  return (
    <>
      <Card title="Where it came from" hint={`${formatWhole(income, currency)} from ${countLabel(credits.length, "credit")}.`}>
        <RankedBars pink currency={currency} noun="sources"
          items={toBars(groupRows(credits, ({ merchantKey }) => merchantKey, previousCredits), (_, rows) => rows[0].merchantName)} />
      </Card>
      <Card title="Largest amounts">
        <PaymentList rows={[...credits].sort((a, b) => b.value - a.value).slice(0, 8)} currency={currency} page="credits" />
      </Card>
      {accounts.length > 1 && <Card title="Received in"><RankedBars pink items={accounts} currency={currency} noun="accounts" /></Card>}
      {moneyBack.length > 0 && (
        <Card title="Money back" hint={`${formatWhole(sumOf(moneyBack), currency)} from merchants you had paid, such as refunds and cashback.`}>
          <PaymentList rows={[...moneyBack].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8)} currency={currency} page="credits" />
        </Card>
      )}
    </>
  );
}

const panels = { overview: Overview, spending: Spending, habits: Habits, income: Income };

export default function Analytics({ history, workspace, params, onParamsChange, onSave }) {
  const { merchants, categories, tags, imports, analytics: settings = {} } = workspace;
  const allRows = useMemo(() => prepareRows(history, merchants), [history, merchants]);
  const allTransfers = useMemo(() => findTransfers(allRows), [allRows]);
  if (!allRows.length) {
    return (
      <section className="card empty-state transaction-empty">
        <Mascot pose="asleep" />
        <strong>Nothing to analyse yet</strong>
        <p>Save a statement import and your spending appears here.</p>
      </section>
    );
  }

  const currencies = groupRows(allRows, ({ currency }) => currency).sort((a, b) => b.rows.length - a.rows.length).map(({ key }) => key);
  const currency = currencies.includes(params.get("currency")) ? params.get("currency") : currencies[0];
  const rows = allRows.filter((row) => row.currency === currency);
  const accountTags = new Set(rows.map(({ accountTag }) => accountTag));
  const account = accountTags.has(params.get("account")) ? params.get("account") : "";
  const transfers = allTransfers.filter(({ debit }) => debit.currency === currency);
  const counted = countedRows(rows, transfers, settings).filter(({ accountTag }) => !account || accountTag === account);
  const span = getDataSpan(rows);
  const period = resolvePeriod(params.get("period"), span);
  const allDebits = counted.filter(({ direction }) => direction === "debit");
  const allCredits = counted.filter(({ direction }) => direction === "credit");
  const debits = rowsWithin(allDebits, period);
  const credits = rowsWithin(allCredits, period);
  const previousDebits = rowsWithin(allDebits, period.previous);
  const categoryNames = new Map(categories.map(({ id, title }) => [id, title]));
  const categoryName = (id) => categoryNames.get(id) ?? "No category";
  const categoryGroups = groupRows(debits, ({ categoryId }) => categoryNames.has(categoryId) ? categoryId : "", previousDebits)
    .map((group) => ({ ...group, name: categoryName(group.key) }));
  const view = Object.hasOwn(panels, params.get("view") ?? "") ? params.get("view") : "overview";
  const Panel = panels[view];
  const monthIndex = period.singleMonth ? span.months.indexOf(period.key) : -1;
  const periodTransfers = transfers.filter(({ debit, credit }) => rowsWithin([debit, credit], period).length > 0 &&
    (!account || debit.accountTag === account || credit.accountTag === account));

  function withParam(name, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    return next;
  }
  const change = (name, value) => onParamsChange(withParam(name, value));
  const onPeriodChange = (value) => change("period", value);

  const data = {
    currency, period, span, counted, debits, credits, previousDebits, allDebits, imports, accountTags, categoryName, onPeriodChange,
    previousCredits: rowsWithin(allCredits, period.previous),
    moneyBack: findMoneyBack(credits, allDebits),
    repeating: findRepeating(allDebits, period.through),
    categories: categoryGroups,
    taxonomy: { categories, tags },
  };

  return (
    <div className="analytics">
      <nav className="page-tabs analytics-tabs" aria-label="Analytics views">
        {views.map(([id, label]) => (
          <a key={id} href={`#analytics?${withParam("view", id === "overview" ? "" : id)}`} aria-current={view === id ? "page" : undefined}>{label}</a>
        ))}
      </nav>
      <div className="card analytics-controls">
        <div className="analytics-filters" role="group" aria-label="Analytics filters">
          <div className="analytics-period">
            <button type="button" className="icon-button" aria-label="Previous month" disabled={monthIndex < 1}
              onClick={() => onPeriodChange(span.months[monthIndex - 1])}><ChevronLeft size={20} /></button>
            <Select label="Period" value={period.key} onChange={onPeriodChange}>
              {getPeriodOptions(span).map(({ label, options }) => (
                <optgroup key={label} label={label}>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</optgroup>
              ))}
            </Select>
            <button type="button" className="icon-button" aria-label="Next month"
              disabled={monthIndex < 0 || monthIndex === span.months.length - 1}
              onClick={() => onPeriodChange(span.months[monthIndex + 1])}><ChevronRight size={20} /></button>
          </div>
          {accountTags.size > 1 && (
            <Select label="Account" value={account} onChange={(value) => change("account", value)}>
              <option value="">All accounts</option>
              {[...accountTags].sort().map((name) => <option key={name} value={name}>{name}</option>)}
            </Select>
          )}
          {currencies.length > 1 && (
            <Select label="Currency" value={currency} onChange={(value) => change("currency", value)}>
              {currencies.map((code) => <option key={code} value={code}>{code}</option>)}
            </Select>
          )}
        </div>
        <CountedPanel transfers={periodTransfers} settings={settings} taxonomy={data.taxonomy} currency={currency} onSave={onSave} />
      </div>
      {view === "spending" && !debits.length ? (
        <section className="card empty-state transaction-empty">
          <Mascot pose="confused" />
          <strong>No spending in this period</strong>
          <p>Choose another period or account.</p>
        </section>
      ) : <div className="analytics-grid" key={view}><Panel data={data} /></div>}
    </div>
  );
}
