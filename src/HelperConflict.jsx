import { useEffect, useId, useRef, useState } from "react";
import { CircleAlert } from "lucide-react";
import { formatTransactionDate, formatTransactionTime, getMerchantKey } from "./transactionData.js";

export default function HelperConflict({ row, onSave, onClose }) {
  const dialog = useRef(null);
  const title = useId();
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
    <dialog ref={dialog} className="confirm-dialog" aria-labelledby={title} onCancel={(event) => {
      event.preventDefault();
      if (!pending) close();
    }}>
      <h2 id={title}>Resolve helper match</h2>
      <div className="helper-match-context">
        <p className="field-label">Statement transaction</p>
        <strong>{row.source.merchantAlias}</strong>
        <p className="field-hint">{formatTransactionDate(row.source.row.date)} · {row.source.row.accountTag}</p>
      </div>
      <form onSubmit={save}>
        <fieldset className="statement-match-options" disabled={pending}>
          <legend className="field-label">Choose a time</legend>
          {row.helperCandidates.map((helper) => (
            <label className="statement-match-option" key={helper.id}>
              <input type="radio" name="helper-record" value={helper.id} checked={choice === helper.id}
                onChange={() => setChoice(helper.id)} />
              <span>
                <strong>{formatTransactionTime(helper.time)} · {helper.merchantAlias}</strong>
                <span className="transaction-detail">{helper.spentFrom} · {helper.source.file}</span>
                {getMerchantKey(helper.spentFrom) !== getMerchantKey(row.source.row.accountTag) &&
                  <span className="transaction-detail match-account-warning">Account tag differs from the statement.</span>}
              </span>
            </label>
          ))}
          <label className="statement-match-option">
            <input type="radio" name="helper-record" value="skip" checked={choice === "skip"}
              onChange={() => setChoice("skip")} />
            <strong>Keep the current time</strong>
          </label>
        </fieldset>
        {error && <p className="notice error" role="alert"><CircleAlert size={18} /> {error}</p>}
        <div className="confirm-actions">
          <button type="button" className="button secondary" disabled={pending} onClick={close}>Cancel</button>
          <button type="submit" className="button primary" disabled={!choice || pending}>Save decision</button>
        </div>
      </form>
    </dialog>
  );
}
