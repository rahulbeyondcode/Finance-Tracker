import { useId, useRef } from "react";
import { formatTransactionTime, normalizeTransactionTime } from "./transactionData.js";

export function getTimeParts(value) {
  const [hour = "", minute = "", period = "AM"] = formatTransactionTime(value).split(/[: ]/);
  return { hour, minute, period };
}

export function getTimeValue({ hour, minute, period }) {
  return hour && minute ? normalizeTransactionTime(`${hour}:${minute.padStart(2, "0")} ${period}`) : "";
}

function timeDigits(value) {
  return value.replace(/\D/g, "").slice(0, 2);
}

export default function TimePicker({ parts, onChange, error, hint }) {
  const hourInput = useRef(null);
  const minuteInput = useRef(null);
  const labelId = useId();
  const descriptionId = error || hint ? `${labelId}-description` : undefined;
  const { hour, minute, period } = parts;

  function update(patch) {
    onChange({ ...parts, ...patch });
  }

  function changeHour(event) {
    const nextHour = timeDigits(event.target.value);
    update({ hour: nextHour });
    if (nextHour !== hour && /^(?:[2-9]|0[1-9]|1[0-2])$/.test(nextHour)) minuteInput.current?.focus();
  }

  function padHour(event) {
    const value = timeDigits(event.currentTarget.value);
    if (/^[1-9]$/.test(value)) update({ hour: value.padStart(2, "0") });
  }

  function padMinute(event) {
    const value = timeDigits(event.currentTarget.value);
    if (/^\d$/.test(value)) update({ minute: value.padStart(2, "0") });
  }

  function moveToHour(event) {
    if (event.key !== "Backspace" || event.currentTarget.value !== "") return;
    event.preventDefault();
    const input = hourInput.current;
    input.focus();
    const end = input.value.length;
    input.setSelectionRange(end, end);
  }

  return (
    <div className="time-picker">
      <div className="time-picker-heading">
        <span className="field-label" id={labelId}>Time</span>
        <button type="button" className="time-picker-clear" onClick={() => update({ hour: "", minute: "" })}>
          Clear time
        </button>
      </div>
      <div className="time-picker-control" role="group" aria-labelledby={labelId} aria-describedby={descriptionId}>
        <input ref={hourInput} type="text" inputMode="numeric" autoComplete="off" value={hour}
          onChange={changeHour} onBlur={padHour} aria-label="Hour" placeholder="hh"
          aria-invalid={Boolean(error) || undefined} aria-describedby={descriptionId} />
        <span className="time-picker-colon" aria-hidden="true">:</span>
        <input ref={minuteInput} type="text" inputMode="numeric" autoComplete="off" value={minute}
          onChange={(event) => update({ minute: timeDigits(event.target.value) })}
          onBlur={padMinute} onKeyDown={moveToHour} aria-label="Minute" placeholder="mm"
          aria-invalid={Boolean(error) || undefined} aria-describedby={descriptionId} />
        <div className="time-picker-period" role="group" aria-label="AM or PM">
          {["AM", "PM"].map((value) => (
            <button type="button" key={value} aria-pressed={period === value} onClick={() => update({ period: value })}>
              {value}
            </button>
          ))}
        </div>
      </div>
      {error ? <p id={descriptionId} className="field-hint time-picker-error" role="alert">{error}</p>
        : hint && <p id={descriptionId} className="field-hint">{hint}</p>}
    </div>
  );
}
