import { useId, useRef, useState } from "react";
import { Braces, Check, ChevronDown, CircleAlert, Download, List, ListFilter, LoaderCircle, ReceiptText, Trash2 } from "lucide-react";
import { Collapse, preventRepeatClickSelection } from "./Disclosure.jsx";
import Mascot from "./Mascot.jsx";
import { MerchantDetails, MerchantDetailsToggle, MerchantRowActions } from "./MerchantDetails.jsx";
import { TagPill } from "./Labels.jsx";
import {
  countLabel, formatMoney, formatTransactionDate, formatTransactionTime, getMissingReviewFields, getReviewMatchAction,
  hasLabels, hasUnconfirmedTime,
} from "./transactionData.js";
import { deleteAllStatements } from "./workspace.js";

function ParserFilter({ parsers, value, onChange }) {
  return (
    <label className="filter select-wrap">
      <ListFilter size={16} />
      <span className="sr-only">Filter by parser</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">All parsers</option>
        {parsers.map((parser) => <option key={parser.id} value={parser.id}>{parser.name}</option>)}
      </select>
      <ChevronDown size={15} />
    </label>
  );
}

function DeleteStatements({ disabled, onDelete }) {
  const dialog = useRef(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [deleted, setDeleted] = useState(false);

  async function handleDelete() {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const { workspace } = await deleteAllStatements();
      dialog.current?.close();
      onDelete(workspace);
      setDeleted(true);
    } catch (error) {
      setError(error.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="archive-actions">
      {deleted && disabled && <p className="notice success" role="status"><Check size={18} /> All imported statements deleted.</p>}
      <a className="button secondary" href="#local-data">Manage individual statements</a>
      <button type="button" className="button danger-outline" disabled={disabled}
        onClick={() => {
          setError("");
          dialog.current?.showModal();
        }}>
        <Trash2 size={16} /> Delete all imported statements
      </button>
      <dialog ref={dialog} className="confirm-dialog" aria-labelledby="delete-statements-title"
        aria-describedby="delete-statements-description" onCancel={(event) => {
          if (pending) event.preventDefault();
        }}>
        <h2 id="delete-statements-title">Delete all imported statements?</h2>
        <p id="delete-statements-description">
          This permanently removes every saved statement and transaction from this browser, across all parsers.
          Saved parsers and merchant details will be kept.
        </p>
        {error && <p className="notice error" role="alert"><CircleAlert size={18} /> {error}</p>}
        <div className="confirm-actions">
          <button type="button" className="button secondary" disabled={pending} onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="button" className="button danger" disabled={pending} onClick={handleDelete}>
            {pending && <LoaderCircle className="spin" size={17} />} Delete all statements
          </button>
        </div>
      </dialog>
    </div>
  );
}

export function TransactionArchive({ parsers, transactions, taxonomy, statementFilter, initialParserId, hasStatements, onDelete }) {
  const [filter, setFilter] = useState(initialParserId);
  const availableParsers = new Map(parsers.map((parser) => [parser.id, parser]));
  for (const { parserId, parserName } of transactions) {
    if (!availableParsers.has(parserId)) availableParsers.set(parserId, { id: parserId, name: parserName });
  }
  const activeFilter = availableParsers.has(filter) ? filter : "";
  const rows = activeFilter
    ? transactions.filter(({ parserId }) => parserId === activeFilter)
    : transactions;

  return (
    <section className="card saved-card" id="transactions" tabIndex={-1} aria-labelledby="transactions-title">
      <div className="card-heading">
        <span className="heading-icon pink"><ReceiptText size={21} /></span>
        <div>
          <h2 id="transactions-title">Saved transactions</h2>
          <p>{statementFilter || "Review and export transactions by parser."}</p>
        </div>
        {statementFilter ? <a className="button secondary" href="#local-data">Back to saved statements</a>
          : <ParserFilter parsers={[...availableParsers.values()]} value={activeFilter} onChange={setFilter} />}
      </div>
      {!statementFilter && <DeleteStatements disabled={!hasStatements} onDelete={onDelete} />}
      <TransactionView rows={rows} taxonomy={taxonomy} allowDownload showSourceFile={Boolean(statementFilter)}
        emptyMessage={activeFilter && transactions.length > 0 ? "No saved transactions from this parser." : undefined} />
      {rows.length > 0 && <div className="table-footer">{countLabel(rows.length, "transaction")}</div>}
    </section>
  );
}

export function TransactionView({
  rows, allowDownload = false, showSourceFile = false, onResolve, onEdit, onToggleExcluded, onViewMerchantHistory,
  reviewBusy, taxonomy, emptyMessage,
}) {
  const [format, setFormat] = useState("table");
  const json = () => JSON.stringify(rows.map(({ key, statementTagIds, ...values }) => values), null, 2);

  function downloadJson() {
    const url = URL.createObjectURL(new Blob([json()], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "transactions.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (!rows.length) {
    return (
      <div className="empty-state transaction-empty">
        <Mascot pose={emptyMessage ? "confused" : "asleep"} />
        <strong>No transactions to show</strong>
        <p>{emptyMessage ?? (allowDownload ? "Transactions will appear here once you save an import." : "No readable transactions were found.")}</p>
      </div>
    );
  }

  return (
    <>
      <div className="transaction-toolbar">
        <div className="segmented compact" aria-label="Transaction display" role="group">
          <button type="button" aria-pressed={format === "table"} onClick={() => setFormat("table")}>
            <List size={15} /> Table
          </button>
          <button type="button" aria-pressed={format === "json"} onClick={() => setFormat("json")}>
            <Braces size={15} /> JSON
          </button>
        </div>
        {allowDownload && (
          <button type="button" className="button secondary" onClick={downloadJson}>
            <Download size={16} /> Download JSON
          </button>
        )}
      </div>
      {format === "json" ? (
        <pre className="json-output" aria-label="Transaction JSON" tabIndex={0}><code>{json()}</code></pre>
      ) : <TransactionTable rows={rows} showSourceFile={showSourceFile} onResolve={onResolve} onEdit={onEdit}
        onToggleExcluded={onToggleExcluded} onViewMerchantHistory={onViewMerchantHistory} reviewBusy={reviewBusy} taxonomy={taxonomy} />}
    </>
  );
}

export function TableCell({ label, className, children }) {
  return (
    <td className={className} role="cell">
      {label && <span className="table-cell-label" aria-hidden="true">{label}</span>}
      {children}
    </td>
  );
}

const reviewLabels = {
  new: "New transaction",
  restored: "Restore transaction",
  duplicate: "Confirmed duplicate",
  conflict: "Conflict",
  update: "Existing transaction",
};

export function getReviewState(row) {
  if (row.excluded) return "excluded";
  if (row.outcome === "conflict" || row.merchantBlocker === "alias-conflict" || row.enrichmentStatus === "conflict") return "conflict";
  if (row.merchantBlocker === "fuzzy") return "fuzzy";
  if (getMissingReviewFields(row).length || hasUnconfirmedTime(row)) return "warning";
  return "normal";
}

function TransactionRow({
  row, itemName, merchant, merchantsByKey, taxonomy, band, startsDate, onMerchantSave, selected, onToggleExpense, showSourceFile, onResolve, onEdit,
  onChangeEnrichment, onToggleExcluded, onViewMerchantHistory, reviewBusy,
}) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const classes = [startsDate && "date-group-start", merchant && "expense-summary-row"].filter(Boolean).join(" ");
  const merchantName = (merchant?.details && merchant.name) || (row.merchantName ?? row.merchantAlias ?? row.description);
  const showTransactionDetails = Boolean(merchant || onResolve);
  const title = (showTransactionDetails && row.title?.trim()) || merchantName;
  const assumed = row.timeSource === "assumed";
  const time = formatTransactionTime(row.time);
  const reviewState = onResolve ? getReviewState(row) : undefined;
  const excludedLabel = row.outcome === "update" ? "Timestamp update skipped" : "Excluded from import";
  const readyToAdd = reviewState === "normal" && (row.outcome === "new" || row.outcome === "restored");
  const matchAction = onResolve && !row.excluded && getReviewMatchAction(row);
  const category = showTransactionDetails && taxonomy.categories.find(({ id }) => id === row.categoryId);
  const tagIds = row.tagIds ?? row.statementTagIds ?? [];
  const tags = taxonomy?.tags.filter(({ id }) => tagIds.includes(id)) ?? [];
  const extraAccountTag = row.accountTag && !tags.some(({ name }) => name === row.accountTag);
  const merchantLink = onViewMerchantHistory && (
    <button type="button"
      className={`preview-merchant-link ${title === merchantName ? "transaction-title" : "transaction-detail transaction-merchant-name"}`}
      aria-haspopup="dialog" title={`Previous expenses for ${merchantName}`} onClick={() => onViewMerchantHistory(row)}>
      {merchantName}
    </button>
  );
  const descriptionContent = (
    <>
      {merchant ? (
        <MerchantDetailsToggle name={merchantName} label={title} expanded={expanded} detailsId={detailsId}
          hasExtraDetails={merchant.hasProfileDetails || hasLabels(row)} />
      ) : (title === merchantName && merchantLink) || <span className="transaction-title">{title}</span>}
      {title !== merchantName && (merchantLink || <span className="transaction-detail transaction-merchant-name">{merchantName}</span>)}
      {showTransactionDetails && row.merchantAlias && row.description &&
        <span className="transaction-detail">{row.description}</span>}
      {onResolve && row.merchantName && row.merchantAlias !== row.merchantName &&
        <span className="transaction-detail">Statement: {row.merchantAlias}</span>}
      {row.reference && <span className="transaction-detail">Ref: {row.reference}</span>}
    </>
  );

  return (
    <tr role="row" data-date-band={band} className={classes || undefined}
      data-review-state={reviewState === "normal" ? undefined : reviewState}
      data-review-ready={readyToAdd || undefined}
      onMouseDown={merchant ? preventRepeatClickSelection : undefined}
      onClick={merchant ? () => setExpanded(!expanded) : undefined}>
      {merchant && onToggleExpense && (
        <td className="expense-selection" role="cell" aria-label="Selection">
          <label className="expense-checkbox" onClick={(event) => event.stopPropagation()}>
            <input type="checkbox" aria-label={`Select ${itemName} for ${merchantName} on ${formatTransactionDate(row.date)}`}
              checked={selected} onChange={() => onToggleExpense(row.id)} />
          </label>
        </td>
      )}
      <TableCell className="date">
        <time dateTime={row.date}>{formatTransactionDate(row.date)}</time>
        {time && <span className="transaction-detail">{time}{assumed && " (assumed)"}</span>}
        {onChangeEnrichment && (
          <button type="button" className="enrichment-badge" data-enriched={row.enriched || undefined}
            title={row.enriched ? "Reset enrichment" : "Mark as enriched"} onClick={(event) => {
              event.stopPropagation();
              onChangeEnrichment(row);
            }}>
            {row.enriched ? "Enriched" : "Not enriched"}
          </button>
        )}
      </TableCell>
      <TableCell className={merchant ? "description merchant-cell" : "description"}>
        {merchant ? <div className="merchant-summary">{descriptionContent}</div> : descriptionContent}
        {merchant && (
          <Collapse open={expanded} className="merchant-expand">
            <MerchantDetails id={detailsId} merchant={merchant} source={row} taxonomy={taxonomy} />
          </Collapse>
        )}
      </TableCell>
      <TableCell className={`numeric amount ${row.direction}`}>
        {row.direction === "debit" ? "−" : "+"}{formatMoney(row.amount, row.currency)}
      </TableCell>
      {showTransactionDetails ? (
        <>
          <TableCell label="Category" className="transaction-category">
            <span className={category ? undefined : "field-hint"}>{category?.title ?? "No category"}</span>
          </TableCell>
          <TableCell label="Tags" className="transaction-tags">
            {extraAccountTag || tags.length > 0 ? (
              <span className="tag-pills">
                {extraAccountTag && <span className="parser-tag">{row.accountTag}</span>}
                {tags.map((tag) => <TagPill key={tag.id} tag={tag} />)}
              </span>
            ) : <span className="field-hint">No tags</span>}
          </TableCell>
        </>
      ) : (
        <>
          <TableCell label="Balance" className="transaction-context numeric">
            {row.balance == null ? "—" : formatMoney(row.balance, row.currency)}
          </TableCell>
          <TableCell label="Parser" className="transaction-parser">
            {!tags.some(({ name }) => name === (row.accountTag ?? row.parserName)) &&
              <span className="parser-tag">{row.accountTag ?? row.parserName}</span>}
            {row.accountTag && row.accountTag !== row.parserName && !tags.some(({ name }) => name === row.parserName) &&
              <span className="transaction-detail">{row.parserName}</span>}
            {showSourceFile && row.spentFrom && row.spentFrom !== row.parserName && row.spentFrom !== row.accountTag &&
              <span className="transaction-detail">Parsed funding: {row.spentFrom}</span>}
            {showSourceFile && <span className="transaction-detail">{row.sourceFile}</span>}
            {tags.length > 0 && <span className="tag-pills">{tags.map((tag) => <TagPill key={tag.id} tag={tag} />)}</span>}
          </TableCell>
        </>
      )}
      {merchant && (
        <TableCell className="merchant-row-actions">
          <MerchantRowActions merchant={merchant} taxonomy={taxonomy} onSave={onMerchantSave} expense={row}
            merchantsByKey={merchantsByKey} />
        </TableCell>
      )}
      {onResolve && (
        <TableCell label="Review" className="statement-review-status">
          <div className="preview-row-details">
            <span className="preview-row-state">
              {row.excluded ? excludedLabel : reviewState === "conflict" ? "Needs resolution" :
                reviewState === "fuzzy" ? "Merchant suggestion" : reviewLabels[row.outcome]}
            </span>
            {reviewState === "warning" && <span className="transaction-detail">
              {getMissingReviewFields(row).length ? "Some details are missing" : "Time is assumed"}
            </span>}
            {row.enrichmentStatus === "enriched" && <span className="transaction-detail preview-row-matched">Timestamp matched</span>}
            {row.enrichmentStatus === "unmatched" && <span className="transaction-detail">No helper timestamp applied</span>}
          </div>
          <div className="preview-row-actions">
            {matchAction && (
              <button type="button" className="button secondary" onClick={() => onResolve(row.key)}>
                {matchAction}
              </button>
            )}
            {onEdit && !row.excluded && <button type="button" className="button secondary" onClick={() => onEdit(row)}>Edit</button>}
            {onToggleExcluded && (
              <button type="button" className="button text" disabled={reviewBusy} onClick={() => onToggleExcluded(row)}>
                {row.excluded ? "Include row" : "Exclude row"}
              </button>
            )}
          </div>
        </TableCell>
      )}
    </tr>
  );
}

export function TransactionTable({
  rows, itemName = "expense", merchantsByKey, taxonomy, onMerchantSave, selectedExpenseKeys, onToggleExpense, showSourceFile,
  onResolve, onEdit, onChangeEnrichment, onToggleExcluded, onViewMerchantHistory, reviewBusy,
}) {
  const expenses = Boolean(merchantsByKey);
  const showTransactionDetails = expenses || Boolean(onResolve);
  const dateBands = new Map();
  for (const { date } of rows) {
    if (!dateBands.has(date)) dateBands.set(date, dateBands.size % 2);
  }

  return (
    <div className="table-scroll" tabIndex={0} role="region"
      aria-label={expenses ? (itemName === "credit" ? "Credits table" : "Expenses table") : "Transaction table"}>
      <table className={`responsive-table transaction-table${expenses ? " expandable-table expense-table" : ""}${onResolve ? " statement-review-table" : ""}`} role="table">
        <thead role="rowgroup">
          <tr role="row">
            {expenses && onToggleExpense && <th role="columnheader" scope="col" aria-label="Selection" />}
            <th role="columnheader" scope="col">Date</th>
            <th role="columnheader" scope="col">{showTransactionDetails ? "Transaction" : "Description"}</th>
            <th role="columnheader" scope="col" className="numeric amount-heading">Amount</th>
            {showTransactionDetails ? (
              <>
                <th role="columnheader" scope="col">Category</th>
                <th role="columnheader" scope="col">Tags</th>
              </>
            ) : (
              <>
                <th role="columnheader" scope="col" className="numeric">Balance</th>
                <th role="columnheader" scope="col">Parser</th>
              </>
            )}
            {expenses && <th role="columnheader" scope="col" className="actions-heading">Actions</th>}
            {onResolve && <th role="columnheader" scope="col">Review</th>}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((row, index) => (
            <TransactionRow
              key={row.id ?? row.key}
              row={row}
              itemName={itemName}
              band={dateBands.get(row.date)}
              startsDate={index > 0 && row.date !== rows[index - 1].date}
              merchant={merchantsByKey?.get(row.merchantId)}
              merchantsByKey={merchantsByKey}
              taxonomy={taxonomy}
              onMerchantSave={onMerchantSave}
              selected={selectedExpenseKeys?.has(row.id)}
              onToggleExpense={onToggleExpense}
              showSourceFile={showSourceFile}
              onResolve={onResolve}
              onEdit={onEdit}
              onChangeEnrichment={onChangeEnrichment}
              onToggleExcluded={onToggleExcluded}
              onViewMerchantHistory={onViewMerchantHistory}
              reviewBusy={reviewBusy}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
