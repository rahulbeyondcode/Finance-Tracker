import { useId, useRef, useState } from "react";
import { Braces, Check, ChevronDown, CircleAlert, Download, List, ListFilter, LoaderCircle, ReceiptText, Trash2 } from "lucide-react";
import { MerchantDetails, MerchantDetailsToggle, MerchantRowActions } from "./MerchantDetails.jsx";
import { countLabel, formatMoney, formatTransactionDate, getMerchantKey, hasLabels } from "./transactionData.js";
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

export function TransactionArchive({ parsers, transactions, initialParserId, hasStatements, onDelete }) {
  const [filter, setFilter] = useState(initialParserId);
  const activeFilter = parsers.some(({ id }) => id === filter) ? filter : "";
  const rows = activeFilter
    ? transactions.filter(({ parserId }) => parserId === activeFilter)
    : transactions;

  return (
    <section className="card saved-card" id="transactions" tabIndex={-1} aria-labelledby="transactions-title">
      <div className="card-heading">
        <span className="heading-icon mint"><ReceiptText size={21} /></span>
        <div>
          <h2 id="transactions-title">Saved transactions</h2>
          <p>Review and export transactions by parser.</p>
        </div>
        <ParserFilter parsers={parsers} value={activeFilter} onChange={setFilter} />
      </div>
      <DeleteStatements disabled={!hasStatements} onDelete={onDelete} />
      <TransactionView rows={rows} allowDownload />
      {rows.length > 0 && <div className="table-footer">{countLabel(rows.length, "transaction")}</div>}
    </section>
  );
}

export function TransactionView({ rows, allowDownload = false }) {
  const [format, setFormat] = useState("table");
  const json = () => JSON.stringify(rows.map(({ key, ...values }) => values), null, 2);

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
        <span className="empty-icon"><ReceiptText size={22} /></span>
        <strong>No transactions to show</strong>
        <p>{allowDownload ? "Transactions will appear here once you save an import." : "No readable transactions were found."}</p>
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
      ) : <TransactionTable rows={rows} />}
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

function TransactionRow({ row, merchant, taxonomy, band, startsDate, onMerchantSave, selected, onToggleExpense }) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const classes = [startsDate && "date-group-start", merchant && "expense-summary-row"].filter(Boolean).join(" ");
  const description = merchant?.details ? merchant.name : row.description;
  const descriptionContent = (
    <>
      {merchant ? (
        <MerchantDetailsToggle name={description} expanded={expanded} detailsId={detailsId}
          hasExtraDetails={merchant.hasProfileDetails || hasLabels(row.assignment)} />
      ) : description}
      {row.reference && <span className="transaction-detail">Ref: {row.reference}</span>}
    </>
  );

  return (
    <tr role="row" data-date-band={band} data-expanded={expanded || undefined} className={classes || undefined}
      onClick={merchant ? () => setExpanded(!expanded) : undefined}>
      {merchant && onToggleExpense && (
        <td className="expense-selection" role="cell" aria-label="Selection">
          <label className="expense-checkbox" onClick={(event) => event.stopPropagation()}>
            <input type="checkbox" aria-label={`Select expense for ${description} on ${formatTransactionDate(row.date)}`}
              checked={selected} onChange={() => onToggleExpense(row.expenseKey)} />
          </label>
        </td>
      )}
      <TableCell className="date">
        <time dateTime={row.date}>{formatTransactionDate(row.date)}</time>
        {row.time && <span className="transaction-detail">{row.time}</span>}
      </TableCell>
      <TableCell className={merchant ? "description merchant-cell" : "description"}>
        {merchant ? <div className="merchant-summary">{descriptionContent}</div> : descriptionContent}
        {expanded && (
          <MerchantDetails id={detailsId} merchant={merchant} source={row} taxonomy={taxonomy} />
        )}
      </TableCell>
      <TableCell className={`numeric amount ${row.direction}`}>
        {row.direction === "debit" ? "−" : "+"}{formatMoney(row.amount, row.currency)}
      </TableCell>
      {merchant ? (
        <TableCell className="merchant-row-actions">
          <MerchantRowActions merchant={merchant} taxonomy={taxonomy} onSave={onMerchantSave} expense={row} />
        </TableCell>
      ) : (
        <>
          <TableCell label="Balance" className="transaction-context numeric">
            {row.balance == null ? "—" : formatMoney(row.balance, row.currency)}
          </TableCell>
          <TableCell label="Parser" className="transaction-parser"><span className="parser-tag">{row.parserName}</span></TableCell>
        </>
      )}
    </tr>
  );
}

export function TransactionTable({ rows, merchantsByKey, taxonomy, onMerchantSave, selectedExpenseKeys, onToggleExpense }) {
  const expenses = Boolean(merchantsByKey);
  const dateBands = new Map();
  for (const { date } of rows) {
    if (!dateBands.has(date)) dateBands.set(date, dateBands.size % 2);
  }

  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label={expenses ? "Expenses table" : "Transaction table"}>
      <table className={`responsive-table transaction-table${expenses ? " expandable-table expense-table" : ""}`} role="table">
        <thead role="rowgroup">
          <tr role="row">
            {expenses && onToggleExpense && <th role="columnheader" scope="col" aria-label="Selection" />}
            <th role="columnheader" scope="col">Date</th>
            <th role="columnheader" scope="col">{expenses ? "Merchant / description" : "Description"}</th>
            <th role="columnheader" scope="col" className="numeric amount-heading">Amount</th>
            {expenses ? <th role="columnheader" scope="col" className="actions-heading">Actions</th> : (
              <>
                <th role="columnheader" scope="col" className="numeric">Balance</th>
                <th role="columnheader" scope="col">Parser</th>
              </>
            )}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((row, index) => (
            <TransactionRow
              key={row.expenseKey ?? row.key}
              row={row}
              band={dateBands.get(row.date)}
              startsDate={index > 0 && row.date !== rows[index - 1].date}
              merchant={merchantsByKey?.get(getMerchantKey(row.description))}
              taxonomy={taxonomy}
              onMerchantSave={onMerchantSave}
              selected={selectedExpenseKeys?.has(row.expenseKey)}
              onToggleExpense={onToggleExpense}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
