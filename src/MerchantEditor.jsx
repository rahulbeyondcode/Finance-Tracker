import { useEffect, useId, useRef, useState } from "react";
import { Check, CircleAlert, Link2, LoaderCircle, Store } from "lucide-react";
import { merchantDraft, merchantName } from "./merchantData.js";
import MerchantProfileFields from "./MerchantProfileFields.jsx";

export default function MerchantEditor({ merchant, taxonomy, onSave, onClose, inPreview = false, merchantLink }) {
  const [draft, setDraft] = useState(() => merchantDraft(merchant));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [targetId, setTargetId] = useState("");
  const dialog = useRef(null);
  const heading = useRef(null);
  const headingId = useId();

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
    heading.current.focus({ preventScroll: true });
  }, []);

  function close() {
    dialog.current.close();
    onClose();
  }

  async function save(commit) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await commit();
      close();
    } catch (error) {
      setError(error.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <dialog ref={dialog} className={`merchant-dialog ledger-edit-dialog merchant-profile-dialog${inPreview ? " preview-merchant-dialog" : ""}`}
      aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) close();
      }}>
      <header className="statement-tag-header">
        <span className="heading-icon mint"><Store size={21} aria-hidden="true" /></span>
        <div><h2 id={headingId} ref={heading} tabIndex={-1}>Edit merchant</h2><p className="field-hint">{merchant.name}</p></div>
      </header>
      <form className="merchant-modal-form" aria-labelledby={headingId} onSubmit={(event) => {
        event.preventDefault();
        void save(() => onSave(merchant, draft));
      }}>
        <div className="merchant-modal-body">
          {merchantLink && (
            <details className="merchant-link-options">
              <summary><Link2 size={16} aria-hidden="true" /> Link to an existing merchant</summary>
              <p className="field-hint">Ledger will remember “{merchantLink.statementName}” for future imports.</p>
              <label className="field">
                <span className="field-label">Existing merchant</span>
                <select value={targetId} disabled={pending} onChange={(event) => setTargetId(event.target.value)}>
                  <option value="">Choose a merchant</option>
                  {merchantLink.options.map((option) => (
                    <option key={option.id} value={option.id}>
                      {merchantName(option)}{option.nickname ? ` (${option.name})` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="button primary" disabled={pending || !targetId}
                onClick={() => save(() => merchantLink.onLink(targetId))}>Link merchant</button>
            </details>
          )}
          {inPreview && <p className="merchant-profile-note field-hint">
            Defaults update matching preview rows. The merchant is saved separately from the batch.
          </p>}
          <div className="edit-section merchant-profile-fields">
            <MerchantProfileFields draft={draft} onChange={setDraft} taxonomy={taxonomy} disabled={pending}
              optionalAliases={inPreview} />
          </div>
        </div>
        <div className="merchant-modal-footer">
          {error && <p className="notice error" role="alert"><CircleAlert size={18} aria-hidden="true" /> {error}</p>}
          <div className="confirm-actions">
            <button type="button" className="button secondary" disabled={pending} onClick={close}>Cancel</button>
            <button type="submit" className="button primary" disabled={pending}>
              {pending ? <LoaderCircle className="spin" size={17} aria-hidden="true" /> : <Check size={17} aria-hidden="true" />}
              Save merchant
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
