import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Braces, Check, ChevronRight, CircleAlert, Copy, ExternalLink, Layers3, LoaderCircle, Pencil, Plus, Trash2 } from "lucide-react";
import ConfirmDelete from "./ConfirmDelete.jsx";
import { CLAUDE_PARSER_PROMPT } from "./claudeParserPrompt.js";
import { cleanParserCode, CUSTOM_PARSER_ENTRY, runCustomParser } from "./customParser.js";
import { Disclosure } from "./Disclosure.jsx";
import Mascot from "./Mascot.jsx";
import { MerchantLabels, TagPill } from "./Labels.jsx";
import { countLabel } from "./transactionData.js";
import { deleteParser, normalizeParserName, saveCustomParser } from "./workspace.js";

function useCopyText(text, successMessage) {
  const [message, setMessage] = useState("");
  const [open, setOpen] = useState(false);
  const input = useRef(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setMessage(successMessage);
    } catch {
      // The text field exists only while its section is open.
      flushSync(() => setOpen(true));
      input.current?.focus();
      input.current?.select();
      setMessage("Clipboard unavailable. Copy the selected text manually.");
    }
  }

  return { copy, open, setOpen, input, message };
}

function ParserEditor({ parser, taxonomy, onSave, onCancel }) {
  const [name, setName] = useState(parser?.name ?? "");
  const [code, setCode] = useState(parser?.code ?? "");
  const [selection, setSelection] = useState({
    categoryId: "", tagIds: parser?.tagIds ?? [], newLabels: { categories: [], tags: [] },
  });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const heading = useRef(null);
  const prompt = useCopyText(CLAUDE_PARSER_PROMPT, "Prompt copied. Paste it in Claude and attach your statement PDF.");

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "start" });
  }, []);

  async function handleSave(event) {
    event.preventDefault();
    if (pending) return;
    setError("");
    setPending(true);
    try {
      const parserName = normalizeParserName(name);
      const source = cleanParserCode(code);
      if (!source) throw new Error("Paste the JavaScript function for this parser.");
      if (source !== parser?.code) await runCustomParser(source);
      onSave(await saveCustomParser(parserName, source, parser, selection));
    } catch (error) {
      setError(error.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="parser-editor" aria-labelledby="parser-editor-title">
      <form className="card-body parser-form" onSubmit={handleSave}>
        <h3 id="parser-editor-title" ref={heading} tabIndex={-1}>{parser ? "Edit parser" : "Add a parser"}</h3>
        {!parser && (
          <div className="parser-prompt">
            <h4>Generate a parser from a PDF</h4>
            <p>Copy the prompt, then paste it in Claude and attach one statement PDF. Paste the JavaScript Claude returns into the form below.</p>
            <div className="parser-actions">
              <button type="button" className="button secondary" onClick={prompt.copy}>
                <Copy size={16} /> Copy Claude prompt
              </button>
              <a className="button secondary" href="https://claude.ai/new?incognito=true" target="_blank" rel="noopener noreferrer">
                Open Claude <ExternalLink size={16} />
              </a>
            </div>
            <Disclosure className="parser-prompt-details" label="View Claude prompt" open={prompt.open} onToggle={prompt.setOpen}>
              <div className="field">
                <textarea ref={prompt.input} aria-label="Claude prompt" readOnly rows={8} value={CLAUDE_PARSER_PROMPT} />
              </div>
            </Disclosure>
            {prompt.message && <p className="field-hint" role="status">{prompt.message}</p>}
          </div>
        )}
        <div className="field">
          <label htmlFor="custom-parser-name">Parser name</label>
          <input id="custom-parser-name" maxLength={60} value={name} disabled={pending}
            placeholder="e.g. Main bank account" onChange={(event) => setName(event.target.value)} />
        </div>
        <div className="field">
          <MerchantLabels kind="tags" taxonomy={taxonomy} selection={selection} onChange={setSelection} disabled={pending} />
          <p className="field-hint">
            {parser ? "Keep at least one tag. Choose which tags to use when importing a statement."
              : "Choose at least one tag, or leave this empty to use the parser name as its first tag."}
          </p>
        </div>
        <div className="field">
          <label htmlFor="custom-parser-code">Parser function</label>
          <textarea id="custom-parser-code" value={code} disabled={pending} rows={8} spellCheck={false}
            placeholder={`function ${CUSTOM_PARSER_ENTRY} {\n  // Read the statement and return its transactions.\n}`}
            aria-describedby="parser-code-hint" onChange={(event) => setCode(event.target.value)} />
          <p id="parser-code-hint" className="field-hint">
            Define <code>{CUSTOM_PARSER_ENTRY}</code>. Each page contains lines of <code>{"{ text, x, y }"}</code> items.
            Return a list of transaction rows, or <code>null</code> if the layout does not match.
            Use <code>{"{ transactions, issues }"}</code> to include parser warnings. Ledger defaults to INR.
            Transaction rows need <code>date</code> (YYYY-MM-DD), <code>description</code>, <code>amount</code> (e.g. "125.00"),
            and <code>direction</code> ("debit" or "credit"). Keep the printed <code>balance</code>, <code>time</code>,
            and <code>reference</code> when available. Return a stable <code>accountId</code> when the statement identifies the account.
          </p>
        </div>
        {error && <p className="notice error" role="alert"><CircleAlert size={18} /> {error}</p>}
        <div className="parser-actions">
          <button type="submit" disabled={pending} className="button primary">
            {pending && <LoaderCircle className="spin" size={17} />}
            {pending ? "Saving parser…" : "Save parser"}
          </button>
          <button type="button" className="button secondary" disabled={pending} onClick={onCancel}>Cancel</button>
        </div>
      </form>
    </section>
  );
}

function ParserCard({ parser, tags, count, editing, onEdit, onDelete }) {
  const source = useCopyText(parser.code, "Parser code copied.");

  return (
    <article className="saved-parser" aria-label={parser.name}>
      <div className="parser-summary">
        <span className="heading-icon lavender"><Braces size={19} aria-hidden="true" /></span>
        <div>
          <h3>{parser.name}</h3>
          <a className="text-link parser-transaction-link" aria-label={`${parser.name} ${count}`}
            href={`#transactions?parser=${encodeURIComponent(parser.id)}`}>
            {count} <ChevronRight size={14} aria-hidden="true" />
          </a>
        </div>
      </div>
      <div className="tag-pills parser-tags" aria-label="Parser tags" role="group">
        {tags.map((tag) => <TagPill key={tag.id} tag={tag} />)}
      </div>
      {source.message && <p className="field-hint parser-copy-status" role="status">{source.message}</p>}
      <div className="parser-card-footer">
        <Disclosure className="parser-code" label="View parser code" open={source.open} onToggle={source.setOpen}>
          <div className="field">
            <textarea ref={source.input} aria-label={`Parser source for ${parser.name}`} readOnly rows={8} value={parser.code} />
          </div>
        </Disclosure>
        <div className="row-actions parser-card-actions">
          <button type="button" className="icon-button row-action" aria-label="Edit parser" title="Edit parser"
            disabled={editing} onClick={onEdit}>
            <Pencil size={16} aria-hidden="true" />
          </button>
          <button type="button" className="icon-button row-action" aria-label="Copy code" title="Copy code" onClick={source.copy}>
            <Copy size={16} aria-hidden="true" />
          </button>
          <button type="button" className="icon-button row-action row-delete" aria-label="Delete parser" title="Delete parser"
            disabled={editing} onClick={onDelete}>
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}

export default function ParserLibrary({ parsers, imports, taxonomy, onSave }) {
  const [editor, setEditor] = useState(null);
  const [deletion, setDeletion] = useState(null);
  const [message, setMessage] = useState("");
  const heading = useRef(null);
  const transactionCounts = new Map();
  for (const { parserId, transactions } of imports) {
    transactionCounts.set(parserId, (transactionCounts.get(parserId) ?? 0) + transactions.length);
  }

  function openEditor(parser) {
    setMessage("");
    setEditor({ parser });
  }

  function closeEditor() {
    setEditor(null);
    heading.current?.focus();
  }

  return (
    <section className="card" aria-labelledby="parser-library-title">
      <div className="card-heading parser-library-heading">
        <span className="heading-icon lavender"><Layers3 size={21} /></span>
        <div><h2 id="parser-library-title" ref={heading} tabIndex={-1}>Parsers</h2>
          <p>{countLabel(parsers.length, "saved parser")}</p></div>
        <button type="button" className="button primary" disabled={Boolean(editor)} onClick={() => openEditor(null)}>
          <Plus size={16} /> Add parser
        </button>
      </div>
      {editor && <ParserEditor parser={editor.parser} taxonomy={taxonomy}
        onCancel={closeEditor} onSave={({ workspace, parser }) => {
        onSave(workspace);
        closeEditor();
        setMessage(`Saved parser “${parser.name}”.`);
      }} />}
      {message && <p className="notice success parser-save-status" role="status"><Check size={18} /> {message}</p>}
      {parsers.length > 0 ? (
        <ul className="saved-parser-list">
          {parsers.map((parser) => (
            <li key={parser.id}>
              <ParserCard parser={parser} count={countLabel(transactionCounts.get(parser.id) ?? 0, "transaction")}
                tags={taxonomy.tags.filter(({ id }) => parser.tagIds.includes(id))}
                editing={Boolean(editor)} onEdit={() => openEditor(parser)} onDelete={() => setDeletion(parser)} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty-state transaction-empty">
          <Mascot pose="asleep" />
          <strong>No saved parsers yet</strong>
          <p>Save a parser function to use it on your next statement.</p>
        </div>
      )}
      {deletion && <ConfirmDelete title={`Delete parser “${deletion.name}”?`} action="Delete parser"
        description="This removes the saved JavaScript function. Its tag and previously imported statements and transactions will be kept."
        onConfirm={async () => {
          onSave((await deleteParser(deletion)).workspace);
          setMessage(`Deleted parser “${deletion.name}”.`);
        }}
        onClose={() => setDeletion(null)} />}
    </section>
  );
}
