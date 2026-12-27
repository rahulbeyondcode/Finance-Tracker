import { useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { axisMax, formatCompact, formatWhole } from "./analytics.js";
import { Disclosure } from "./Disclosure.jsx";
import { countLabel, formatExpenseMonth, formatTransactionDate } from "./transactionData.js";

const shortMonth = (month) => formatExpenseMonth(month).slice(0, 3);

export function Change({ value, previous, currency, comparedWith }) {
  const difference = value - previous;
  if (Math.abs(difference) < 100) return <span className="analytics-change">Same as {comparedWith ?? "before"}</span>;
  const Icon = difference > 0 ? ArrowUp : ArrowDown;
  return (
    <span className="analytics-change">
      <Icon size={13} aria-hidden="true" />
      <span>{formatWhole(Math.abs(difference), currency)} {difference > 0 ? "more" : "less"}
      {previous > 0 && ` (${Math.round(Math.abs(difference / previous) * 100)}%)`}
      {comparedWith && ` than ${comparedWith}`}</span>
    </span>
  );
}

function BarItem({ item, max, currency }) {
  const { name, value, detail, href, color, change } = item;
  const content = (
    <>
      <span className="analytics-bar-name">{color && <i style={{ background: color }} aria-hidden="true" />}{name}</span>
      <strong>{formatWhole(value, currency)}</strong>
      <span className="analytics-bar-track" aria-hidden="true"><span style={{ width: `${max ? (value / max) * 100 : 0}%` }} /></span>
      {(detail || change) && <span className="analytics-bar-detail">{detail}{change}</span>}
    </>
  );
  return <li>{href ? <a href={href}>{content}</a> : <div>{content}</div>}</li>;
}

// Ranked bars. Every bar shows its amount, so no separate table is needed.
export function RankedBars({ items, currency, limit = 8, noun = "items", pink }) {
  const [showAll, setShowAll] = useState(false);
  const max = Math.max(0, ...items.map(({ value }) => value));
  const list = (rows) => (
    <ul className="analytics-bars" data-pink={pink || undefined}>
      {rows.map((item) => <BarItem key={item.key} item={item} max={max} currency={currency} />)}
    </ul>
  );
  return (
    <>
      {list(items.slice(0, limit))}
      {items.length > limit && (
        <Disclosure label={`${items.length - limit} more ${noun}`} open={showAll} onToggle={setShowAll}>
          {list(items.slice(limit))}
        </Disclosure>
      )}
    </>
  );
}

function Axis({ max }) {
  return (
    <div className="analytics-axis" aria-hidden="true">
      {[max, max / 2, 0].map((value) => <span key={value}>{formatCompact(value)}</span>)}
    </div>
  );
}

function LegendItem({ kind, children }) {
  return <span className="analytics-key"><i data-kind={kind} aria-hidden="true" />{children}</span>;
}

export function MonthlyChart({ months, period, currency, onChoose }) {
  const [pointed, setPointed] = useState("");
  const max = axisMax(Math.max(...months.flatMap(({ spent, income }) => [spent, income])));
  const shown = months.find(({ month }) => month === pointed) ?? months.at(-1);
  return (
    <>
      <div className="analytics-legend"><LegendItem kind="spent">Spent</LegendItem><LegendItem kind="income">Money in</LegendItem></div>
      <p className="analytics-readout">
        <strong>{formatExpenseMonth(shown.month)}</strong> {formatWhole(shown.spent, currency)} spent · {formatWhole(shown.income, currency)} in
      </p>
      <div className="analytics-plot">
        <Axis max={max} />
        <div className="analytics-columns" onPointerLeave={() => setPointed("")}>
          {months.map(({ month, spent, income }) => (
            <button type="button" key={month} aria-pressed={period.key === month}
              data-within={(month >= period.startMonth && month <= period.endMonth) || undefined}
              aria-label={`${formatExpenseMonth(month)}: ${formatWhole(spent, currency)} spent, ${formatWhole(income, currency)} in`}
              onPointerEnter={() => setPointed(month)} onFocus={() => setPointed(month)} onBlur={() => setPointed("")}
              onClick={() => onChoose(month)}>
              <span className="analytics-column-pair">
                <i data-kind="spent" style={{ height: `${(spent / max) * 100}%` }} />
                <i data-kind="income" style={{ height: `${(income / max) * 100}%` }} />
              </span>
              <span className="analytics-column-label">{shortMonth(month)}</span>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

// Running spending for one month against the month before.
export function PaceChart({ current, previous, dayCount, month, previousMonth, currency }) {
  const [pointed, setPointed] = useState(null);
  const day = pointed ?? current.length;
  const max = axisMax(Math.max(current.at(-1), previous.at(-1) ?? 0));
  const x = (index) => (index / (dayCount - 1)) * 100;
  const points = (values) => values.map((value, index) => `${x(index)},${100 - (value / max) * 100}`).join(" ");
  const parts = [
    day <= current.length && `${formatWhole(current[day - 1], currency)} in ${formatExpenseMonth(month)}`,
    previous.length > 0 && `${formatWhole(previous[Math.min(day, previous.length) - 1], currency)} in ${formatExpenseMonth(previousMonth)}`,
  ].filter(Boolean);

  function point(event) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const position = Math.min(1, Math.max(0, (event.clientX - left) / width));
    setPointed(Math.round(position * (dayCount - 1)) + 1);
  }

  function moveDay(event) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    setPointed(Math.min(dayCount, Math.max(1, day + step)));
  }

  return (
    <>
      <div className="analytics-legend">
        <LegendItem kind="line">{formatExpenseMonth(month)}</LegendItem>
        {previous.length > 0 && <LegendItem kind="line-before">{formatExpenseMonth(previousMonth)}</LegendItem>}
      </div>
      <p className="analytics-readout"><strong>By day {day}</strong> {parts.join(" · ")}</p>
      <div className="analytics-plot">
        <Axis max={max} />
        <div className="analytics-lines" role="slider" tabIndex={0} aria-label="Day of the month" aria-valuemin={1} aria-valuemax={dayCount}
          aria-valuenow={day} aria-valuetext={`By day ${day}: ${parts.join(", ")}`}
          onPointerDown={point} onPointerMove={point} onKeyDown={moveDay}
          onPointerLeave={() => setPointed(null)} onBlur={() => setPointed(null)}>
          <div className="analytics-line-area">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {previous.length > 1 && <polyline data-kind="before" points={points(previous)} />}
              {current.length > 1 && <polygon points={`0,100 ${points(current)} ${x(current.length - 1)},100`} />}
              {current.length > 1 && <polyline points={points(current)} />}
            </svg>
            <span className="analytics-crosshair" style={{ left: `${x(day - 1)}%` }} />
            {day <= current.length && (
              <span className="analytics-dot" style={{ left: `${x(day - 1)}%`, bottom: `${(current[day - 1] / max) * 100}%` }} />
            )}
          </div>
          <div className="analytics-days-axis" aria-hidden="true">
            {[1, 8, 15, 22, dayCount].map((label) => <span key={label} style={{ left: `${x(label - 1)}%` }}>{label}</span>)}
          </div>
        </div>
      </div>
    </>
  );
}

export function SpendingCalendar({ blanks, days, currency, hrefFor }) {
  return (
    <>
      <div className="calendar-weekdays" aria-hidden="true">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((name) => <span key={name}>{name}</span>)}
      </div>
      <div className="analytics-calendar">
        {Array.from({ length: blanks }, (_, index) => <span key={index} aria-hidden="true" />)}
        {days.map(({ date, value, rows, level }) => {
          const content = <><span>{Number(date.slice(8))}</span>{value > 0 && <small>{formatCompact(value)}</small>}</>;
          return value > 0 ? (
            <a key={date} data-level={level} href={hrefFor(rows, formatTransactionDate(date))}
              aria-label={`${formatTransactionDate(date)}: ${formatWhole(value, currency)}, ${countLabel(rows.length, "payment")}`}>{content}</a>
          ) : <span key={date} data-level={0}>{content}</span>;
        })}
      </div>
      <p className="analytics-scale" aria-hidden="true">
        Less {[1, 2, 3, 4, 5].map((level) => <i key={level} data-level={level} />)} More
      </p>
    </>
  );
}

export function MonthTable({ months, currency }) {
  return (
    <table className="analytics-table">
      <thead><tr><th scope="col">Month</th><th scope="col">Spent</th><th scope="col">In</th><th scope="col">Left over</th></tr></thead>
      <tbody>
        {[...months].reverse().map(({ month, spent, income }) => (
          <tr key={month}>
            <th scope="row">{shortMonth(month)} {month.slice(0, 4)}</th>
            <td>{formatWhole(spent, currency)}</td><td>{formatWhole(income, currency)}</td><td>{formatWhole(income - spent, currency)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// Newest month first, so phones can drop the oldest columns instead of scrolling sideways.
export function CategoryMonths({ categories, months, currency }) {
  const max = Math.max(1, ...categories.flatMap(({ values }) => values));
  return (
    <table className="analytics-table analytics-category-months">
      <thead><tr><th scope="col">Category</th>{months.map((month) => <th scope="col" key={month}>{shortMonth(month)}</th>)}</tr></thead>
      <tbody>
        {categories.map(({ key, name, values }) => (
          <tr key={key}>
            <th scope="row">{name}</th>
            {values.map((value, index) => (
              <td key={months[index]} title={formatWhole(value, currency)}
                style={{ "--strength": `${Math.round((value / max) * 60)}%` }}>{value ? formatCompact(value) : "–"}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const coverageText = { full: ["✓", "Statement saved"], part: ["Part", "Only part of the month"], none: ["None", "No statement"] };

export function CoverageTable({ accounts, months }) {
  return (
    <table className="analytics-table analytics-coverage">
      <thead><tr><th scope="col">Account</th>{months.map((month) => <th scope="col" key={month}>{shortMonth(month)}</th>)}</tr></thead>
      <tbody>
        {accounts.map(({ account, months: cells }) => (
          <tr key={account}>
            <th scope="row">{account}</th>
            {cells.map(({ month, status }) => (
              <td key={month}><span data-status={status} title={coverageText[status][1]}>
                <span aria-hidden="true">{coverageText[status][0]}</span><span className="sr-only">{coverageText[status][1]}</span>
              </span></td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
