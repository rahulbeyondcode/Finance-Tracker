import { useId, useState } from "react";
import { FileJson, HardDrive, ReceiptText, Trash2 } from "lucide-react";
import ConfirmDelete from "./ConfirmDelete.jsx";
import { Collapse, DisclosureArrow, preventRepeatClickSelection } from "./Disclosure.jsx";
import { TableCell } from "./Transactions.jsx";
import { countLabel, formatMinorUnitMoney, formatTransactionDate, formatTransactionTime } from "./transactionData.js";
import { deleteHelpers, deleteStatement } from "./workspace.js";

function OriginalJson({ data, merchantAlias }) {
  return (
    <pre className="local-data-json" tabIndex={0} aria-label={`Original JSON for ${merchantAlias}`}>
      <code>{JSON.stringify(data, null, 2)}</code>
    </pre>
  );
}

function SavedHelperRow({ helper, selected, used, onToggle }) {
  const { id, date, time, merchantAlias, spentFrom, amount, currency, direction, source, originalParsedData } = helper;
  const [expanded, setExpanded] = useState(false);
  const jsonId = useId();
  const displayedDate = formatTransactionDate(date);
  const displayedTime = formatTransactionTime(time);
  const value = formatMinorUnitMoney(amount, currency);

  return (
    <tr role="row" className="local-data-helper-row"
      onMouseDown={preventRepeatClickSelection} onClick={() => setExpanded((previous) => !previous)}>
      <TableCell className="local-data-selection">
        <input type="checkbox" aria-label={`Select helper for ${merchantAlias} on ${displayedDate} at ${displayedTime} from ${source.file}`}
          checked={selected} onClick={(event) => event.stopPropagation()} onChange={(event) => onToggle(id, event.target.checked)} />
      </TableCell>
      <TableCell label="Date and time">{displayedDate} <span className="transaction-detail">{displayedTime}</span></TableCell>
      <TableCell label="Merchant">{merchantAlias}</TableCell>
      <TableCell label="Account">{spentFrom}</TableCell>
      <TableCell label="Amount" className="numeric">{direction === "debit" ? "−" : "+"}{value}</TableCell>
      <TableCell label="Source file">
        {source.file}{used && <span className="transaction-detail">Used in a saved transaction</span>}
      </TableCell>
      <TableCell className="local-data-json-action">
        <button type="button" className="local-data-json-toggle" aria-expanded={expanded}
          aria-controls={expanded ? jsonId : undefined}>
          <DisclosureArrow /> {expanded ? "Hide JSON" : "View JSON"}
        </button>
      </TableCell>
      <Collapse as="td" open={expanded} id={jsonId} colSpan={7} role="cell" className="local-data-json-cell"
        onClick={(event) => event.stopPropagation()}>
        <OriginalJson data={originalParsedData} merchantAlias={merchantAlias} />
      </Collapse>
    </tr>
  );
}

function SavedHelpers({ helpers, transactionHistory, onSave }) {
  const [selection, setSelection] = useState(new Set());
  const [deletion, setDeletion] = useState(null);
  const [message, setMessage] = useState("");
  const selected = helpers.filter(({ id }) => selection.has(id)).map(({ id }) => id);
  const allSelected = helpers.length > 0 && selected.length === helpers.length;
  const used = new Set(transactionHistory.flatMap(({ helperIds }) => helperIds ?? []));

  function toggle(id, checked) {
    setSelection((previous) => {
      const next = new Set(previous);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  return (
    <section className="card" aria-labelledby="stored-helpers-title">
      <div className="card-heading">
        <span className="heading-icon pink"><FileJson size={21} /></span>
        <div>
          <h2 id="stored-helpers-title">Saved helper records</h2>
          <p>{countLabel(helpers.length, "helper record")} in this browser</p>
        </div>
      </div>
      {helpers.length ? (
        <>
          <div className="local-data-actions">
            <label className="local-data-select">
              <input type="checkbox" checked={allSelected} ref={(input) => {
                if (input) input.indeterminate = selected.length > 0 && !allSelected;
              }} onChange={(event) => setSelection(event.target.checked ? new Set(helpers.map(({ id }) => id)) : new Set())} />
              Select all helpers
            </label>
            <button type="button" className="button danger-outline" disabled={!selected.length} onClick={() => setDeletion(selected)}>
              <Trash2 size={16} /> Delete selected helpers{selected.length > 0 && ` (${selected.length})`}
            </button>
          </div>
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Saved helpers table">
            <table className="responsive-table expandable-table local-data-table" role="table">
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader" aria-label="Selection" />
                  <th scope="col" role="columnheader">Date and time</th>
                  <th scope="col" role="columnheader">Merchant</th>
                  <th scope="col" role="columnheader">Account</th>
                  <th scope="col" role="columnheader">Amount</th>
                  <th scope="col" role="columnheader">Source file</th>
                  <th scope="col" role="columnheader">Original data</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {helpers.map((helper) => (
                  <SavedHelperRow key={helper.id} helper={helper} selected={selection.has(helper.id)}
                    used={used.has(helper.id)} onToggle={toggle} />
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : <p className="card-body field-hint">No helper records are saved. You can add a JSON export from Statement imports.</p>}
      {message && <p className="local-data-status field-hint" role="status">{message}</p>}
      {deletion && <ConfirmDelete title={`Delete ${countLabel(deletion.length, "helper record")}?`} action="Delete helpers"
        description="These records will be removed from this browser and won't be used for matching. Pending matches will be updated. Saved transactions and their timestamps will be kept."
        onConfirm={async () => {
          const { workspace, deleted } = await deleteHelpers(deletion);
          onSave(workspace);
          setSelection(new Set());
          setMessage(`Deleted ${countLabel(deleted, "helper record")}.`);
        }} onClose={() => setDeletion(null)} />}
    </section>
  );
}

export default function LocalData({ workspace, onSave }) {
  const [statement, setStatement] = useState(null);
  const [message, setMessage] = useState("");
  const parsers = new Map(workspace.parsers.map(({ id, name }) => [id, name]));

  return (
    <div className="import-flow">
      <SavedHelpers helpers={workspace.helpers} transactionHistory={workspace.transactionHistory} onSave={onSave} />
      <section className="card" aria-labelledby="stored-statements-title">
        <div className="card-heading">
          <span className="heading-icon lavender"><ReceiptText size={21} /></span>
          <div><h2 id="stored-statements-title">Saved statement files</h2><p>{countLabel(workspace.imports.length, "statement")}</p></div>
        </div>
        {workspace.imports.length ? (
          <ul className="local-data-list">
            {workspace.imports.map((item) => (
              <li key={item.id}>
                <div className="file-details">
                  <strong>{item.sourceFile}</strong>
                  <span>{parsers.get(item.parserId) ?? item.sourceParserName} · {countLabel(item.transactions.length - (item.excludedRowIndexes?.length ?? 0), "row")}</span>
                  <span>Saved {formatTransactionDate(item.importedAt.slice(0, 10))}</span>
                </div>
                <a className="button secondary" href={`#transactions?statement=${encodeURIComponent(item.id)}`}>View rows</a>
                <button className="button danger-outline" type="button" onClick={() => setStatement(item)}>
                  <Trash2 size={16} /> Delete statement
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="card-body field-hint">No statements are saved.</p>}
        {message && <p className="local-data-status field-hint" role="status">{message}</p>}
        {statement && <ConfirmDelete title={`Delete statement “${statement.sourceFile}”?`} action="Delete statement"
          description="This removes the saved rows from this file. Transactions found only in this statement are removed. Transactions backed by another saved statement are kept, along with parsers and helpers."
          onConfirm={async () => {
            onSave((await deleteStatement(statement.id)).workspace);
            setMessage(`Deleted statement “${statement.sourceFile}”.`);
          }} onClose={() => setStatement(null)} />}
      </section>
      <section className="card" aria-labelledby="other-stored-data-title">
        <div className="card-heading">
          <span className="heading-icon lavender"><HardDrive size={21} /></span>
          <div>
            <h2 id="other-stored-data-title">Other local data</h2>
            <p>Open the relevant page to view or remove records. Data is specific to this browser profile and site address.</p>
          </div>
        </div>
        <div className="local-data-actions">
          <a className="button secondary" href="#parsers">Parser Library</a>
          <a className="button secondary" href="#expenses">Expenses</a>
          <a className="button secondary" href="#merchants">Merchants</a>
          <a className="button secondary" href="#labels">Categories &amp; Tags</a>
          <a className="button secondary" href="#import">Pending statement review</a>
        </div>
      </section>
    </div>
  );
}
