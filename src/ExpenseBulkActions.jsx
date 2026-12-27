import { useEffect, useId, useRef, useState } from "react";
import { Braces, CircleAlert, FileDown, LoaderCircle, Tags, Trash2 } from "lucide-react";
import ConfirmDelete from "./ConfirmDelete.jsx";
import { Collapse, DisclosureArrow } from "./Disclosure.jsx";
import { downloadExpensePdf, getExpenseExportRows } from "./expenseExport.js";
import { MerchantLabels } from "./Labels.jsx";
import { countLabel } from "./transactionData.js";
import { TransactionTable } from "./Transactions.jsx";
import { hideExpenses, saveExpenseLabels, setTransactionEnriched } from "./workspace.js";

function BulkLabelEditor({ kind, count, itemName, taxonomy, canUnassignTags, onSave, onClose }) {
  const dialog = useRef(null);
  const titleId = useId();
  const [selection, setSelection] = useState({ categoryId: null, tagIds: [], newLabels: { categories: [], tags: [] } });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const addingTags = kind === "tags";
  const canApply = addingTags ? selection.tagIds.length > 0 : selection.categoryId !== null;
  const clearingCategory = !addingTags && selection.categoryId === "";

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  function close() {
    dialog.current?.close();
    onClose();
  }

  async function save(draft) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await onSave(draft);
      close();
    } catch (error) {
      setError(error.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <dialog ref={dialog} className="merchant-dialog bulk-label-dialog" aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) close();
      }}>
      <h2 id={titleId} tabIndex={-1}>{addingTags ? "Assign tags" : "Change category"}</h2>
      <form className="merchant-modal-form" onSubmit={(event) => {
        event.preventDefault();
        if (canApply) save(clearingCategory ? null : selection);
      }}>
        <div className="merchant-modal-body">
          <p className="field-hint">
            {addingTags ? "New tags are added to existing tags." : "Pick a category for the selection."}
          </p>
          <MerchantLabels kind={kind} taxonomy={taxonomy} selection={selection} onChange={setSelection}
            disabled={pending} openOnFocus={false} allowUnassignCategory={!addingTags} />
        </div>
        <div className="merchant-modal-footer">
          {error && <p className="notice error" role="alert"><CircleAlert size={18} /> {error}</p>}
          <div className="bulk-label-actions">
            {addingTags && (
              <button type="button" className="button secondary" onClick={() => save(null)} disabled={pending || !canUnassignTags}>
                Unassign tags
              </button>
            )}
            <div className="confirm-actions">
              <button type="button" className="button secondary" onClick={close} disabled={pending}>Cancel</button>
              <button type="submit" className="button primary" disabled={pending || !canApply}>
                {pending && <LoaderCircle className="spin" size={17} />} Apply to {countLabel(count, itemName)}
              </button>
            </div>
          </div>
        </div>
      </form>
    </dialog>
  );
}

export default function SelectableExpenses({ rows, itemName, merchantsByKey, taxonomy, onSave, empty }) {
  const [selected, setSelected] = useState(() => new Set());
  const [action, setAction] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [manualJson, setManualJson] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const advancedId = useId();
  const selection = rows.filter(({ id }) => selected.has(id));
  const allSelected = rows.length > 0 && selection.length === rows.length;

  function clearFeedback() {
    setStatus("");
    setError("");
    setManualJson("");
  }

  function toggleExpense(key) {
    clearFeedback();
    setSelected((previous) => {
      const updated = new Set(previous);
      if (updated.has(key)) updated.delete(key);
      else updated.add(key);
      return updated;
    });
  }

  function openAction(type, targets = selection) {
    clearFeedback();
    setAction({ type, keys: targets.map(({ id }) => id) });
  }

  const enableMark = selection.filter(({ enriched }) => !enriched);
  const enableReset = selection.filter(({ enriched }) => enriched);
  const marking = action?.type === "markEnriched";
  const changingEnrichment = marking || action?.type === "resetEnrichment";
  const enrichmentAction = marking ? "Mark as enriched" : "Reset enrichment";
  const selectedCount = action && countLabel(action.keys.length, itemName);

  async function exportPdf() {
    clearFeedback();
    setExporting(true);
    try {
      await downloadExpensePdf(getExpenseExportRows(selection, merchantsByKey, taxonomy), itemName);
      setStatus(`Exported ${countLabel(selection.length, itemName)}.`);
    } catch (error) {
      setError(error.message || "The PDF could not be exported.");
    } finally {
      setExporting(false);
    }
  }

  async function copyJson() {
    clearFeedback();
    const data = JSON.stringify(getExpenseExportRows(selection, merchantsByKey, taxonomy), null, 2);
    try {
      await navigator.clipboard.writeText(data);
      setStatus(`Copied ${countLabel(selection.length, itemName)} as JSON.`);
    } catch {
      setManualJson(data);
    }
  }

  return (
    <>
      {rows.length > 0 && (
        <div className="expense-bulk-toolbar" role="group" aria-label={`Bulk ${itemName} actions`}>
          <label className="expense-checkbox expense-select-all">
            <input type="checkbox" aria-label={`Select all visible ${itemName}s`} checked={allSelected}
              ref={(input) => {
                if (input) input.indeterminate = !allSelected && selection.length > 0;
              }}
              onChange={() => {
                clearFeedback();
                setSelected(allSelected ? new Set() : new Set(rows.map(({ id }) => id)));
              }} />
            {selection.length === 0 && <span aria-hidden="true">Select all</span>}
          </label>
          {selection.length > 0 && (
            <>
              <span className="expense-selection-count" aria-live="polite">{selection.length} selected</span>
              <div className="expense-bulk-actions">
                <div className="expense-bulk-buttons">
                  <button type="button" className="button danger-outline" onClick={() => openAction("delete")}>
                    <Trash2 size={15} /> Delete
                  </button>
                  <button type="button" className="button secondary" onClick={() => openAction("categories")}>Change category</button>
                  <button type="button" className="button secondary" onClick={() => openAction("tags")}><Tags size={15} /> Assign tags</button>
                  <button type="button" className="button secondary" disabled={!enableMark.length}
                    onClick={() => openAction("markEnriched", enableMark)}>Mark as enriched</button>
                  <button type="button" className="button secondary" disabled={!enableReset.length}
                    onClick={() => openAction("resetEnrichment", enableReset)}>Reset enrichment</button>
                  <button type="button" className="button secondary" aria-expanded={showAdvanced}
                    aria-controls={showAdvanced ? advancedId : undefined} onClick={() => setShowAdvanced(!showAdvanced)}>
                    <DisclosureArrow size={15} /> Advanced
                  </button>
                </div>
                <Collapse id={advancedId} open={showAdvanced}>
                  <div className="expense-bulk-buttons">
                    <button type="button" className="button secondary" onClick={exportPdf} disabled={exporting}>
                      {exporting ? <LoaderCircle size={15} className="spin" /> : <FileDown size={15} />} Export as PDF
                    </button>
                    <button type="button" className="button secondary" onClick={copyJson}><Braces size={15} /> Copy JSON format</button>
                  </div>
                </Collapse>
              </div>
            </>
          )}
        </div>
      )}
      {status && <p className="notice success expense-bulk-notice" role="status">{status}</p>}
      {error && <p className="notice error expense-bulk-notice" role="alert"><CircleAlert size={18} /> {error}</p>}
      {manualJson && (
        <div className="field expense-bulk-notice">
          <p className="field-hint" role="status">Clipboard unavailable. Copy the selected JSON manually.</p>
          <textarea aria-label={`Selected ${itemName} JSON`} readOnly rows={5} value={manualJson}
            ref={(input) => {
              input?.focus();
              input?.select();
            }} />
        </div>
      )}
      {rows.length > 0 ? (
        <TransactionTable rows={rows} itemName={itemName} merchantsByKey={merchantsByKey} taxonomy={taxonomy} onMerchantSave={onSave}
          selectedExpenseKeys={selected} onToggleExpense={toggleExpense}
          onChangeEnrichment={(row) => openAction(row.enriched ? "resetEnrichment" : "markEnriched", [row])} />
      ) : empty}
      {action?.type === "delete" && (
        <ConfirmDelete title={`Delete ${selectedCount}?`} action={`Delete selected ${itemName}s`}
          description={`This removes the selected ${itemName}s from this view. Imported statement rows are kept.`}
          onConfirm={async () => {
            onSave((await hideExpenses(action.keys)).workspace);
            setSelected(new Set());
            setStatus(`Deleted ${selectedCount}.`);
          }} onClose={() => setAction(null)} />
      )}
      {changingEnrichment && (
        <ConfirmDelete title={`${enrichmentAction} for ${selectedCount}?`} action={enrichmentAction}
          confirmStyle={marking ? "primary" : "danger"}
          description={marking
            ? "Future enrichment will skip these transactions. Existing times and other details will stay as they are."
            : "These transactions will be considered for future enrichment. Details you added may be overwritten in a future run. Nothing else changes now."}
          onConfirm={async () => {
            const { workspace, changed } = await setTransactionEnriched(action.keys, marking);
            onSave(workspace);
            setStatus(marking ? `Marked ${countLabel(changed, itemName)} as enriched.`
              : `Reset enrichment for ${countLabel(changed, itemName)}.`);
          }} onClose={() => setAction(null)} />
      )}
      {(action?.type === "categories" || action?.type === "tags") && (
        <BulkLabelEditor kind={action.type} count={action.keys.length} itemName={itemName} taxonomy={taxonomy}
          canUnassignTags={selection.some(({ tagIds }) => tagIds.length)}
          onSave={async (draft) => {
            onSave((await saveExpenseLabels(action.keys, action.type, draft)).workspace);
            setStatus(draft ? `Updated ${selectedCount}.` : `Removed ${action.type} from ${selectedCount}.`);
          }} onClose={() => setAction(null)} />
      )}
    </>
  );
}
