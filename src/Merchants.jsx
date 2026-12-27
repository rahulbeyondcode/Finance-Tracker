import { useId, useState } from "react";
import { Store } from "lucide-react";
import { Collapse, preventRepeatClickSelection } from "./Disclosure.jsx";
import Mascot from "./Mascot.jsx";
import { MerchantDetails, MerchantDetailsToggle, MerchantRowActions } from "./MerchantDetails.jsx";
import { TableCell } from "./Transactions.jsx";
import { countLabel, getMerchantGroups, getSpendingTotals } from "./transactionData.js";

function MerchantRow({ merchant, taxonomy, onSave }) {
  const { name, rows } = merchant;
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();

  return (
    <tr role="row" className="merchant-summary-row"
      onMouseDown={preventRepeatClickSelection} onClick={() => setExpanded(!expanded)}>
      <TableCell className="description merchant-cell">
        <div className="merchant-summary">
          <MerchantDetailsToggle name={name} expanded={expanded} detailsId={detailsId} hasExtraDetails={merchant.hasExtraDetails} />
        </div>
        <Collapse open={expanded} className="merchant-expand">
          <MerchantDetails id={detailsId} merchant={merchant} taxonomy={taxonomy} showExpensesLink />
        </Collapse>
      </TableCell>
      <TableCell label="Expenses" className="numeric merchant-count">{rows.length}</TableCell>
      <TableCell label="Total spent" className="numeric merchant-total">{getSpendingTotals(rows).join(" · ")}</TableCell>
      <TableCell className="merchant-row-actions"><MerchantRowActions merchant={merchant} taxonomy={taxonomy} onSave={onSave} /></TableCell>
    </tr>
  );
}

export default function Merchants({ rows, merchants, taxonomy, onSave }) {
  const groups = getMerchantGroups(rows, merchants).filter(({ details }) => details);

  return (
    <section className="card" aria-labelledby="merchants-title">
      <div className="card-heading merchant-heading">
        <span className="heading-icon lavender"><Store size={21} /></span>
        <div>
          <h2 id="merchants-title">Merchant directory</h2>
          <p>Set nicknames, aliases and default transaction details.</p>
        </div>
        <span className="count-badge" aria-label={countLabel(groups.length, "merchant")}>{groups.length}</span>
        {groups.length > 1 && <a className="button secondary" href="#merge-merchants">Merge Merchants</a>}
      </div>
      {groups.length > 0 ? (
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
              {groups.map((merchant) => <MerchantRow key={merchant.key} merchant={merchant} taxonomy={taxonomy} onSave={onSave} />)}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-state transaction-empty">
          <Mascot pose="asleep" />
          <strong>No merchants yet</strong>
          <p>Merchants appear once you save a statement import.</p>
        </div>
      )}
    </section>
  );
}
