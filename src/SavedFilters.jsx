import { useId, useRef, useState } from "react";
import { Bookmark, BookmarkPlus, CircleAlert, X } from "lucide-react";
import ConfirmDelete from "./ConfirmDelete.jsx";
import { isEmptyFilter, isFilterActive, readFilter } from "./savedFilters.js";
import { deleteSavedFilter, filterNameKey, saveFilter } from "./workspace.js";

function SaveFilterForm({ filters, params, search, datesChosen, describe, onSave, onClose }) {
  const id = useId();
  const [name, setName] = useState("");
  const [includeDates, setIncludeDates] = useState(datesChosen);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const filter = readFilter(params, search, includeDates);
  const existing = filters.find((saved) => filterNameKey(saved.name) === filterNameKey(name));
  const empty = isEmptyFilter(filter);

  async function submit(event) {
    event.preventDefault();
    if (pending || empty) return;
    setPending(true);
    setError("");
    try {
      onSave((await saveFilter(name, filter, existing?.id)).workspace);
      onClose();
    } catch (error) {
      setError(error.message);
      setPending(false);
    }
  }

  return (
    <form className="saved-filter-form" aria-label="Save current filter" onSubmit={submit}
      onKeyDown={(event) => event.key === "Escape" && !pending && onClose()}>
      <div className="field">
        <label htmlFor={`${id}-name`}>Filter name</label>
        <input id={`${id}-name`} autoFocus required maxLength={60} value={name} placeholder="e.g. Groceries" autoComplete="off"
          onChange={(event) => setName(event.target.value)} />
      </div>
      <label className="saved-filter-dates">
        <input type="checkbox" checked={includeDates} onChange={(event) => setIncludeDates(event.target.checked)} />
        Also save the dates
      </label>
      <p className="field-hint">
        {empty ? "Choose at least one filter, or save the dates." : `Saves: ${describe(filter)}.`}
        {!includeDates && !empty && " It uses whichever dates you are viewing."}
        {existing && ` This replaces your saved filter “${existing.name}”.`}
      </p>
      {error && <p className="notice error" role="alert"><CircleAlert size={17} /> {error}</p>}
      <div className="saved-filter-actions">
        <button type="submit" className="button primary" disabled={pending || empty}>{existing ? "Replace filter" : "Save filter"}</button>
        <button type="button" className="button secondary" disabled={pending} onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}

export default function SavedFilters({ filters, params, search, datesChosen, describe, onApply, onClear, onSave }) {
  const heading = useRef(null);
  const [saving, setSaving] = useState(false);
  const [deletion, setDeletion] = useState(null);
  const canSave = !isEmptyFilter(readFilter(params, search, true));

  function closeForm() {
    setSaving(false);
    heading.current?.focus();
  }

  return (
    <section className="saved-filters" aria-labelledby="saved-filters-title">
      <div className="saved-filters-heading">
        <h3 id="saved-filters-title" ref={heading} tabIndex={-1}><Bookmark size={16} aria-hidden="true" /> Saved filters</h3>
        {!saving && (
          <button type="button" className="button secondary" disabled={!canSave} onClick={() => setSaving(true)}>
            <BookmarkPlus size={16} aria-hidden="true" /> Save current filter
          </button>
        )}
      </div>
      {filters.length > 0 ? (
        <ul className="saved-filter-list">
          {filters.map((filter) => {
            const active = isFilterActive(filter, params, search);
            return (
              <li key={filter.id} className="saved-filter" data-active={active || undefined}>
                <button type="button" className="saved-filter-apply" aria-pressed={active} title={describe(filter)}
                  onClick={() => active ? onClear(filter) : onApply(filter)}>{filter.name}</button>
                <button type="button" className="saved-filter-delete" aria-label={`Delete filter ${filter.name}`}
                  onClick={() => setDeletion(filter)}><X size={15} aria-hidden="true" /></button>
              </li>
            );
          })}
        </ul>
      ) : !saving && <p className="field-hint">Choose your filters below, then save them here to use again in one click.</p>}
      {saving && <SaveFilterForm filters={filters} params={params} search={search} datesChosen={datesChosen}
        describe={describe} onSave={onSave} onClose={closeForm} />}
      {deletion && <ConfirmDelete title={`Delete filter “${deletion.name}”?`} action="Delete filter"
        description="This removes only the saved filter. Your transactions are not changed."
        onConfirm={async () => onSave((await deleteSavedFilter(deletion.id)).workspace)}
        onClose={() => {
          setDeletion(null);
          heading.current?.focus();
        }} />}
    </section>
  );
}
