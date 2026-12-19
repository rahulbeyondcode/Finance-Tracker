import { useEffect, useId, useRef, useState } from "react";
import { CircleAlert } from "lucide-react";
import { formatMoney, formatTransactionDate, formatTransactionTime } from "./transactionData.js";

function OccurrenceDetails({ source }) {
  const { date, direction, amount, currency, reference, balance, parserName, sourceFile } = source.row;
  return (
    <>
      <strong>{source.merchantAlias}</strong>
      <span className="transaction-detail">
        {formatTransactionDate(date)} · {formatTransactionTime(source.time) || "No statement time"} · {direction} {formatMoney(amount, currency)}
        {balance != null && ` · Balance ${formatMoney(balance, currency)}`}
        {reference && ` · Ref ${reference}`}
      </span>
      <span className="transaction-detail">
        {source.row.accountTag || parserName} · {sourceFile} · Row {source.rowNumber}
      </span>
    </>
  );
}

export default function StatementConflict({ row, onSave, onClose }) {
  const dialog = useRef(null);
  const headingId = useId();
  const [choice, setChoice] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  function close() {
    dialog.current.close();
    onClose();
  }

  async function save(event) {
    event.preventDefault();
    if (!choice || pending) return;
    setPending(true);
    setError("");
    try {
      await onSave(choice);
      close();
    } catch (error) {
      setError(error.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <dialog ref={dialog} className="merchant-dialog statement-conflict" aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) close();
      }}>
      <h2 id={headingId}>Resolve statement conflict</h2>
      <form className="merchant-modal-form" onSubmit={save}>
        <div className="merchant-modal-body">
          <div>
            <p className="field-label">Incoming statement row</p>
            <OccurrenceDetails source={row.source} />
          </div>
          <fieldset className="statement-match-options" disabled={pending}>
            <legend className="field-label">How should this row be handled?</legend>
            {row.candidates.map(({ transactionId, observation, evidence }) => (
              <label key={transactionId} className="statement-match-option">
                <input type="radio" name="statement-match" value={transactionId}
                  checked={choice === transactionId} onChange={(event) => setChoice(event.target.value)} />
                <span>
                  <OccurrenceDetails source={observation} />
                  {evidence === "conflict" && <span className="transaction-detail">Statement details differ.</span>}
                </span>
              </label>
            ))}
            <label className="statement-match-option">
              <input type="radio" name="statement-match" value="separate" checked={choice === "separate"}
                onChange={(event) => setChoice(event.target.value)} />
              <span>Keep as a separate transaction</span>
            </label>
          </fieldset>
          <p className="field-hint">Choosing a match links the statement row and keeps the transaction’s existing values.</p>
        </div>
        <div className="merchant-modal-footer">
          {error && <p className="notice error" role="alert"><CircleAlert size={18} /> {error}</p>}
          <div className="confirm-actions">
            <button type="button" className="button secondary" disabled={pending} onClick={close}>Cancel</button>
            <button type="submit" className="button primary" disabled={!choice || pending}>Save decision</button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
