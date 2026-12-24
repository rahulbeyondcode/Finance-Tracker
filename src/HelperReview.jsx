import { useEffect, useId, useRef, useState } from "react";
import { ArrowRight, CircleAlert, FileJson } from "lucide-react";
import { countLabel, formatMinorUnitMoney, formatTransactionDate, formatTransactionTime } from "./transactionData.js";

export default function HelperReview({ file, records, onAdd, onClose }) {
  const dialog = useRef(null);
  const heading = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  function close() {
    dialog.current.close();
    onClose();
  }

  async function add(event) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await onAdd();
      close();
    } catch (error) {
      setError(error.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <dialog ref={dialog} className="merchant-dialog statement-tagging helper-review" aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) close();
      }}>
      <header className="statement-tag-header">
        <span className="heading-icon lavender" aria-hidden="true"><FileJson size={22} /></span>
        <div>
          <h2 id={heading}>Review helper transactions</h2>
          <p className="field-hint">{file} · {countLabel(records.length, "helper row")}</p>
        </div>
      </header>
      <form className="merchant-modal-form" onSubmit={add}>
        <div className="merchant-modal-body">
          <section className="tagging-rows" aria-label="Helper transactions">
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Parsed helper rows">
              <table className="tagging-table helper-review-table" role="table">
                <thead role="rowgroup">
                  <tr role="row">
                    {["Date", "Time", "Spent from", "Paid to", "Amount", "Direction"].map((name) =>
                      <th key={name} role="columnheader" scope="col">{name}</th>,
                    )}
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {records.map(({ date, time, spentFrom, merchantAlias, amount, currency, direction }, index) => (
                    <tr key={index} role="row">
                      {[
                        ["Date", formatTransactionDate(date)], ["Time", formatTransactionTime(time)], ["Spent from", spentFrom],
                        ["Paid to", merchantAlias], ["Amount", formatMinorUnitMoney(amount, currency)],
                        ["Direction", direction],
                      ].map(([label, value]) => (
                        <td role="cell" key={label}>
                          <span className="helper-cell-label" aria-hidden="true">{label}</span>{value}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
        <div className="merchant-modal-footer">
          {error && <p className="notice error" role="alert"><CircleAlert size={18} /> {error}</p>}
          <div className="confirm-actions">
            <button type="button" className="button secondary" disabled={pending} onClick={close}>Cancel</button>
            <button type="submit" className="button primary" disabled={pending}>
              {pending ? "Adding…" : "Add helpers"} <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
