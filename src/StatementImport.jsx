import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleAlert,
  FileText,
  FileUp,
  LoaderCircle,
  ReceiptText,
  X,
} from "lucide-react";
import { ParserFilter, TransactionView } from "./Transactions.jsx";
import { getTaggedTransactions, hasImported, saveImport } from "./workspace.js";
import { countLabel } from "./transactionData.js";

const MAX_PDF_BYTES = 25 * 1024 * 1024;

export default function StatementImport({
  workspace,
  transactions,
  transactionParserId,
  onSave,
}) {
  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [pending, setPending] = useState("");
  const [formError, setFormError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [success, setSuccess] = useState("");
  const [preview, setPreview] = useState(null);
  const [filter, setFilter] = useState(transactionParserId);
  const fileInput = useRef(null);
  const previewButton = useRef(null);
  const previewHeading = useRef(null);
  const successMessage = useRef(null);
  const { parsers, imports } = workspace;
  const locked = Boolean(pending);
  const activeFilter = parsers.some(({ id }) => id === filter) ? filter : "";
  const rows = activeFilter
    ? transactions.filter(({ parserId }) => parserId === activeFilter)
    : transactions;

  useEffect(() => {
    setFilter(transactionParserId);
  }, [transactionParserId]);

  useEffect(() => {
    if (preview) previewHeading.current?.focus();
  }, [preview]);

  useEffect(() => {
    if (success) successMessage.current?.focus();
  }, [success]);

  function resetFeedback() {
    setFormError("");
    setSaveError("");
    setSuccess("");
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
      const { readStatement } = await import("./pdf.js");
      const { parser, statement } = await readStatement(file, activeParsers);
      if (hasImported(imports, parser.id, statement.fingerprint)) {
        throw new Error("This PDF has already been imported with this parser.");
      }
      setPreview({ parser, statement, parsers: activeParsers });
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
      setSuccess(
        `Saved ${countLabel(preview.statement.transactions.length, "transaction")} under ${parser.name}.`,
      );
      setPreview(null);
      setFile(null);
    } catch (error) {
      setSaveError(error.message);
    } finally {
      setPending("");
    }
  }

  return (
    <>
      <div className="import-grid">
        <section className="card" aria-labelledby="upload-title">
          <div className="card-heading">
            <span className="heading-icon violet">
              <FileUp size={21} />
            </span>
            <div>
              <h2 id="upload-title">Import a statement</h2>
              <p>Upload a PDF and Ledger will find the matching parser.</p>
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
                  <strong>Drop your statement PDF here</strong>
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

        <aside className="card import-help" aria-labelledby="import-help-title">
          <div className="card-heading">
            <span className="heading-icon violet">
              <FileText size={21} />
            </span>
            <div>
              <h2 id="import-help-title">How matching works</h2>
              <p>Your PDF needs one matching parser.</p>
            </div>
          </div>
          <div className="card-body">
            <p>Add or edit parser functions in Parser Library. The matched parser’s name appears in your preview.</p>
            <a href="#parsers" className="button secondary">
              Open Parser Library <ArrowRight size={16} />
            </a>
          </div>
        </aside>
      </div>

      {preview && (
        <section className="card preview-card" aria-labelledby="preview-title">
          <div className="card-heading">
            <span className="heading-icon violet">
              <FileText size={21} />
            </span>
            <div>
              <h2 id="preview-title" tabIndex={-1} ref={previewHeading}>
                Review import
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
                setPreview(null);
                previewButton.current?.focus();
              }}
            >
              <ArrowLeft size={16} /> Back to import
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

      <section
        className="card saved-card"
        id="transactions"
        tabIndex={-1}
        aria-labelledby="transactions-title"
      >
        <div className="card-heading">
          <span className="heading-icon mint">
            <ReceiptText size={21} />
          </span>
          <div>
            <h2 id="transactions-title">Saved transactions</h2>
            <p>Review and export transactions by parser.</p>
          </div>
          <ParserFilter
            parsers={parsers}
            value={activeFilter}
            onChange={setFilter}
          />
        </div>
        <TransactionView rows={rows} allowDownload />
        {rows.length > 0 && (
          <div className="table-footer">
            {countLabel(rows.length, "transaction")}
          </div>
        )}
      </section>
    </>
  );
}
