import { useEffect, useId, useRef, useState } from "react";
import { ArrowRight, CircleAlert, Tags } from "lucide-react";
import { LabelPicker } from "./Labels.jsx";
import { countLabel, formatMoney, formatTransactionDate, getMerchantKey } from "./transactionData.js";
import { DEFAULT_TAG_COLOR } from "./workspace.js";

export default function StatementTagging({ match, tags, onAdd, onClose }) {
  const dialog = useRef(null);
  const heading = useId();
  const tagHintId = useId();
  const { parser, statement } = match;
  const [statementTags, setStatementTags] = useState(() => {
    const names = parser.tagIds.map((id) => tags.find((tag) => tag.id === id)?.name).filter(Boolean);
    return names.length ? names : [parser.name];
  });
  const [rowOverrides, setRowOverrides] = useState(() => statement.transactions.map(() => null));
  const [selection, setSelection] = useState(() => new Set(statement.transactions.map((_, index) => index)));
  const [draft, setDraft] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const rows = rowOverrides.map((override) => override ?? statementTags);
  const allSelected = rows.length > 0 && selection.size === rows.length;
  const selectedRows = [...selection].map((index) => rows[index]);
  const first = selectedRows[0] ?? [];
  const sameAccount = selectedRows.every(([accountTag]) => getMerchantKey(accountTag) === getMerchantKey(first[0]));
  const sharedTags = sameAccount ? first.filter((tag, index) =>
    index === 0 || selectedRows.every((row) => row.slice(1).some((name) => getMerchantKey(name) === getMerchantKey(tag))),
  ) : [];
  const pills = draft ?? sharedTags;
  const missingTag = draft?.length === 0;
  const savedTags = new Map(tags.map((tag) => [getMerchantKey(tag.name), tag]));
  const selectedTags = pills.map((name) =>
    savedTags.get(getMerchantKey(name)) ?? { id: `draft:${name}`, name, color: DEFAULT_TAG_COLOR },
  );
  const selectedIds = new Set(selectedTags.map(({ id }) => id));
  const parserTagIds = new Set(parser.tagIds);
  const availableTags = tags.filter(({ id }) => !selectedIds.has(id));
  const parserOptions = availableTags.filter(({ id }) => parserTagIds.has(id)).sort((a, b) => a.name.localeCompare(b.name));
  const choices = [...selectedTags, ...parserOptions, ...availableTags.filter(({ id }) => !parserTagIds.has(id))];

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  function changeSelection(next) {
    setSelection(next);
    if (!next.size) setDraft(null);
  }

  function apply() {
    if (allSelected) {
      setStatementTags(draft);
      setRowOverrides(rowOverrides.map(() => null));
    } else {
      setRowOverrides(rowOverrides.map((row, index) => selection.has(index) ? draft : row));
    }
    setDraft(null);
  }

  function close() {
    dialog.current.close();
    onClose();
  }

  async function add(event) {
    event.preventDefault();
    if (pending || missingTag) return;
    setPending(true);
    setError("");
    try {
      const rowTagNames = draft ? rows.map((row, index) => selection.has(index) ? draft : row) : rows;
      const statementTagNames = allSelected && draft ? draft : statementTags;
      await onAdd({ parser, statement, rowTagNames, statementTagNames });
      close();
    } catch (error) {
      setError(error.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <dialog ref={dialog} className="merchant-dialog statement-tagging" aria-labelledby={heading} onCancel={(event) => {
      event.preventDefault();
      if (!pending) close();
    }}>
      <header className="statement-tag-header">
        <span className="heading-icon lavender" aria-hidden="true"><Tags size={22} /></span>
        <div>
          <h2 id={heading}>Tag statement transactions</h2>
          <p className="field-hint">{statement.sourceFile} · {countLabel(rows.length, "parsed row")}</p>
        </div>
      </header>
      <form className="merchant-modal-form" onSubmit={add}>
        <div className="merchant-modal-body">
          <div className="statement-tag-controls">
            <div className="statement-tag-entry">
              <div className="statement-row-tag-picker" role="group" aria-label="Selected row tags">
                <LabelPicker kind="tags" label="Tags for selected rows" describedBy={tagHintId}
                  labels={choices} selectedIds={[...selectedIds]} disabled={pending || !selection.size} preferMatches
                  onSelect={(id) => setDraft([...pills, tags.find((tag) => tag.id === id).name])}
                  onRemove={(id) => setDraft(pills.filter((_, index) => selectedTags[index].id !== id))}
                  onAdd={(name) => setDraft([...pills, name])} />
              </div>
              <button type="button" className="button secondary" disabled={pending || !selection.size || !draft || missingTag}
                onClick={apply}>Apply tags</button>
            </div>
            <div className="statement-tag-controls-heading">
              <p id={tagHintId} className="field-hint" data-invalid={missingTag || undefined}>
                {missingTag ? "At least one tag is required." :
                  !sameAccount && !draft ? "Selected rows have different account tags. Apply a new set to replace them." :
                    "The first tag is used for account matching."}
                {!missingTag && selection.size > 0 && !allSelected && " Select all rows to apply the same tags to every transaction in this statement."}
              </p>
              <span className="tagging-selection">{selection.size} selected</span>
            </div>
          </div>
          <section className="tagging-rows" aria-label="Parsed transactions">
            <div className="tagging-rows-heading">
              <h3>Parsed transactions</h3>
              <label>
                <input type="checkbox" aria-label="Select all parsed rows" checked={allSelected}
                  disabled={pending || !rows.length}
                  ref={(element) => { if (element) element.indeterminate = selection.size > 0 && selection.size < rows.length; }}
                  onChange={(event) => changeSelection(event.target.checked ? new Set(rows.keys()) : new Set())} />
                Select all
              </label>
            </div>
            <div className="table-scroll" role="region" aria-label="Parsed transaction rows" tabIndex={0}>
              <table className="tagging-table" role="table">
                <thead role="rowgroup">
                  <tr role="row">
                    <th scope="col" role="columnheader" aria-label="Selection" />
                    <th scope="col" role="columnheader">Date</th>
                    <th scope="col" role="columnheader">Statement description</th>
                    <th scope="col" role="columnheader" className="numeric">Amount</th>
                    <th scope="col" role="columnheader">Tags</th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {statement.transactions.map((row, index) => (
                    <tr role="row" key={index} data-selected={selection.has(index) || undefined}>
                      <td role="cell" className="tagging-row-select">
                        <input type="checkbox" aria-label={`Select row ${index + 1}: ${row.description}`} checked={selection.has(index)}
                          disabled={pending} onChange={(event) => {
                            const next = new Set(selection);
                            if (event.target.checked) next.add(index);
                            else next.delete(index);
                            changeSelection(next);
                          }} />
                      </td>
                      <td role="cell" className="tagging-row-date">{formatTransactionDate(row.date)}</td>
                      <td role="cell" className="tagging-row-description">{row.description}</td>
                      <td role="cell" className="numeric tagging-row-amount">
                        {row.direction === "debit" ? "−" : "+"}{formatMoney(row.amount, statement.currency)}
                      </td>
                      <td role="cell" className="tagging-row-pills"><div className="tag-pills">
                        {rows[index].map((tag, index) => (
                          <span className="tag-pill tagging-pill" data-account={index === 0 || undefined} key={tag}>{tag}</span>
                        ))}
                      </div></td>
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
            <button type="submit" className="button primary" disabled={pending || missingTag}>
              Add to review <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
