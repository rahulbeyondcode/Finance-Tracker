import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  CircleAlert,
  FileText,
  FileUp,
  LoaderCircle,
  X,
} from "lucide-react";
import { TransactionView } from "./Transactions.jsx";
import { getTaggedTransactions, saveImport } from "./workspace.js";
import { countLabel } from "./transactionData.js";

const MAX_PDF_BYTES = 25 * 1024 * 1024;

export default function StatementImport({ workspace, onSave }) {
  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [pending, setPending] = useState("");
  const [formError, setFormError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [success, setSuccess] = useState("");
  const [parserChoice, setParserChoice] = useState(null);
  const [preview, setPreview] = useState(null);
  const fileInput = useRef(null);
  const previewButton = useRef(null);
  const parserChoiceHeading = useRef(null);
  const previewHeading = useRef(null);
  const successMessage = useRef(null);
  const { parsers, imports } = workspace;
  const locked = Boolean(pending);

  useEffect(() => {
    const heading = preview ? previewHeading.current : parserChoiceHeading.current;
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: "start" });
  }, [parserChoice, preview]);

  useEffect(() => {
    if (success) successMessage.current?.focus();
  }, [success]);

  function resetFeedback() {
    setFormError("");
    setSaveError("");
    setSuccess("");
    setParserChoice(null);
    setPreview(null);
  }

  function selectFile(nextFile) {
    resetFeedback();
    setFile(null);
    if (!nextFile) return;
    if (
      !nextFile.name.toLowerCase().endsWith(".pdf") &&
      nextFile.type !== "application/pdf"
    ) {
      setFormError("Choose a PDF statement.");
      return;
    }
    if (nextFile.size > MAX_PDF_BYTES) {
      setFormError("Choose a PDF that is 25 MB or smaller.");
      return;
    }
    setFile(nextFile);
  }

  function handleDrop(event) {
    event.preventDefault();
    setDragging(false);
    if (locked) return;
    const { files } = event.dataTransfer;
    if (files.length > 1) {
      selectFile(null);
      setFormError("Choose one statement at a time.");
      return;
    }
    if (files.length === 1) selectFile(files[0]);
  }

  function previewMatch(match, activeParsers) {
    setSaveError("");
    setPreview({ ...match, parsers: activeParsers });
  }

  async function handlePreview(event) {
    event.preventDefault();
    if (locked) return;
    resetFeedback();
    if (!file) {
      setFormError("Choose a statement PDF first.");
      return;
    }
    const activeParsers = parsers.filter(({ code }) => code);
    if (!activeParsers.length) {
      setFormError("Add a parser function in Parser Library before importing a PDF.");
      return;
    }

    setPending("preview");
    try {
      const { readStatementMatches } = await import("./pdf.js");
      const matches = await readStatementMatches(file, activeParsers, imports);
      if (matches.length === 1) {
        previewMatch(matches[0], activeParsers);
      } else {
        setParserChoice({ matches, parsers: activeParsers });
      }
    } catch (error) {
      setFormError(error.message);
    } finally {
      setPending("");
    }
  }

  async function handleSave() {
    if (locked || !preview) return;
    setPending("save");
    setSaveError("");
    try {
      const { workspace: updated, parser } = await saveImport(preview);
      onSave(updated);
      selectFile(null);
      setSuccess(
        `Saved ${countLabel(preview.statement.transactions.length, "transaction")} under ${parser.name}.`,
      );
    } catch (error) {
      setSaveError(error.message);
    } finally {
      setPending("");
    }
  }

  return (
    <div className="import-flow">
      <section className="card" aria-labelledby="upload-title">
        <div className="card-heading">
          <span className="heading-icon violet">
            <FileUp size={21} />
          </span>
          <div>
            <h2 id="upload-title">Import a statement</h2>
            <p>Upload a PDF and Ledger will check for matching parsers.</p>
          </div>
        </div>

        <form className="import-form" onSubmit={handlePreview}>
          <input
            hidden
            ref={fileInput}
            type="file"
            accept=".pdf,application/pdf"
            onChange={(event) => {
              selectFile(event.currentTarget.files[0]);
              event.currentTarget.value = "";
            }}
          />
          <div
            className={`drop-zone${dragging ? " dragging" : ""}${file ? " has-file" : ""}`}
            onDragOver={(event) => {
              event.preventDefault();
              if (!locked) setDragging(true);
            }}
            onDragLeave={(event) => {
              if (
                !(event.relatedTarget instanceof Node) ||
                !event.currentTarget.contains(event.relatedTarget)
              ) {
                setDragging(false);
              }
            }}
            onDrop={handleDrop}
          >
            {file ? (
              <>
                <span className="file-icon">
                  <FileText size={22} />
                </span>
                <div className="file-details">
                  <strong>{file.name}</strong>
                  <span>
                    PDF ·{" "}
                    {Math.max(
                      1,
                      Math.round(file.size / 1024),
                    ).toLocaleString()}{" "}
                    KB
                  </span>
                </div>
                <button
                  className="icon-button"
                  type="button"
                  aria-label="Remove PDF"
                  disabled={locked}
                  onClick={() => selectFile(null)}
                >
                  <X size={17} />
                </button>
              </>
            ) : (
              <>
                <span className="file-icon">
                  <FileUp size={22} />
                </span>
                <strong>
                  <span className="drop-desktop-label">Drop your statement PDF here</span>
                  <span className="drop-touch-label">Select a statement PDF</span>
                </strong>
                <p>PDF files up to 25 MB</p>
                <button
                  type="button"
                  className="button secondary choose-pdf"
                  disabled={locked}
                  onClick={() => fileInput.current?.click()}
                >
                  Choose PDF
                </button>
              </>
            )}
          </div>

          {formError && (
            <p className="notice error" role="alert">
              <CircleAlert size={18} /> {formError}
            </p>
          )}
          {success && (
            <p
              ref={successMessage}
              tabIndex={-1}
              className="notice success"
              role="status"
            >
              <Check size={18} /> {success}
            </p>
          )}
          <button
            className="button primary preview-button"
            type="submit"
            ref={previewButton}
            disabled={locked}
          >
            {pending === "preview" ? (
              <>
                Reading statement… <LoaderCircle className="spin" size={17} />
              </>
            ) : (
              <>
                Preview transactions <ArrowRight size={17} />
              </>
            )}
          </button>
        </form>
      </section>

      {parserChoice && (
        <section className="card" aria-labelledby="parser-choice-title">
          <div className="card-heading">
            <div>
              <h2 id="parser-choice-title" tabIndex={-1} ref={parserChoiceHeading}>Choose a parser</h2>
              <p>More than one parser matched this PDF. Choose one to preview its transactions.</p>
            </div>
          </div>
          <div className="card-body">
            <div className="parser-actions matching-parsers">
              {parserChoice.matches.map((match) => (
                <button
                  key={match.parser.id}
                  type="button"
                  className="button secondary"
                  aria-pressed={preview?.parser.id === match.parser.id}
                  disabled={locked}
                  onClick={() => previewMatch(match, parserChoice.parsers)}
                >
                  {match.parser.name}
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {preview && (
        <section className="card preview-card" aria-labelledby="preview-title">
          <div className="card-heading">
            <span className="heading-icon violet">
              <FileText size={21} />
            </span>
            <div>
              <h2 id="preview-title" tabIndex={-1} ref={previewHeading}>
                Preview transactions
              </h2>
              <p>
                {preview.statement.sourceFile} ·{" "}
                {countLabel(
                  preview.statement.transactions.length,
                  "transaction",
                )}
              </p>
            </div>
            <span className="parser-tag">{preview.parser.name}</span>
          </div>
          {preview.statement.issues.length > 0 && (
            <div className="notice error preview-notice" role="alert">
              <CircleAlert size={18} />
              <div>
                <strong>
                  This statement could not be read in full. The import cannot be
                  saved.
                </strong>
                <ul>
                  {preview.statement.issues.map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
          <TransactionView
            rows={getTaggedTransactions(preview.statement, preview.parser)}
          />
          {saveError && (
            <p className="notice error preview-notice" role="alert">
              <CircleAlert size={18} /> {saveError}
            </p>
          )}
          <div className="preview-actions">
            <button
              type="button"
              className="button secondary"
              disabled={locked}
              onClick={() => {
                selectFile(null);
                previewButton.current?.focus();
              }}
            >
              <X size={16} /> Discard import
            </button>
            <button
              type="button"
              className="button primary"
              disabled={locked || preview.statement.issues.length > 0}
              onClick={handleSave}
            >
              {pending === "save" ? (
                <LoaderCircle size={17} className="spin" />
              ) : (
                <Check size={17} />
              )}
              Save transactions
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
