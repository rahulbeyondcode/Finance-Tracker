import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, CircleAlert, LoaderCircle, LockKeyhole, Pencil, Plus, Tag, Trash2, X } from "lucide-react";
import ConfirmDelete from "./ConfirmDelete.jsx";
import { getMerchantKey } from "./transactionData.js";
import { buildLabel, DEFAULT_TAG_COLOR, deleteLabel, labelKinds, saveLabel } from "./workspace.js";

function LabelInputs({ kind, value, onChange, disabled }) {
  const { field } = labelKinds[kind];
  return (
    <div className="label-inputs">
      <label className="field">
        <span className="field-label">{kind === "tags" ? "Tag name" : "Category title"}</span>
        <input value={value[field] ?? ""} required disabled={disabled}
          onChange={(event) => onChange({ ...value, [field]: event.target.value })} />
      </label>
      {kind === "tags" && (
        <label className="field">
          <span className="field-label">Tag colour</span>
          <input type="color" value={value.color ?? DEFAULT_TAG_COLOR} disabled={disabled}
            onChange={(event) => onChange({ ...value, color: event.target.value })} />
        </label>
      )}
    </div>
  );
}

export function TagPill({ tag, onRemove, disabled }) {
  return (
    <span className="tag-pill" style={{ "--tag-color": tag.color }}>
      <span>{tag.name}</span>
      {onRemove && (
        <button type="button" aria-label={`Remove tag ${tag.name}`} disabled={disabled} onClick={onRemove}>
          <X size={13} />
        </button>
      )}
    </span>
  );
}

const unassignCategoryOption = { id: "", title: "Unassign category" };

export function LabelPicker({
  kind, labels, selectedIds, onSelect, onRemove, onAdd, disabled, openOnFocus, allowUnassign,
  label, describedBy, preferMatches,
}) {
  const id = useId();
  const input = useRef(null);
  const control = useRef(null);
  const list = useRef(null);
  const popup = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [error, setError] = useState("");
  const merchantPicker = kind === "merchants";
  const { singular, field } = merchantPicker ? { singular: "merchant", field: "title" } : labelKinds[kind];
  const multiple = kind === "tags";
  const choices = allowUnassign ? [unassignCategoryOption, ...labels] : labels;
  const selectedOption = multiple ? null : choices.find(({ id }) => id === selectedIds[0]);
  const selectedTags = multiple ? labels.filter(({ id }) => selectedIds.includes(id)) : [];
  const text = query?.trim() ?? "";
  const term = getMerchantKey(text);
  const matches = choices.filter((option) => getMerchantKey(option.searchText ?? option[field]).includes(term));
  const options = multiple ? matches.filter(({ id }) => !selectedIds.includes(id)) : matches;
  const canAdd = Boolean(onAdd && term) && !matches.some((option) => option !== unassignCategoryOption);
  const listOpen = open && options.length > 0;

  useLayoutEffect(() => {
    if (!open) return;
    const anchor = control.current;
    const overlay = popup.current;
    const viewport = window.visualViewport;
    const editorBody = anchor.closest(".transaction-editor .merchant-modal-body");
    const matchActions = anchor.closest(".merchant-match-dialog")?.querySelector(".confirm-actions");
    const opensDownward = Boolean(anchor.closest(".bulk-label-dialog"));
    const gap = 6;
    const edgeInset = 8;
    const maxHeight = 180;

    // Use the top layer so neither the modal nor its scrolling body clips the choices.
    overlay.showPopover();

    function position() {
      const bounds = anchor.getBoundingClientRect();
      const viewportTop = viewport?.offsetTop ?? 0;
      const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight);
      const editorBounds = editorBody?.getBoundingClientRect();
      // Keep suggestions within the editor body so Save and Cancel stay reachable.
      const top = Math.max(viewportTop, editorBounds?.top ?? viewportTop);
      const bottom = Math.min(viewportBottom, editorBounds?.bottom ?? viewportBottom,
        matchActions?.getBoundingClientRect().top ?? viewportBottom);
      const anchorTop = Math.min(bounds.top, bottom);
      const anchorBottom = Math.max(bounds.bottom, top);
      const above = Math.max(0, anchorTop - top - gap - edgeInset);
      const below = Math.max(0, bottom - anchorBottom - gap - edgeInset);

      overlay.style.left = `${bounds.left}px`;
      overlay.style.width = `${bounds.width}px`;
      const wanted = Math.min(maxHeight, overlay.scrollHeight + 2);
      const placeAbove = !opensDownward && wanted > below && (above >= wanted || above > below);
      overlay.style.maxHeight = `${Math.min(maxHeight, placeAbove ? above : below)}px`;
      overlay.style.top = `${placeAbove ? anchorTop - gap - overlay.offsetHeight : anchorBottom + gap}px`;
    }

    position();
    const observer = new ResizeObserver(position);
    observer.observe(anchor);
    observer.observe(overlay);
    if (editorBody) observer.observe(editorBody);
    if (matchActions) observer.observe(matchActions);
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    viewport?.addEventListener("scroll", position);
    viewport?.addEventListener("resize", position);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
      viewport?.removeEventListener("scroll", position);
      viewport?.removeEventListener("resize", position);
      if (overlay.matches(":popover-open")) overlay.hidePopover();
    };
  }, [open]);

  useEffect(() => {
    list.current?.children[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  function close() {
    setOpen(false);
    setQuery(null);
    setActiveIndex(-1);
    setError("");
  }

  function select(id) {
    onSelect(id);
    input.current?.focus();
    close();
  }

  function add() {
    try {
      onAdd(text);
      input.current?.focus();
      close();
    } catch (error) {
      setError(error.message);
    }
  }

  function handleKeyDown(event) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      const direction = event.key === "ArrowDown" ? 1 : -1;
      const last = options.length - 1;
      setActiveIndex(last < 0 || (activeIndex < 0 && direction < 0)
        ? last
        : Math.max(0, Math.min(last, activeIndex + direction)));
    } else if (event.key === "Enter" && open && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (options[activeIndex]) select(options[activeIndex].id);
      else if (options.length && (preferMatches || !canAdd)) select(options[0].id);
      else if (canAdd) add();
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }

  return (
    <div className="field label-picker" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) close();
    }}>
      <label htmlFor={id}>{label ?? (multiple ? "Tags" : "Category")}</label>
      <div ref={control} className="label-control">
        <div className="label-control-content">
          {selectedTags.map((tag) => (
            <TagPill key={tag.id} tag={tag} disabled={disabled} onRemove={() => {
              onRemove(tag.id);
              input.current?.focus();
            }} />
          ))}
          <input id={id} ref={input} role="combobox" autoComplete="off" aria-autocomplete="list"
            aria-describedby={describedBy}
            aria-expanded={listOpen} aria-controls={listOpen ? `${id}-options` : undefined}
            aria-activedescendant={listOpen && options[activeIndex] ? `${id}-option-${activeIndex}` : undefined}
            value={query ?? (open ? "" : selectedOption?.[field] ?? "")}
            placeholder={selectedOption?.[field] ?? `Search ${kind}`}
            disabled={disabled}
            onFocus={openOnFocus ? () => setOpen(true) : undefined}
            onClick={() => setOpen(true)}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(-1);
              setError("");
              setOpen(true);
            }}
            onKeyDown={handleKeyDown} />
        </div>
        {selectedOption && !allowUnassign && (
          <button type="button" className="label-clear" aria-label={`Clear ${singular}`} disabled={disabled}
            onClick={() => select("")}><X size={16} /></button>
        )}
        <ChevronDown size={16} aria-hidden="true" />
      </div>
      {open && (
        <div ref={popup} className="label-popup" popover="manual">
          {listOpen && (
            <ul ref={list} id={`${id}-options`} role="listbox" aria-label={`Matching ${kind}`}
              className="label-options">
              {options.map((option, index) => (
                <li key={option.id} id={`${id}-option-${index}`} role="option"
                  aria-selected={option.id === selectedOption?.id} data-active={activeIndex === index || undefined}
                  data-group-start={(index > 0 && option.group !== options[index - 1].group) || undefined}
                  onMouseDown={(event) => event.preventDefault()} onClick={() => select(option.id)}>
                  {multiple ? <TagPill tag={option} /> : option[field]}
                </li>
              ))}
            </ul>
          )}
          {canAdd && (
            <button type="button" className="button secondary label-add" disabled={disabled}
              aria-label={`Add ${singular} “${text}”`} onMouseDown={(event) => event.preventDefault()} onClick={add}>
              <Plus size={16} /> Add “{text}”
            </button>
          )}
          {!listOpen && !canAdd && (
            <p className="field-hint" role="status">
              {merchantPicker ? "No matching merchants." :
                !onAdd ? term ? "No other tags match." : "No more tags to choose." : term ? "Matching tags are already selected." : `Type to search or add a ${singular}.`}
            </p>
          )}
          {error && <p className="notice error" role="alert"><CircleAlert size={18} /> {error}</p>}
        </div>
      )}
    </div>
  );
}

export function MerchantLabels({
  taxonomy, selection, onChange, disabled, kind, openOnFocus = true, allowUnassignCategory = false,
}) {
  const { categoryId, tagIds, newLabels } = selection;
  const categories = [...taxonomy.categories, ...newLabels.categories];
  const tags = [...taxonomy.tags, ...newLabels.tags];

  function addLabel(kind, text) {
    const { field } = labelKinds[kind];
    const label = buildLabel(kind, { [field]: text, color: DEFAULT_TAG_COLOR }, kind === "tags" ? tags : categories);
    const assigned = kind === "tags" ? { tagIds: [...tagIds, label.id] } : { categoryId: label.id };
    onChange({ ...selection, ...assigned, newLabels: { ...newLabels, [kind]: [...newLabels[kind], label] } });
  }

  return (
    <div className="merchant-labels">
      {kind !== "tags" && (
        <LabelPicker kind="categories" labels={categories} selectedIds={[categoryId]} disabled={disabled}
          openOnFocus={openOnFocus} allowUnassign={allowUnassignCategory}
          onSelect={(categoryId) => onChange({ ...selection, categoryId })}
          onAdd={(text) => addLabel("categories", text)} />
      )}
      {kind !== "categories" && (
        <LabelPicker kind="tags" labels={tags} selectedIds={tagIds} disabled={disabled}
          openOnFocus={openOnFocus}
          onSelect={(id) => onChange({ ...selection, tagIds: [...tagIds, id] })}
          onRemove={(id) => onChange({ ...selection, tagIds: tagIds.filter((tagId) => tagId !== id) })}
          onAdd={(text) => addLabel("tags", text)} />
      )}
    </div>
  );
}

function LabelEditor({ kind, original, onSave, onClose }) {
  const dialog = useRef(null);
  const id = useId();
  const [value, setValue] = useState(original ?? {});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const { singular } = labelKinds[kind];

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  function close() {
    dialog.current?.close();
    onClose();
  }

  async function handleSave(event) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const { workspace } = await saveLabel(kind, { color: DEFAULT_TAG_COLOR, ...value }, original);
      onSave(workspace);
      close();
    } catch (error) {
      setError(error.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <dialog ref={dialog} className="confirm-dialog" aria-labelledby={id} onCancel={(event) => {
      event.preventDefault();
      if (!pending) close();
    }}>
      <h2 id={id}>{original ? "Edit" : "Add"} {singular}</h2>
      <form className="merchant-editor" onSubmit={handleSave}>
        <LabelInputs kind={kind} value={value} onChange={setValue} disabled={pending} />
        {error && <p className="notice error" role="alert"><CircleAlert size={18} /> {error}</p>}
        <div className="confirm-actions">
          <button type="button" className="button secondary" onClick={close} disabled={pending}>Cancel</button>
          <button type="submit" className="button primary" disabled={pending}>
            {pending && <LoaderCircle className="spin" size={17} />} Save {singular}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function LabelList({ kind, labels, parserTagIds, onSave }) {
  const [editor, setEditor] = useState(null);
  const [deletion, setDeletion] = useState(null);
  const { singular, field } = labelKinds[kind];
  const heading = kind === "tags" ? "Tags" : "Categories";
  const headingId = `${kind}-directory-title`;
  return (
    <section className="card" aria-labelledby={headingId}>
      <div className="card-heading label-heading">
        <span className="heading-icon lavender"><Tag size={20} /></span>
        <h2 id={headingId}>{heading}</h2>
        <button type="button" className="button primary" onClick={() => setEditor({ original: null })}>
          <Plus size={16} /> Add {singular}
        </button>
      </div>
      {labels.length ? (
        <ul className="label-list">
          {labels.map((label) => (
            <li key={label.id}>
              {kind === "tags" ? <TagPill tag={label} /> : <span>{label.title}</span>}
              <div className="row-actions">
                {parserTagIds?.has(label.id) && (
                  <span className="field-hint parser-tag-note"><LockKeyhole size={14} aria-hidden="true" /> Used by a parser</span>
                )}
                <button type="button" className="icon-button row-action"
                  aria-label={`Edit ${singular} ${label[field]}`}
                  onClick={() => setEditor({ original: label })}><Pencil size={16} /></button>
                {!parserTagIds?.has(label.id) && (
                  <button type="button" className="icon-button row-action row-delete" aria-label={`Delete ${singular} ${label[field]}`}
                    onClick={() => setDeletion(label)}><Trash2 size={16} /></button>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : <div className="card-body"><p>No {kind} yet.</p></div>}
      {editor && <LabelEditor kind={kind} original={editor.original} onSave={onSave} onClose={() => setEditor(null)} />}
      {deletion && <ConfirmDelete title={`Delete ${singular} “${deletion[field]}”?`}
        description={`This removes the ${singular} from the list and from every merchant and expense that uses it.`} action={`Delete ${singular}`}
        onConfirm={async () => onSave((await deleteLabel(kind, deletion.id)).workspace)} onClose={() => setDeletion(null)} />}
    </section>
  );
}

export default function Labels({ taxonomy, parsers, onSave }) {
  const parserTagIds = new Set(parsers.flatMap(({ tagIds }) => tagIds));
  return (
    <div className="import-flow">
      <LabelList kind="categories" labels={taxonomy.categories} onSave={onSave} />
      <LabelList kind="tags" labels={taxonomy.tags} parserTagIds={parserTagIds} onSave={onSave} />
    </div>
  );
}
