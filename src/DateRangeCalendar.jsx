import { useMemo, useState } from "react";
import { CalendarCheck, ChevronLeft, ChevronRight } from "lucide-react";
import { getMonthDays, getMonthRange, monthOf, orderDates, shiftMonth } from "./calendar.js";
import { Collapse, DisclosureArrow } from "./Disclosure.jsx";
import { formatExpenseMonth, formatTransactionDate } from "./transactionData.js";

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const keySteps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

function moveFocus(event) {
  const step = keySteps[event.key];
  if (!step) return;
  event.preventDefault();
  const days = [...event.currentTarget.querySelectorAll("button")];
  days[days.indexOf(event.target) + step]?.focus();
}

function MonthPicker({ view, activeMonths, currentMonth, onChoose }) {
  const [year, setYear] = useState(Number(view.slice(0, 4)));
  const years = [...new Set([...activeMonths, currentMonth].map((month) => Number(month.slice(0, 4))))].sort();
  return (
    <div className="month-picker" role="group" aria-label="Choose a month">
      <div className="calendar-heading">
        <button type="button" className="icon-button" aria-label="Previous year" onClick={() => setYear(year - 1)}><ChevronLeft size={19} /></button>
        <strong aria-live="polite">{year}</strong>
        <button type="button" className="icon-button" aria-label="Next year" onClick={() => setYear(year + 1)}><ChevronRight size={19} /></button>
      </div>
      {years.length > 1 && (
        <div className="calendar-years" role="group" aria-label="Years">
          {years.map((option) => (
            <button type="button" key={option} aria-pressed={option === year} onClick={() => setYear(option)}>{option}</button>
          ))}
        </div>
      )}
      <div className="calendar-months">
        {months.map((name, index) => {
          const month = `${year}-${String(index + 1).padStart(2, "0")}`;
          return (
            <button type="button" key={name} aria-label={formatExpenseMonth(month)} aria-pressed={month === view}
              data-active={activeMonths.has(month) || undefined} onClick={() => onChoose(month)}>{name}</button>
          );
        })}
      </div>
    </div>
  );
}

export default function DateRangeCalendar({ range, dates, itemName, currentMonth, onChange }) {
  const [view, setView] = useState(monthOf(range.through));
  const [start, setStart] = useState("");
  const [hovered, setHovered] = useState("");
  const [choosingMonth, setChoosingMonth] = useState(false);
  const [previous, setPrevious] = useState(range);
  const activeDays = useMemo(() => new Set(dates), [dates]);
  const activeMonths = useMemo(() => new Set(dates.map(monthOf)), [dates]);

  // Follow dates changed elsewhere, such as by a link or the Reset button.
  if (previous.from !== range.from || previous.through !== range.through) {
    setPrevious(range);
    setStart("");
    if (view < monthOf(range.from) || view > monthOf(range.through)) setView(monthOf(range.through));
  }

  const { blanks, days } = getMonthDays(view);
  const shown = start ? orderDates(start, hovered || start) : range;
  const viewRange = getMonthRange(view);
  // This month and All time have their own buttons, so only one preset is ever selected.
  const monthSelected = !start && range.type === "custom" && range.from === viewRange.from && range.through === viewRange.through;
  const tabStop = days.find((day) => day >= shown.from && day <= shown.through) ?? days[0];

  function showMonth(month) {
    setView(month);
    setHovered("");
    setChoosingMonth(false);
    // While a second date is expected, moving only turns the page.
    if (!start) onChange(getMonthRange(month));
  }

  function chooseDay(day) {
    setHovered("");
    if (!start) {
      setStart(day);
      return;
    }
    setStart("");
    onChange(orderDates(start, day));
  }

  function choosePreset(value, month) {
    setStart("");
    setHovered("");
    setChoosingMonth(false);
    setView(month);
    onChange(value);
  }

  return (
    <section className="card date-calendar" aria-label="Dates" onKeyDown={(event) => {
      if (event.key !== "Escape") return;
      setStart("");
      setHovered("");
      setChoosingMonth(false);
    }}>
      <div className="calendar-main">
        <div className="calendar-heading">
          <button type="button" className="icon-button" aria-label="Previous month" onClick={() => showMonth(shiftMonth(view, -1))}><ChevronLeft size={20} /></button>
          <button type="button" className="calendar-title" aria-expanded={choosingMonth} onClick={() => setChoosingMonth(!choosingMonth)}>
            <DisclosureArrow size={17} /> {formatExpenseMonth(view)}
          </button>
          <button type="button" className="icon-button" aria-label="Next month" onClick={() => showMonth(shiftMonth(view, 1))}><ChevronRight size={20} /></button>
        </div>
        <Collapse open={choosingMonth}>
          <MonthPicker view={view} activeMonths={activeMonths} currentMonth={currentMonth} onChoose={showMonth} />
        </Collapse>
        <Collapse open={!choosingMonth}>
          <div className="calendar-weekdays" aria-hidden="true">{weekdays.map((name) => <span key={name}>{name}</span>)}</div>
          <div className="calendar-days" role="group" aria-label={formatExpenseMonth(view)}
            onKeyDown={moveFocus} onPointerLeave={() => setHovered("")}>
            {Array.from({ length: blanks }, (_, index) => <span key={index} />)}
            {days.map((day) => {
              const selected = day >= shown.from && day <= shown.through;
              const active = activeDays.has(day);
              return (
                <button type="button" key={day} tabIndex={day === tabStop ? 0 : -1} aria-pressed={selected}
                  aria-label={`${formatTransactionDate(day)}${active ? `, has ${itemName}` : ""}`}
                  data-start={day === shown.from || undefined} data-end={day === shown.through || undefined}
                  data-active={active || undefined}
                  onPointerEnter={() => start && setHovered(day)} onFocus={() => start && setHovered(day)}
                  onClick={() => chooseDay(day)}>{Number(day.slice(8))}</button>
              );
            })}
          </div>
        </Collapse>
      </div>
      <div className="calendar-summary">
        <div aria-live="polite">
          <p className="calendar-label">{start ? "First date" : "Showing"}</p>
          <p className="calendar-range">
            {start ? formatTransactionDate(start)
              : range.from === range.through ? formatTransactionDate(range.from)
                : <>{formatTransactionDate(range.from)} <span>to</span> {formatTransactionDate(range.through)}</>}
          </p>
          <p className="field-hint">{start ? "Now click the second date. You can change the month first."
            : "Click two dates to choose your own range."}</p>
        </div>
        <div className="calendar-presets">
          <button type="button" className="button secondary" aria-pressed={monthSelected}
            onClick={() => choosePreset(viewRange, view)}>
            <CalendarCheck size={16} aria-hidden="true" /> {monthSelected ? "Showing" : "Select"} all of {formatExpenseMonth(view)}
          </button>
          <button type="button" className="button secondary" aria-pressed={!start && range.type === "current"}
            onClick={() => choosePreset(getMonthRange(currentMonth), currentMonth)}>This month</button>
          <button type="button" className="button secondary" aria-pressed={!start && range.type === "all"} disabled={!dates.length}
            onClick={() => choosePreset("all", [...activeMonths].sort().at(-1))}>All time</button>
        </div>
      </div>
    </section>
  );
}
