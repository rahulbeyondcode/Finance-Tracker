import { useState } from "react";
import { CircleAlert } from "lucide-react";
import { countLabel, getMerchantKey } from "./transactionData.js";
import { merchantDraft, merchantName, uniqueAliases } from "./merchantData.js";
import MerchantProfileFields from "./MerchantProfileFields.jsx";
import { mergeMerchants } from "./workspace.js";

export default function MergeMerchants({ merchants, transactions, taxonomy, onSave }) {
  const [step, setStep] = useState(1);
  const [primaryId, setPrimaryId] = useState("");
  const [sourceIds, setSourceIds] = useState([]);
  const [selection, setSelection] = useState(null);
  const [draft, setDraft] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const primary = merchants.find(({ id }) => id === primaryId);
  const sources = merchants.filter(({ id }) => sourceIds.includes(id) && id !== primaryId);
  const counts = new Map();
  for (const { merchantId } of transactions) counts.set(merchantId, (counts.get(merchantId) ?? 0) + 1);

  function next() {
    if (step === 1 && primary) setStep(2);
    if (step === 2 && primary && sources.length) {
      setSelection({ primary, sources });
      setDraft({ ...merchantDraft(primary), aliases: [] });
      setError("");
      setStep(3);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const { workspace } = await mergeMerchants(selection.primary, selection.sources, draft);
      onSave(workspace);
      window.location.hash = "#merchants";
    } catch (error) {
      setError(error.message);
    } finally {
      setPending(false);
    }
  }

  if (step < 3) {
    const options = step === 1 ? merchants : merchants.filter(({ id }) => id !== primaryId);
    return (
      <section className="card" aria-labelledby="merge-step">
        <div className="card-heading">
          <div>
            <p className="field-hint">Step {step} of 3</p>
            <h2 id="merge-step">{step === 1 ? "Select the primary merchant" : "Select merchants to merge into the primary"}</h2>
          </div>
        </div>
        <div className="card-body merge-options">
          {options.map((merchant) => (
            <label key={merchant.id} className="statement-match-option">
              {step === 1 ? (
                <input type="radio" name="primary-merchant" checked={merchant.id === primaryId}
                  onChange={() => {
                    setPrimaryId(merchant.id);
                    setSourceIds((ids) => ids.filter((id) => id !== merchant.id));
                  }} />
              ) : (
                <input type="checkbox" checked={sourceIds.includes(merchant.id)}
                  onChange={(event) => setSourceIds(event.target.checked
                    ? [...sourceIds, merchant.id] : sourceIds.filter((id) => id !== merchant.id))} />
              )}
              <span>{merchantName(merchant)} · {countLabel(counts.get(merchant.id) ?? 0, "transaction")}</span>
            </label>
          ))}
          {!options.length && <p className="field-hint">You need at least two merchants to merge.</p>}
        </div>
        <div className="preview-actions">
          {step === 1 ? <a className="button secondary" href="#merchants">Cancel</a> :
            <button type="button" className="button secondary" onClick={() => setStep(1)}>Back</button>}
          <button type="button" className="button primary" disabled={!primary || (step === 2 && !sources.length)}
            onClick={next}>Next</button>
        </div>
      </section>
    );
  }

  const aliases = uniqueAliases([
    ...selection.primary.aliases, ...selection.sources.flatMap(({ name, aliases }) => [name, ...aliases]), ...draft.aliases,
  ]).filter((alias) => getMerchantKey(alias) !== getMerchantKey(selection.primary.name));
  const category = [...taxonomy.categories, ...draft.newLabels.categories].find(({ id }) => id === draft.categoryId);
  const tags = [...taxonomy.tags, ...draft.newLabels.tags].filter(({ id }) => draft.tagIds.includes(id));
  const relinked = selection.sources.reduce((sum, source) => sum + (counts.get(source.id) ?? 0), 0);

  return (
    <form className="card merge-form" onSubmit={submit}>
      <div className="card-heading">
        <div>
          <p className="field-hint">Step 3 of 3</p>
          <h2>Configure and review</h2>
        </div>
      </div>
      <div className="merge-panels card-body">
        <section aria-labelledby="merge-configuration">
          <h3 id="merge-configuration">Final merchant configuration</h3>
          <p className="field-hint">The primary merchant’s settings are selected. Entries from both sides are kept as aliases; you can add more here.</p>
          <MerchantProfileFields draft={draft} onChange={setDraft} taxonomy={taxonomy} disabled={pending} />
        </section>
        <section aria-labelledby="merge-result">
          <h3 id="merge-result">Merge review</h3>
          <dl className="merge-values">
            <div><dt>Surviving merchant</dt><dd>{draft.nickname.trim() || selection.primary.name}</dd></div>
            <div><dt>Original name</dt><dd>{selection.primary.name}</dd></div>
            <div><dt>Merchants being merged</dt><dd>{selection.sources.map((merchant) =>
              `${merchantName(merchant)} (${countLabel(counts.get(merchant.id) ?? 0, "transaction")})`).join(" · ")}</dd></div>
            <div><dt>Linked transactions to move</dt><dd>{relinked}</dd></div>
            <div><dt>Combined aliases</dt>{aliases.length ? aliases.map((alias) => <dd key={alias}>{alias}</dd>) : <dd>—</dd>}</div>
            <div><dt>Default title</dt><dd>{draft.defaultTitle || "—"}</dd></div>
            <div><dt>Default description</dt><dd>{draft.defaultDescription || "—"}</dd></div>
            <div><dt>Category</dt><dd>{category?.title ?? "—"}</dd></div>
            <div><dt>Tags</dt><dd>{tags.map(({ name }) => name).join(" · ") || "—"}</dd></div>
            {draft.fields.map(({ name, value }, index) => <div key={index}><dt>{name || "Custom field"}</dt><dd>{value || "—"}</dd></div>)}
          </dl>
        </section>
      </div>
      {error && <p className="notice error preview-notice" role="alert"><CircleAlert size={18} /> {error}</p>}
      <div className="preview-actions">
        <button type="button" className="button secondary" disabled={pending} onClick={() => setStep(2)}>Back</button>
        <button type="submit" className="button primary" disabled={pending}>Merge merchants</button>
      </div>
    </form>
  );
}
