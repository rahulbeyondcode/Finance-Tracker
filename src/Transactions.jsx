import { useState } from "react";
import { Braces, ChevronDown, Download, List, ListFilter, ReceiptText } from "lucide-react";
import { formatMoney, formatTransactionDate } from "./transactionData.js";

export function ParserFilter({ parsers, value, onChange }) {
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

export function TransactionTable({ rows, expenses = false }) {
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label={expenses ? "Expenses table" : "Transaction table"}>
      <table>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Description</th>
            <th scope="col" className="numeric">Amount</th>
            {expenses ? <th scope="col">Statement</th> : <th scope="col" className="numeric">Balance</th>}
            <th scope="col">Parser</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td className="date">{formatTransactionDate(row.date)}</td>
              <td className="description">{row.description}</td>
              <td className={`numeric amount ${row.direction}`}>
                {row.direction === "debit" ? "−" : "+"}{formatMoney(row.amount, row.currency)}
              </td>
              {expenses ? <td className="source-file">{row.sourceFile}</td> : (
                  <td className="numeric">{row.balance == null ? "—" : formatMoney(row.balance, row.currency)}</td>
              )}
              <td><span className="parser-tag">{row.parserName}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
