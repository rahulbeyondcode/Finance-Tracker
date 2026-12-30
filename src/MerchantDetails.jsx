import { useId, useState } from "react";
import { ArrowUpRight, ClipboardList, Pencil, Trash2 } from "lucide-react";
import ConfirmDelete from "./ConfirmDelete.jsx";
import { DisclosureArrow } from "./Disclosure.jsx";
import { TagPill } from "./Labels.jsx";
import MerchantEditor from "./MerchantEditor.jsx";
import TransactionEditor from "./TransactionEditor.jsx";
import { deleteMerchant, hideExpenses, saveExpense, saveMerchantDetails } from "./workspace.js";

export function MerchantDetailsToggle({ name, label = name, expanded, detailsId, hasExtraDetails }) {
  const indicatorId = `${detailsId}-indicator`;
  const description = label === name ? name : `${name} — ${label}`;
  return (
    <button type="button" className="merchant-toggle" aria-expanded={expanded}
      aria-controls={expanded ? detailsId : undefined}
      aria-describedby={hasExtraDetails ? indicatorId : undefined}
      aria-label={`${expanded ? "Hide" : "Show"} details for ${description}`}>
      <DisclosureArrow size={17} /> <span>{label}</span>
      {hasExtraDetails && (
        <span id={indicatorId} className="merchant-details-indicator" title="Additional merchant details">
          <ClipboardList size={13} aria-hidden="true" />
          <span className="sr-only">Additional merchant details</span>
        </span>
      )}
    </button>
  );
}

export function MerchantRowActions({ merchant, taxonomy, onSave, expense, merchantsByKey }) {
  const [editor, setEditor] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const type = expense ? (expense.direction === "credit" ? "credit" : "expense") : "merchant";

  return (
    <div className="row-actions" onClick={(event) => event.stopPropagation()}>
      <button type="button" className="icon-button row-action" aria-label={`Edit ${type}`} title={`Edit ${type}`}
        onClick={() => setEditor({ merchant, expense })}><Pencil size={16} /></button>
      <button type="button" className="icon-button row-action row-delete" aria-label={`Delete ${type}`} title={`Delete ${type}`}
        onClick={() => setConfirming(true)}><Trash2 size={16} /></button>
      {editor && (editor.expense ? (
        <TransactionEditor row={{ ...editor.expense, merchantName: editor.merchant.details ? editor.merchant.name : editor.expense.merchantAlias }}
          taxonomy={taxonomy} title={`Edit ${type}`} action={`Save ${type}`}
          merchantChoices={[...merchantsByKey.values()].flatMap(({ details }) => details ?? [])}
          onSave={async (draft) => onSave((await saveExpense(editor.expense, draft)).workspace)}
          onClose={() => setEditor(null)} />
      ) : <MerchantEditor merchant={editor.merchant.details} taxonomy={taxonomy}
        onSave={async (original, draft) => onSave((await saveMerchantDetails(original, draft)).workspace)}
        onClose={() => setEditor(null)} />)}
      {confirming && <ConfirmDelete title={expense ? `Delete ${type}?` : `Delete merchant “${merchant.name}”?`} action={`Delete ${type}`}
        description={expense
          ? `This removes the ${type} from this view. You can restore it by importing its statement again.`
          : "This removes the merchant profile and its links. Transactions keep their original statement merchant names and saved details."}
        onConfirm={async () => onSave((await (expense ? hideExpenses([expense.id]) : deleteMerchant(merchant.details))).workspace)}
        onClose={() => setConfirming(false)} />}
    </div>
  );
}

export function MerchantDetails({ id, merchant, source, taxonomy, showExpensesLink = false }) {
  const { key, name, details } = merchant;
  const labels = source ?? details;
  const category = taxonomy.categories.find(({ id }) => id === labels.categoryId);
  const tags = taxonomy.tags.filter(({ id }) => labels.tagIds.includes(id));

  return (
    <section id={id} aria-labelledby={`${id}-title`} className="merchant-details"
      onClick={(event) => event.stopPropagation()}>
      <h3 id={`${id}-title`} className="sr-only">Details for {name}</h3>
      <dl className="merchant-values">
        <div><dt>Merchant</dt><dd>{name}</dd></div>
        {details?.nickname && <div><dt>Original name</dt><dd>{details.name}</dd></div>}
        {!source && details?.defaultTitle && <div><dt>Default title</dt><dd>{details.defaultTitle}</dd></div>}
        {!source && details?.defaultDescription && <div><dt>Default description</dt><dd>{details.defaultDescription}</dd></div>}
        {!source && details?.aliases.length > 0 && <div><dt>Aliases</dt>{details.aliases.map((alias) => <dd key={alias}>{alias}</dd>)}</div>}
        {category && <div><dt>Category</dt><dd>{category.title}</dd></div>}
        {tags.length > 0 && (
          <div><dt>Tags</dt><dd className="tag-pills">{tags.map((tag) => <TagPill key={tag.id} tag={tag} />)}</dd></div>
        )}
        {details?.fields.map(({ name, value }) => (
          <div key={name}><dt>{name}</dt><dd>{value || "—"}</dd></div>
        ))}
      </dl>
      {source && (
        <>
          <hr />
          <dl className="merchant-values merchant-source-values">
            <div><dt>Statement:</dt><dd>{source.sourceFile}</dd></div>
            <div><dt>Parser:</dt><dd>{source.parserName}</dd></div>
            {source.accountTag !== source.parserName && <div><dt>Account tag:</dt><dd>{source.accountTag}</dd></div>}
            <div className="merchant-source-description"><dt>Statement merchant:</dt><dd>{source.merchantAlias}</dd></div>
          </dl>
        </>
      )}
      {showExpensesLink && (
        <div className="merchant-detail-actions">
          <a href={`#expenses?merchant=${encodeURIComponent(key)}&dates=all`} className="button secondary">
            View expenses <ArrowUpRight size={14} />
          </a>
        </div>
      )}
    </section>
  );
}
