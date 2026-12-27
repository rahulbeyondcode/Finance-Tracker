import { useId, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { Disclosure } from "./Disclosure.jsx";
import { MerchantLabels } from "./Labels.jsx";
import { uniqueAliases } from "./merchantData.js";

export default function MerchantProfileFields({ draft, onChange, taxonomy, disabled, optionalAliases = false }) {
  const [alias, setAlias] = useState("");
  const [showAliases, setShowAliases] = useState(false);
  const aliasId = useId();
  const nextField = useRef(null);

  function set(field, value) {
    onChange({ ...draft, [field]: value });
  }

  function addAlias() {
    if (!alias.trim()) return;
    set("aliases", uniqueAliases([...draft.aliases, alias]));
    setAlias("");
  }

  const aliasFields = (
    <div className="field">
      <label className="field-label" htmlFor={aliasId}>Merchant aliases</label>
      <div className="tag-pills">
        {draft.aliases.map((value) => (
          <span className="tag-pill alias-chip" key={value}>
            {value}
            <button type="button" aria-label={`Remove alias ${value}`} disabled={disabled}
              onClick={() => set("aliases", draft.aliases.filter((item) => item !== value))}><X size={14} /></button>
          </span>
        ))}
      </div>
      <input id={aliasId} value={alias} placeholder="Type an alias, then press Enter" disabled={disabled}
        onChange={(event) => setAlias(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            addAlias();
          }
        }} />
    </div>
  );

  return (
    <>
      <label className="field">
        <span className="field-label">Nickname</span>
        <input value={draft.nickname} onChange={(event) => set("nickname", event.target.value)} disabled={disabled} />
      </label>
      <label className="field">
        <span className="field-label">Default transaction title</span>
        <input value={draft.defaultTitle} onChange={(event) => set("defaultTitle", event.target.value)} disabled={disabled} />
      </label>
      <label className="field">
        <span className="field-label">Default transaction description</span>
        <textarea value={draft.defaultDescription} rows={2} onChange={(event) => set("defaultDescription", event.target.value)} disabled={disabled} />
      </label>
      {optionalAliases
        ? <Disclosure label="Aliases (optional)" open={showAliases} onToggle={setShowAliases}>{aliasFields}</Disclosure>
        : aliasFields}
      <MerchantLabels taxonomy={taxonomy} selection={draft} onChange={onChange} disabled={disabled} />
      {draft.fields.map(({ name, value }, index) => (
        <div key={index} className="merchant-field">
          {["name", "value"].map((field) => (
            <label key={field} className="field">
              <span className="field-label">{field === "name" ? "Field name" : "Value"}</span>
              <input aria-label={`Field ${field} ${index + 1}`} value={field === "name" ? name : value}
                required={field === "name"} disabled={disabled}
                ref={(input) => {
                  if (input && field === "name" && nextField.current === index) {
                    nextField.current = null;
                    input.focus();
                  }
                }}
                onChange={(event) => set("fields", draft.fields.map((row, position) =>
                  position === index ? { ...row, [field]: event.target.value } : row))} />
            </label>
          ))}
          <button type="button" className="icon-button" aria-label={`Remove field ${index + 1}`} disabled={disabled}
            onClick={() => set("fields", draft.fields.filter((_, position) => position !== index))}><X size={17} /></button>
        </div>
      ))}
      <button type="button" className="button secondary" disabled={disabled} onClick={() => {
        nextField.current = draft.fields.length;
        set("fields", [...draft.fields, { name: "", value: "" }]);
      }}><Plus size={16} /> Add field</button>
    </>
  );
}
