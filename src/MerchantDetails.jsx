import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, CircleAlert, ClipboardList, LoaderCircle, Pencil, Plus, Trash2, X } from "lucide-react";
import ConfirmDelete from "./ConfirmDelete.jsx";
import { MerchantLabels, TagPill } from "./Labels.jsx";
import { deleteMerchant, hideExpense, saveMerchantDetails } from "./workspace.js";

function MerchantEditor({ initial, expense, taxonomy, onSave, onClose }) {
  const [title, setTitle] = useState(initial.title);
  const [nickname, setNickname] = useState(initial.details?.nickname ?? "");
  const [fields, setFields] = useState(() => (initial.details?.fields ?? []).map((field, id) => ({ ...field, id })));
  const [selection, setSelection] = useState(() => {
    const assignment = expense ? expense.assignment : initial.details;
    return {
      categoryId: assignment?.categoryId ?? "",
      tagIds: assignment?.tagIds ?? [],
      newLabels: { categories: [], tags: [] },
    };
  });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const nextFieldId = useRef(fields.length);
  const newFieldId = useRef(null);
  const dialog = useRef(null);
  const headingId = useId();

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  function addField() {
    const id = nextFieldId.current++;
    newFieldId.current = id;
    setFields((current) => [...current, { id, name: "", value: "" }]);
  }

  function changeField(id, property, value) {
    setFields((current) => current.map((field) => field.id === id ? { ...field, [property]: value } : field));
  }

  function dismiss() {
    dialog.current?.close();
    onClose();
  }

  async function handleSave(event) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const { workspace } = await saveMerchantDetails(initial, { title, nickname, fields, ...selection }, expense);
      onSave(workspace);
      dismiss();
    } catch (error) {
      setError(error.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <dialog ref={dialog} className="merchant-dialog" aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) dismiss();
      }}>
      <h2 id={headingId}>{expense ? "Edit expense" : "Edit merchant"}</h2>
      <form className="merchant-modal-form" aria-labelledby={headingId} onSubmit={handleSave}>
        <div className="merchant-modal-body">
          {expense && <p className="field-hint">Title, nickname and custom fields are shared merchant details.</p>}
          <label className="field">
            <span className="field-label">Title</span>
            <input value={title} onChange={(event) => setTitle(event.target.value)} required disabled={pending} />
          </label>
          <label className="field">
            <span className="field-label">Nickname (optional)</span>
            <input value={nickname} onChange={(event) => setNickname(event.target.value)} disabled={pending} />
          </label>
          <div className="expense-label-settings">
            <p className="field-hint">
              {expense ? "Category and tags apply only to this expense." : "Category and tags are defaults for future expenses."}
            </p>
            <MerchantLabels taxonomy={taxonomy} selection={selection} onChange={setSelection} disabled={pending} />
          </div>
          {fields.map(({ id, name, value }, index) => (
            <div key={id} className="merchant-field">
              <label className="field">
                <span className="field-label">Field name</span>
                <input aria-label={`Field name ${index + 1}`} value={name} required disabled={pending}
                  ref={(input) => {
                    if (input && newFieldId.current === id) {
                      newFieldId.current = null;
                      input.focus();
                    }
                  }}
                  onChange={(event) => changeField(id, "name", event.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">Value</span>
                <input aria-label={`Field value ${index + 1}`} value={value} disabled={pending}
                  onChange={(event) => changeField(id, "value", event.target.value)} />
              </label>
              <button type="button" className="icon-button" aria-label={`Remove field ${index + 1}`} disabled={pending}
                onClick={() => setFields((current) => current.filter((field) => field.id !== id))}>
                <X size={17} />
              </button>
            </div>
          ))}
        </div>
        <div className="merchant-modal-footer">
          {error && <p className="notice error" role="alert"><CircleAlert size={18} /> {error}</p>}
          <button type="button" className="button secondary add-merchant-field" onClick={addField} disabled={pending}>
            <Plus size={16} /> Add field
          </button>
          <div className="confirm-actions">
            <button type="submit" className="button primary" disabled={pending}>
              {pending && <LoaderCircle className="spin" size={17} />} {expense ? "Save expense" : "Save merchant"}
            </button>
            <button type="button" className="button secondary" onClick={dismiss} disabled={pending}>Cancel</button>
          </div>
        </div>
      </form>
    </dialog>
  );
}

export function MerchantDetailsToggle({ name, expanded, detailsId, hasExtraDetails }) {
  const indicatorId = `${detailsId}-indicator`;
  return (
    <button type="button" className="merchant-toggle" aria-expanded={expanded}
      aria-controls={expanded ? detailsId : undefined}
      aria-describedby={hasExtraDetails ? indicatorId : undefined}
      aria-label={`${expanded ? "Hide" : "Show"} details for ${name}`}>
      <ChevronDown size={17} /> <span>{name}</span>
      {hasExtraDetails && (
        <span id={indicatorId} className="merchant-details-indicator" title="Additional merchant details">
          <ClipboardList size={13} aria-hidden="true" />
          <span className="sr-only">Additional merchant details</span>
        </span>
      )}
    </button>
  );
}

export function MerchantRowActions({ merchant, taxonomy, onSave, expense }) {
  const [editor, setEditor] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const type = expense ? "expense" : "merchant";

  return (
    <div className="row-actions" onClick={(event) => event.stopPropagation()}>
      <button type="button" className="icon-button row-action" aria-label={`Edit ${type}`} title={`Edit ${type}`}
        onClick={() => setEditor({ merchant, expense })}><Pencil size={16} /></button>
      <button type="button" className="icon-button row-action row-delete" aria-label={`Delete ${type}`} title={`Delete ${type}`}
        onClick={() => setConfirming(true)}><Trash2 size={16} /></button>
      {editor && <MerchantEditor initial={editor.merchant} expense={editor.expense}
        taxonomy={taxonomy} onSave={onSave} onClose={() => setEditor(null)} />}
      {confirming && <ConfirmDelete title={`Delete ${type}?`} action={`Delete ${type}`}
        description={expense
          ? "This removes the expense from your spending views. The imported statement and its original rows are kept."
          : "This removes the merchant from the directory and clears its saved details. Its expenses and statements are kept."}
        onConfirm={async () => onSave((await (expense ? hideExpense(expense.expenseKey) : deleteMerchant(merchant.key))).workspace)}
        onClose={() => setConfirming(false)} />}
    </div>
  );
}

export function MerchantDetails({ id, merchant, source, taxonomy, showExpensesLink = false }) {
  const { key, name, title, details } = merchant;
  const assignment = source ? source.assignment : details;
  const category = taxonomy.categories.find(({ id }) => id === assignment?.categoryId);
  const tags = taxonomy.tags.filter(({ id }) => assignment?.tagIds?.includes(id));

  return (
    <section id={id} aria-labelledby={`${id}-title`} className="merchant-details"
      onClick={(event) => event.stopPropagation()}>
      <h3 id={`${id}-title`} className="sr-only">Details for {name}</h3>
      <dl className="merchant-values">
        <div><dt>Title</dt><dd>{name}</dd></div>
        {details?.nickname && <div><dt>Merchant</dt><dd>{title}</dd></div>}
        {category && <div><dt>Category</dt><dd>{category.title}</dd></div>}
        {tags.length > 0 && (
          <div><dt>Tags</dt><dd className="tag-pills">{tags.map((tag) => <TagPill key={tag.id} tag={tag} />)}</dd></div>
        )}
        {details?.fields?.map(({ name, value }) => (
          <div key={name}><dt>{name}</dt><dd>{value || "—"}</dd></div>
        ))}
      </dl>
      {source && (
        <>
          <hr />
          <dl className="merchant-values merchant-source-values">
            <div><dt>Statement:</dt><dd>{source.sourceFile}</dd></div>
            <div><dt>Parser:</dt><dd>{source.parserName}</dd></div>
            {source.description !== name && source.description !== title && (
              <div className="merchant-source-description"><dt>Statement description:</dt><dd>{source.description}</dd></div>
            )}
          </dl>
        </>
      )}
      {showExpensesLink && (
        <div className="merchant-detail-actions">
          <a href={`#expenses?merchant=${encodeURIComponent(key)}`} className="button secondary">
            View expenses <ArrowUpRight size={14} />
          </a>
        </div>
      )}
    </section>
  );
}
