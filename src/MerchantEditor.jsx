import { useEffect, useId, useRef, useState } from "react";
import { Check, CircleAlert, Link2, LoaderCircle, Store } from "lucide-react";
import { Disclosure } from "./Disclosure.jsx";
import { LabelPicker } from "./Labels.jsx";
import { merchantDraft, merchantOption } from "./merchantData.js";
import MerchantProfileFields from "./MerchantProfileFields.jsx";

export default function MerchantEditor({ merchant, taxonomy, onSave, onClose, inPreview = false, merchantLink }) {
  const [draft, setDraft] = useState(() => merchantDraft(merchant));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [targetId, setTargetId] = useState("");
  const [linking, setLinking] = useState(false);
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

  function linkMerchant() {
    void save(() => merchantLink.onLink(targetId));
  }

  return (
    <dialog ref={dialog} className={`merchant-dialog ledger-edit-dialog merchant-profile-dialog${inPreview ? " preview-merchant-dialog" : ""}`}
      aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) close();
      }}>
      <header className="statement-tag-header">
        <span className="heading-icon pink"><Store size={21} aria-hidden="true" /></span>
        <div><h2 id={headingId} ref={heading} tabIndex={-1}>Edit merchant</h2><p className="field-hint">{merchant.name}</p></div>
      </header>
      <form className="merchant-modal-form" aria-labelledby={headingId} onSubmit={(event) => {
        event.preventDefault();
        void save(() => onSave(merchant, draft));
      }}>
        <div className="merchant-modal-body">
          {merchantLink && (
            <Disclosure className="merchant-link-options" open={linking} onToggle={setLinking}
              label={<><Link2 size={16} aria-hidden="true" /> Link to an existing merchant</>}>
              <p className="field-hint">Ledger will remember “{merchantLink.statementName}” for future imports.</p>
              <div onKeyDown={(event) => {
                // Enter links the chosen merchant here. It must not save the profile form around it.
                if (event.key !== "Enter" || event.defaultPrevented || event.target.tagName !== "INPUT") return;
                event.preventDefault();
                if (targetId && !event.nativeEvent.isComposing) linkMerchant();
              }}>
                <LabelPicker kind="merchants" label="Existing merchant" labels={merchantLink.options.map(merchantOption)}
                  selectedIds={[targetId]} onSelect={setTargetId} disabled={pending} openOnFocus />
              </div>
              <button type="button" className="button primary" disabled={pending || !targetId}
                onClick={linkMerchant}>Link merchant</button>
            </Disclosure>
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
