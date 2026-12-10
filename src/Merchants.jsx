import { useId, useState } from "react";
import { Store } from "lucide-react";
import { MerchantDetails, MerchantDetailsToggle, MerchantRowActions } from "./MerchantDetails.jsx";
import { TableCell } from "./Transactions.jsx";
import { countLabel, getMerchantGroups, getSpendingTotals } from "./transactionData.js";

function MerchantRow({ merchant, taxonomy, onSave }) {
  const { name, rows } = merchant;
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();

  return (
    <tr role="row" className="merchant-summary-row" data-expanded={expanded || undefined}
      onClick={() => setExpanded(!expanded)}>
      <TableCell className="description merchant-cell">
        <div className="merchant-summary">
          <MerchantDetailsToggle name={name} expanded={expanded} detailsId={detailsId} hasExtraDetails={merchant.hasExtraDetails} />
        </div>
        {expanded && <MerchantDetails id={detailsId} merchant={merchant} taxonomy={taxonomy} showExpensesLink />}
      </TableCell>
      <TableCell label="Expenses" className="numeric merchant-count">{rows.length}</TableCell>
      <TableCell label="Total spent" className="numeric merchant-total">{getSpendingTotals(rows).join(" · ")}</TableCell>
      <TableCell className="merchant-row-actions"><MerchantRowActions merchant={merchant} taxonomy={taxonomy} onSave={onSave} /></TableCell>
    </tr>
  );
}

export default function Merchants({ rows, merchantDetails, hiddenMerchantKeys, taxonomy, onSave }) {
  const hidden = new Set(hiddenMerchantKeys);
  const merchants = getMerchantGroups(rows, merchantDetails).filter(({ key }) => !hidden.has(key));

  return (
    <section className="card" aria-labelledby="merchants-title">
      <div className="card-heading">
        <span className="heading-icon violet"><Store size={21} /></span>
        <div>
          <h2 id="merchants-title">Merchant directory</h2>
          <p>Matching descriptions are grouped regardless of case or extra spaces.</p>
        </div>
        <span className="count-badge" aria-label={countLabel(merchants.length, "merchant")}>{merchants.length}</span>
      </div>
      {merchants.length > 0 ? (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Merchants table">
          <table className="responsive-table expandable-table merchant-table" role="table">
            <thead role="rowgroup">
              <tr role="row">
                <th role="columnheader" scope="col">Merchant / description</th>
                <th role="columnheader" scope="col" className="numeric">Expenses</th>
                <th role="columnheader" scope="col" className="numeric amount-heading">Total spent</th>
                <th role="columnheader" scope="col" className="actions-heading">Actions</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {merchants.map((merchant) => <MerchantRow key={merchant.key} merchant={merchant} taxonomy={taxonomy} onSave={onSave} />)}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-state transaction-empty">
          <span className="empty-icon"><Store size={22} /></span>
          <strong>No merchants yet</strong>
          <p>Merchant groups appear once you import a statement with debit transactions.</p>
        </div>
      )}
    </section>
  );
}
