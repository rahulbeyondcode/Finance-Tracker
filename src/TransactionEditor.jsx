import { useEffect, useId, useRef, useState } from "react";
import { Check, CircleAlert, FilePenLine, LoaderCircle, LockKeyhole, LockKeyholeOpen, Store } from "lucide-react";
import { LabelPicker, MerchantLabels } from "./Labels.jsx";
import { merchantOption } from "./merchantData.js";
import MerchantEditor from "./MerchantEditor.jsx";
import TimePicker, { getTimeParts, getTimeValue } from "./TimePicker.jsx";
import { formatMoney, formatTransactionDate, getMissingReviewFields, getReviewMatchAction } from "./transactionData.js";
import { NEW_MERCHANT } from "./transactionEdit.js";

export default function TransactionEditor({
  row, taxonomy, title, action, merchant, merchantLink, onSaveMerchant, onSave, onClose, inPreview, initialEdits, merchantChoices,
}) {
  const dialog = useRef(null);
  const heading = useRef(null);
  const statementDate = useRef(null);
  const headingId = useId();
  const factsId = useId();
  const merchantHintId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [merchantEditor, setMerchantEditor] = useState(null);
  const [edits, setEdits] = useState(() => initialEdits ?? {});
  const [timeEdit, setTimeEdit] = useState(null);
  const [submitted, setSubmitted] = useState(false);
  const originalTime = getTimeParts(row.time);
  const timeParts = timeEdit ?? originalTime;
  const timeValue = getTimeValue(timeParts);
  const timeError = !timeParts.hour || !timeParts.minute ? "Time is required" : !timeValue ? "Enter a valid time" : "";
  const draft = {
    date: row.date, amount: row.amount, direction: row.direction, currency: row.currency,
    title: row.title, description: row.description,
    // The picker shows minutes; keep the statement or helper's seconds when the time stays the same.
    time: timeValue === getTimeValue(originalTime) ? row.time : timeValue,
    tagIds: row.tagIds, categoryId: row.categoryId, factsUnlocked: false,
    merchantId: row.merchantId, newMerchantName: "",
    newLabels: { categories: [], tags: [] },
    ...edits,
  };
  const matchAction = inPreview && getReviewMatchAction(row);
  const missingFields = inPreview ? getMissingReviewFields({ ...row, ...draft }) : [];
  const acceptsAssumedTime = inPreview && row.timeSource === "assumed" && timeValue === "00:00:00";

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
    heading.current.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (draft.factsUnlocked) statementDate.current?.focus();
  }, [draft.factsUnlocked]);

  function change(field, value) {
    setEdits((current) => ({ ...current, [field]: value }));
  }

  function changeLabels({ categoryId, tagIds, newLabels }) {
    setEdits((current) => ({
      ...current,
      ...(categoryId !== draft.categoryId && { categoryId }),
      ...(tagIds !== draft.tagIds && { tagIds }),
      newLabels,
    }));
  }

  function changeMerchant(merchantId, newMerchantName = "") {
    setEdits((current) => ({ ...current, merchantId, newMerchantName }));
  }

  function resetFacts() {
    setEdits(({ date, amount, currency, direction, factsUnlocked, ...details }) => details);
    setError("");
  }

  function close() {
    dialog.current?.close();
    onClose();
  }

  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    setError("");
    setSubmitted(true);
    if (timeError) return;
    setPending(true);
    try {
      await onSave(draft);
      close();
    } catch (error) {
      setError(error.message);
    } finally {
      setPending(false);
    }
  }

  const statementFacts = (
    <section className="edit-section transaction-statement-facts" data-locked={!draft.factsUnlocked || undefined}>
      <div className="edit-section-heading">
        <h3>Statement facts</h3>
        <button type="button" className="button secondary facts-lock-button" disabled={pending}
          aria-expanded={draft.factsUnlocked} aria-controls={factsId}
          onClick={draft.factsUnlocked ? resetFacts : () => change("factsUnlocked", true)}>
          {draft.factsUnlocked ? <LockKeyhole size={16} aria-hidden="true" />
            : <LockKeyholeOpen size={16} aria-hidden="true" />}
          {draft.factsUnlocked ? "Reset and lock" : "Unlock statement facts"}
        </button>
      </div>
      {draft.factsUnlocked ? (
        <>
          <p className="field-hint">Corrections apply to this transaction. The original statement stays available for matching.</p>
          <fieldset id={factsId} className="transaction-edit-fields" disabled={pending} aria-label="Statement facts">
            <label className="field">
              <span className="field-label">Date</span>
              <input ref={statementDate} type="date" required value={draft.date}
                onChange={(event) => change("date", event.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Amount</span>
              <input inputMode="decimal" required value={draft.amount} onChange={(event) => change("amount", event.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Currency</span>
              <input maxLength={3} required value={draft.currency} onChange={(event) => change("currency", event.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Direction</span>
              <select value={draft.direction} onChange={(event) => change("direction", event.target.value)}>
                <option value="debit">Debit</option><option value="credit">Credit</option>
              </select>
            </label>
          </fieldset>
        </>
      ) : (
        <dl id={factsId} className="edit-fact-values">
          <div><dt>Date</dt><dd>{formatTransactionDate(row.date)}</dd></div>
          <div><dt>Amount</dt><dd>{formatMoney(row.amount, row.currency)}</dd></div>
          <div><dt>Direction</dt><dd>{row.direction === "debit" ? "Debit" : "Credit"}</dd></div>
        </dl>
      )}
    </section>
  );

  return (
    <>
      <dialog ref={dialog} className="merchant-dialog ledger-edit-dialog transaction-editor" aria-labelledby={headingId}
        onCancel={(event) => {
          event.preventDefault();
          if (!pending) close();
        }}>
        <header className="statement-tag-header">
          <span className="heading-icon lavender"><FilePenLine size={21} aria-hidden="true" /></span>
          <div><h2 id={headingId} ref={heading} tabIndex={-1}>{title}</h2><p className="field-hint">Changes here apply to this transaction.</p></div>
        </header>
        <form className="merchant-modal-form" aria-labelledby={headingId} onSubmit={submit}>
          <div className="merchant-modal-body">
            {inPreview && statementFacts}
            <div className="transaction-merchant-card">
              <span className="heading-icon pink"><Store size={19} aria-hidden="true" /></span>
              <div>
                {merchantChoices ? (
                  <>
                    <LabelPicker kind="merchants" label="Merchant" describedBy={merchantHintId} openOnFocus disabled={pending}
                      labels={[
                        ...merchantChoices.map(merchantOption),
                        ...(draft.newMerchantName ? [{ id: NEW_MERCHANT, title: draft.newMerchantName }] : []),
                      ]}
                      selectedIds={[draft.merchantId]} onSelect={(id) => changeMerchant(id, id === NEW_MERCHANT ? draft.newMerchantName : "")}
                      onAdd={(name) => changeMerchant(NEW_MERCHANT, name)} />
                    <p id={merchantHintId} className="field-hint">Statement name: {row.merchantAlias}</p>
                  </>
                ) : (
                  <>
                    <strong>{row.merchantName || row.merchantAlias}</strong>
                    {row.merchantName && row.merchantName !== row.merchantAlias && <p className="field-hint">{row.merchantAlias}</p>}
                  </>
                )}
                <p className="field-hint">{[row.accountTag, row.sourceFile].filter(Boolean).join(" · ")}</p>
              </div>
              {merchant && onSaveMerchant && (
                <button type="button" className="button secondary" disabled={pending}
                  onClick={() => setMerchantEditor(merchant)}>Edit merchant</button>
              )}
            </div>
            {(matchAction || missingFields.length > 0) && (
              <aside className="transaction-review-hint" aria-label="Review checklist">
                <CircleAlert size={16} aria-hidden="true" />
                <div>
                  <strong>What needs review</strong>
                  {matchAction && <p>Use <b>{matchAction}</b> on this row in the preview table. Editing details won’t resolve the match.</p>}
                  {missingFields.length > 0 && <p>Still needed: {missingFields.join(", ")}.</p>}
                </div>
              </aside>
            )}
            <section className="edit-section">
              <h3>Transaction details</h3>
              <fieldset className="transaction-edit-fields" disabled={pending} aria-label="Transaction details">
                <label className="field transaction-edit-title">
                  <span className="field-label">Title</span>
                  <input value={draft.title} onChange={(event) => change("title", event.target.value)} />
                </label>
                <TimePicker parts={timeParts} onChange={setTimeEdit}
                  error={submitted ? timeError : ""}
                  hint={acceptsAssumedTime ? "Time unknown · 12:00 AM by default" : ""} />
                <label className="field transaction-edit-description">
                  <span className="field-label">Description</span>
                  <textarea rows={2} value={draft.description} onChange={(event) => change("description", event.target.value)} />
                </label>
              </fieldset>
              <MerchantLabels taxonomy={taxonomy} selection={draft} onChange={changeLabels} disabled={pending} />
            </section>
            {!inPreview && statementFacts}
          </div>
          <div className="merchant-modal-footer">
            {error && <p className="notice error" role="alert"><CircleAlert size={18} aria-hidden="true" /> {error}</p>}
            <div className="confirm-actions">
              <button type="button" className="button secondary" disabled={pending} onClick={close}>Cancel</button>
              <button type="submit" className="button primary" disabled={pending}>
                {pending ? <LoaderCircle size={17} className="spin" aria-hidden="true" /> : <Check size={17} aria-hidden="true" />}
                {action}
              </button>
            </div>
          </div>
        </form>
      </dialog>
      {merchantEditor && <MerchantEditor merchant={merchantEditor} taxonomy={taxonomy} merchantLink={merchantLink} inPreview
        onSave={onSaveMerchant} onClose={() => setMerchantEditor(null)} />}
    </>
  );
}
