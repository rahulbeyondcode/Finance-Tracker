import { useEffect, useId, useRef } from "react";
import { History } from "lucide-react";
import { TagPill } from "./Labels.jsx";
import { MerchantDetails } from "./MerchantDetails.jsx";
import { countLabel, formatMoney, formatTransactionDate, formatTransactionTime } from "./transactionData.js";

function PreviousExpense({ expense, taxonomy, onUse }) {
  const headingId = useId();
  const category = taxonomy.categories.find(({ id }) => id === expense.categoryId);
  const tags = taxonomy.tags.filter(({ id }) => expense.tagIds.includes(id));
  const time = formatTransactionTime(expense.time);

  return (
    <article className="merchant-details previous-expense" aria-labelledby={headingId}>
      <div className="previous-expense-heading">
        <div>
          <h3 id={headingId}>{expense.title || expense.merchantAlias}</h3>
          <p className="field-hint">
            <time dateTime={expense.date}>{formatTransactionDate(expense.date)}</time>
            {time && ` · ${time}${expense.timeSource === "assumed" ? " (assumed)" : ""}`}
          </p>
        </div>
        <strong className="numeric">−{formatMoney(expense.amount, expense.currency)}</strong>
      </div>
      {expense.description && <p>{expense.description}</p>}
      <dl className="merchant-values">
        <div><dt>Category</dt><dd>{category?.title ?? "No category"}</dd></div>
        <div>
          <dt>Tags</dt>
          <dd className="tag-pills">{tags.length ? tags.map((tag) => <TagPill key={tag.id} tag={tag} />) : "No tags"}</dd>
        </div>
      </dl>
      {onUse && <button type="button" className="button secondary" aria-describedby={headingId}
        onClick={() => onUse(expense)}>Use this</button>}
    </article>
  );
}

export default function MerchantExpenseHistory({ name, merchant, expenses, taxonomy, onUse, onClose }) {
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

  function useExpense(expense) {
    dialog.current.close();
    onUse(expense);
  }

  return (
    <dialog ref={dialog} className="merchant-dialog ledger-edit-dialog merchant-history-dialog" aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}>
      <header className="statement-tag-header">
        <span className="heading-icon lavender"><History size={21} aria-hidden="true" /></span>
        <div>
          <h2 id={headingId} ref={heading} tabIndex={-1}>Previous expenses</h2>
          <p className="field-hint">{name} · {countLabel(expenses.length, "saved expense")}</p>
        </div>
      </header>
      <div className="merchant-modal-body">
        {merchant && <MerchantDetails id={`${headingId}-merchant`} merchant={{ name, details: merchant }} taxonomy={taxonomy} />}
        {expenses.length ? expenses.map((expense) => (
          <PreviousExpense key={expense.id} expense={expense} taxonomy={taxonomy} onUse={onUse ? useExpense : undefined} />
        )) : <p className="field-hint merchant-history-empty">No previous expenses found for this merchant.</p>}
      </div>
      <footer className="merchant-modal-footer">
        <div className="confirm-actions"><button type="button" className="button secondary" onClick={close}>Close</button></div>
      </footer>
    </dialog>
  );
}
