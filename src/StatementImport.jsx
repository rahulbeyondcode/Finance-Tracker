import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  CircleAlert,
  FileText,
  FileUp,
  LoaderCircle,
  Sparkles,
  X,
} from "lucide-react";
import ConfirmDelete from "./ConfirmDelete.jsx";
import { reviewImport } from "./enrichment.js";
import HelperConflict from "./HelperConflict.jsx";
import HelperUpload from "./HelperUpload.jsx";
import { ReviewSummary, reviewSummary, SavedImportSummary } from "./ImportSummary.jsx";
import Mascot from "./Mascot.jsx";
import MerchantExpenseHistory from "./MerchantExpenseHistory.jsx";
import MerchantMatch from "./MerchantMatch.jsx";
import { createMerchantDirectory, merchantName } from "./merchantData.js";
import PasswordPrompt from "./PasswordPrompt.jsx";
import StatementConflict from "./StatementConflict.jsx";
import StatementTagging from "./StatementTagging.jsx";
import { getPendingStatements, previewRowKey } from "./statementHistory.js";
import TransactionEditor from "./TransactionEditor.jsx";
import { TransactionView } from "./Transactions.jsx";
import { enrichImport, getReviewTaxonomy, linkPreviewMerchant, rejectImport, resolveHelperMatch, resolveMerchantMatch,
  resolveStatementConflict, saveImport, savePreviewEdit, savePreviewMerchant, saveStatementPassword, setPreviewRowExcluded, stageStatement } from "./workspace.js";
import { countLabel, getMerchantKey } from "./transactionData.js";

const MAX_PDF_BYTES = 25 * 1024 * 1024;

export default function StatementImport({ workspace, savedTransactions, onSave, params, onParamsChange }) {
  const [file, setFile] = useState(null);
  const [unlockNote, setUnlockNote] = useState("");
  const [passwordPrompt, setPasswordPrompt] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [pending, setPending] = useState("");
  const [formError, setFormError] = useState("");
  const [enrichmentError, setEnrichmentError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [success, setSuccess] = useState("");
  const [savedResult, setSavedResult] = useState(null);
  const [parserChoice, setParserChoice] = useState(null);
  const [tagging, setTagging] = useState(null);
  const [rejectRevision, setRejectRevision] = useState(null);
  const [conflict, setConflict] = useState(null);
  const [merchantMatch, setMerchantMatch] = useState(null);
  const [helperMatch, setHelperMatch] = useState(null);
  const [editor, setEditor] = useState(null);
  const [merchantHistory, setMerchantHistory] = useState(null);
  const [helperForm, setHelperForm] = useState(0);
  const fileInput = useRef(null);
  const previewButton = useRef(null);
  const helperPicker = useRef(null);
  const parserChoiceHeading = useRef(null);
  const previewHeading = useRef(null);
  const reviewFilter = useRef(null);
  const successMessage = useRef(null);
  const { parsers, imports, pendingImport } = workspace;
  const locked = Boolean(pending);
  const statements = useMemo(() => getPendingStatements(workspace), [workspace]);
  const batch = pendingImport?.batchId ?? statements[0]?.id;
  const latestStatement = statements.at(-1)?.id;
  const revision = pendingImport?.revision;
  const helperCount = workspace.helpers.length;
  const issueCount = statements.reduce((total, { issues }) => total + issues.length, 0);
  const hasIssues = issueCount > 0;
  const selectedParserId = parserChoice?.selectedParserId;
  const choices = parserChoice?.matches;
  const review = useMemo(() => workspace.pendingImport ? reviewImport(workspace) : null, [workspace]);
  const taxonomy = useMemo(() => getReviewTaxonomy(workspace), [workspace]);
  const reviewedRows = review ? [...review.rows, ...review.enrichmentRows] : [];
  const history = new Map(review?.transactionHistory.map((transaction) => [transaction.id, transaction]));
  const merchants = new Map(review?.merchants.map((merchant) => [merchant.id, merchant]));
  const rows = reviewedRows.map((row) => {
    const { source, outcome, transactionId, merchantBlocker, enrichmentStatus, edit, excluded } = row;
    const transaction = history.get(transactionId);
    const merchant = merchants.get(transaction?.merchantId);
    const details = transaction ?? edit;
    return {
      ...source.row,
      ...row.transactionFacts,
      ...details?.corrections,
      key: previewRowKey(row),
      title: details?.title ?? "",
      description: details?.description ?? "",
      categoryId: details?.categoryId ?? "",
      tagIds: details?.tagIds ?? source.tagIds,
      time: details?.time ?? (source.time || "00:00"),
      timeSource: details?.timeSource ?? (source.time ? "actual" : "assumed"),
      enriched: details?.enriched ?? false,
      merchantAlias: source.merchantAlias,
      merchantName: merchant && merchantName(merchant),
      spentFrom: source.spentFrom || source.row.parserName,
      outcome,
      excluded,
      merchantBlocker,
      enrichmentStatus,
    };
  });
  const editorIndex = editor && editor.revision === revision
    ? rows.findIndex(({ key }) => key === editor.row.key) : -1;
  const editorReviewRow = reviewedRows[editorIndex];
  const merchantHistoryIndex = merchantHistory && merchantHistory.revision === revision
    ? rows.findIndex(({ key }) => key === merchantHistory.key) : -1;
  const merchantHistoryRow = rows[merchantHistoryIndex];
  const merchantHistorySource = reviewedRows[merchantHistoryIndex];
  let savedMerchant;
  if (merchantHistorySource) {
    const savedMerchantId = history.get(merchantHistorySource.transactionId)?.merchantId;
    savedMerchant = workspace.merchants.find(({ id }) => id === savedMerchantId);
    if (!savedMerchant) {
      const exactId = createMerchantDirectory(workspace.merchants).exactMerchantId(merchantHistorySource.source.aliasKey);
      savedMerchant = workspace.merchants.find(({ id }) => id === exactId);
    }
  }
  const previousExpenses = merchantHistorySource && savedTransactions.filter((expense) => {
    if (expense.direction !== "debit" || expense.id === merchantHistorySource.transactionId) return false;
    return savedMerchant ? expense.merchantId === savedMerchant.id
      : getMerchantKey(expense.merchantAlias) === merchantHistorySource.source.aliasKey;
  }).sort((a, b) => b.date.localeCompare(a.date) || (b.time ?? "").localeCompare(a.time ?? ""));
  const editorMerchant = editorReviewRow && !editorReviewRow.merchantBlocker
    ? merchants.get(history.get(editorReviewRow.transactionId)?.merchantId) : undefined;
  const statementMerchant = editorReviewRow?.source;
  const canLinkMerchant = editorMerchant && editorReviewRow.outcome === "new" && !workspace.merchants.some(
    (merchant) => [merchant.name, ...merchant.aliases].some((name) => getMerchantKey(name) === statementMerchant.aliasKey),
  );
  const merchantOptions = canLinkMerchant ? workspace.merchants.filter(({ id }) => id !== editorMerchant.id) : [];
  const summary = reviewSummary(rows, issueCount, Boolean(pendingImport?.enrichment));
  const requestedReview = params.get("review");
  const requestedRun = params.get("run");
  const requestedBatch = params.get("batch");
  const staleSummary = Boolean(requestedReview && (!revision ||
    (requestedBatch && requestedBatch !== batch) ||
    (requestedRun && requestedRun !== pendingImport.enrichment?.id)));
  // Options that match something come first, each part in alphabetical order.
  const reviewOptions = summary.flatMap(({ items }) => items)
    .sort((a, b) => Number(b.count > 0) - Number(a.count > 0) || a.label.localeCompare(b.label));
  const selectedReview = reviewOptions.find(({ id }) => id === requestedReview);
  const direction = params.get("direction") ?? "";
  const matchingRows = rows.filter((row) => (!selectedReview || selectedReview.match(row)) &&
    (!direction || direction === row.direction));
  const visibleRows = [...matchingRows.filter((row) => !row.excluded), ...matchingRows.filter((row) => row.excluded)];
  const blocked = hasIssues || reviewedRows.some(({ outcome, merchantBlocker, enrichmentStatus }) =>
    outcome === "conflict" || merchantBlocker || enrichmentStatus === "conflict");
  const filtered = Boolean(selectedReview || direction);
  const showingIssues = selectedReview?.id === "issues";
  const saveHint = hasIssues ? "Fix the statement read issues before saving."
    : blocked ? "Resolve the flagged matches before saving."
      : filtered ? "Save and reject apply to the full review." : "";

  useEffect(() => {
    const heading = parserChoiceHeading.current;
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: "start" });
  }, [choices]);

  useEffect(() => {
    const heading = previewHeading.current;
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: "start" });
  }, [batch, latestStatement, staleSummary]);

  useEffect(() => {
    if (success) successMessage.current?.focus();
  }, [success]);

  function resetFeedback() {
    setFormError("");
    setEnrichmentError("");
    setSaveError("");
    setSuccess("");
    setSavedResult(null);
    setParserChoice(null);
  }

  function updateAfterMerchantSave(updated) {
    setEditor({ ...editor, revision: updated.pendingImport.revision });
    onSave(updated);
  }

  function usePreviousExpense(expense) {
    const row = merchantHistoryRow;
    const previousAccount = getMerchantKey(expense.accountTag ?? "");
    const previousAccountTag = previousAccount === getMerchantKey(row.accountTag ?? "") ? undefined
      : taxonomy.tags.find(({ name }) => getMerchantKey(name) === previousAccount);
    const tagIds = [...new Set([...row.tagIds, ...expense.tagIds.filter((id) => id !== previousAccountTag?.id)])];
    setMerchantHistory(null);
    setEditor({ row, revision, initialEdits: {
      title: expense.title, description: expense.description, categoryId: expense.categoryId, tagIds,
    } });
  }

  function updateReviewFilters(values) {
    const next = new URLSearchParams(params);
    for (const [field, value] of Object.entries(values)) {
      if (value) next.set(field, value);
      else next.delete(field);
    }
    next.delete("run");
    next.delete("batch");
    onParamsChange(next);
  }

  async function selectFile(nextFile) {
    resetFeedback();
    setFile(null);
    setUnlockNote("");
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
    setPending("check");
    try {
      const { checkPdf } = await import("./pdf.js");
      const status = await checkPdf(nextFile, workspace.statementPasswords ?? [], [...imports, ...statements]);
      if (status === "unlocked") setUnlockNote("Unlocked with a saved password");
      if (status === "locked") setPasswordPrompt({ resumePreview: false });
    } catch (error) {
      setFormError(error.message);
    } finally {
      setPending("");
    }
  }

  async function unlockFile(password) {
    const { checkPdf } = await import("./pdf.js");
    if (await checkPdf(file, [password]) === "locked") {
      throw new Error("That password did not work. Check it and try again.");
    }
    const { workspace: updated } = await saveStatementPassword(password);
    onSave(updated);
    setUnlockNote("Unlocked");
  }

  function closePasswordPrompt(password) {
    setPasswordPrompt(null);
    if (password && passwordPrompt.resumePreview) previewFile([password]);
    else previewButton.current?.focus();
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

  async function addStatement(match, replaceId) {
    const { workspace: updated, statementId, alreadyPending } = await stageStatement(match, replaceId);
    onSave(updated);
    setFile(null);
    if (alreadyPending) setSuccess("This statement is already in the pending review.");
    return statementId;
  }

  function chooseParser(match) {
    if (locked || selectedParserId === match.parser.id) return;
    setFormError("");
    setSaveError("");
    setTagging({ match, replaceId: parserChoice.statementId, multiple: true });
  }

  async function handlePreview(event) {
    event.preventDefault();
    if (locked) return;
    resetFeedback();
    if (!file) {
      setFormError("Choose a statement PDF first.");
      return;
    }
    await previewFile(workspace.statementPasswords);
  }

  async function previewFile(passwords) {
    setPending("preview");
    try {
      const { readStatementMatches } = await import("./pdf.js");
      const matches = await readStatementMatches(file, parsers, [...imports, ...statements], passwords);
      if (matches.length === 1) {
        if (matches[0].parser) setTagging({ match: matches[0] });
        else await addStatement(matches[0]);
      } else {
        setParserChoice({ matches });
      }
    } catch (error) {
      if (error.needsPassword) setPasswordPrompt({ resumePreview: true });
      else setFormError(error.message);
    } finally {
      setPending("");
    }
  }

  async function handleSave() {
    if (locked || !revision || blocked) return;
    setPending("save");
    setSaveError("");
    try {
      const result = await saveImport(revision);
      onSave(result.workspace);
      selectFile(null);
      setHelperForm((value) => value + 1);
      if (params.has("review") || params.has("direction")) onParamsChange(new URLSearchParams());
      const source = statements.length === 1
        ? `under ${statements[0].sourceParserName}`
        : `from ${countLabel(statements.length, "statement")}`;
      const newCount = result.rows.filter(({ outcome }) => outcome === "new").length;
      const restored = result.rows.filter(({ outcome }) => outcome === "restored").length;
      const duplicates = result.rows.filter(({ outcome }) => outcome === "duplicate").length;
      const excluded = [...result.rows, ...result.enrichmentRows].filter((row) => row.excluded).length;
      const notes = [
        `Saved ${countLabel(newCount, "transaction")} ${source}.`,
        restored && `Restored ${countLabel(restored, "transaction")}.`,
        duplicates && `Ignored ${countLabel(duplicates, "duplicate")}.`,
        excluded && `Excluded ${countLabel(excluded, "row")}.`,
      ];
      setSuccess(notes.filter(Boolean).join(" "));
      setSavedResult(result);
    } catch (error) {
      setSaveError(error.message);
    } finally {
      setPending("");
    }
  }

  async function toggleExcluded(row) {
    if (locked) return;
    setPending("exclude");
    setSaveError("");
    try {
      const { workspace: updated } = await setPreviewRowExcluded(revision, row.key, !row.excluded);
      onSave(updated);
    } catch (error) {
      setSaveError(error.message);
    } finally {
      setPending("");
    }
  }

  async function handleReject() {
    const { workspace: updated } = await rejectImport(rejectRevision);
    onSave(updated);
    selectFile(null);
    setHelperForm((value) => value + 1);
    if (params.has("review") || params.has("direction")) onParamsChange(new URLSearchParams());
    setSuccess("Pending import rejected.");
  }

  async function handleEnrich(event) {
    event.preventDefault();
    if (locked || !revision || !helperCount) return;
    setPending("enrich");
    setEnrichmentError("");
    try {
      const { workspace: updated } = await enrichImport(revision);
      onSave(updated);
      if (params.has("run")) {
        const next = new URLSearchParams(params);
        next.set("run", updated.pendingImport.enrichment.id);
        onParamsChange(next);
      }
    } catch (error) {
      setEnrichmentError(error.message);
    } finally {
      setPending("");
    }
  }

  return (
    <div className="import-flow">
      <section className="card statement-upload" aria-labelledby="upload-title">
        <div className="card-heading">
          <span className="heading-icon lavender">
            <FileUp size={21} />
          </span>
          <div>
            <h2 id="upload-title">Import a statement</h2>
            <p>Upload PDFs one at a time to add them to the same review.</p>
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
                <Mascot pose="reading" />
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
                  {unlockNote && <span role="status">{unlockNote}</span>}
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
                <Mascot pose={savedResult ? "happy" : "awake"} />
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
          {savedResult && <SavedImportSummary result={savedResult} />}
          <button
            ref={previewButton}
            className="button primary preview-button"
            type="submit"
            disabled={locked}
          >
            {pending === "preview" ? (
              <>
                Reading statement… <LoaderCircle className="spin" size={17} />
              </>
            ) : pending === "check" ? (
              <>
                Checking PDF… <LoaderCircle className="spin" size={17} />
              </>
            ) : (
              <>
                Preview transactions <ArrowRight size={17} />
              </>
            )}
          </button>
        </form>
      </section>
      <HelperUpload key={helperForm} helpers={workspace.helpers} chooseButtonRef={helperPicker} params={params} onSave={onSave} />

      {choices && (
        <section className="card" aria-labelledby="parser-choice-title">
          <div className="card-heading">
            <div>
              <h2 id="parser-choice-title" tabIndex={-1} ref={parserChoiceHeading}>Choose a parser</h2>
              <p>More than one parser matched this PDF. Choose one to preview its transactions.</p>
            </div>
          </div>
          <div className="card-body">
            <div className="parser-actions matching-parsers">
              {choices.map((match) => (
                <button
                  key={match.parser.id}
                  type="button"
                  className="button secondary"
                  aria-pressed={selectedParserId === match.parser.id}
                  disabled={locked}
                  onClick={() => chooseParser(match)}
                >
                  {match.parser.name}
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {staleSummary && (
        <section className="card card-body" aria-labelledby="stale-summary-title">
          <h2 id="stale-summary-title" ref={previewHeading} tabIndex={-1}>Review summary unavailable</h2>
          <p className="field-hint">This import or enrichment review has changed or is no longer pending.</p>
          <a className="text-link" href="#import">Open current statement review</a>
        </section>
      )}
      {revision && !staleSummary && (
        <section className="card preview-card" aria-labelledby="preview-title">
          <div className="card-heading preview-heading">
            <span className="heading-icon lavender">
              <FileText size={21} aria-hidden="true" />
            </span>
            <div>
              <h2 id="preview-title" tabIndex={-1} ref={previewHeading}>
                Preview transactions
              </h2>
              <p>{statements.map(({ sourceFile }) => sourceFile).join(" · ")}</p>
            </div>
            <span className="preview-heading-count">{countLabel(rows.length, "review row")}</span>
          </div>
          <div className="preview-overview">
            {hasIssues && (
              <div className="notice error preview-notice" role="alert">
                <CircleAlert size={18} aria-hidden="true" />
                <div>
                  <strong>The import cannot be saved because a statement could not be read in full.</strong>
                  <ul>
                    {statements.flatMap(({ id, sourceFile, issues }) => issues.map((issue) => (
                      <li key={`${id}-${issue}`}>{sourceFile}: {issue}</li>
                    )))}
                  </ul>
                </div>
              </div>
            )}
            <form className="enrichment-controls" onSubmit={handleEnrich} aria-labelledby="enrichment-title"
              aria-busy={pending === "enrich"}>
              <span className="heading-icon pink"><Sparkles size={21} aria-hidden="true" /></span>
              <div className="enrichment-copy">
                <h3 id="enrichment-title">Timestamp enrichment</h3>
                <p>{helperCount ? "Match helper times to the transactions in this review." : "Add helper JSON to match times to your statement rows."}</p>
                <p className="enrichment-status" aria-live="polite">
                  {pending === "enrich" ? "Matching transaction times…" :
                    helperCount > 0 && `${countLabel(helperCount, "helper record")} ready`}
                </p>
              </div>
              <div className="enrichment-actions">
                {!helperCount && (
                  <button type="button" className="button secondary" disabled={locked} onClick={() => {
                    helperPicker.current?.focus({ preventScroll: true });
                    helperPicker.current?.scrollIntoView({ block: "center" });
                    helperPicker.current?.click();
                  }}>
                    <FileUp size={16} aria-hidden="true" /> Add helper JSON
                  </button>
                )}
                <button type="submit" className="button secondary enrichment-button" disabled={locked || !helperCount}>
                  {pending === "enrich" ? <LoaderCircle size={16} className="spin" aria-hidden="true" />
                    : <Sparkles size={16} aria-hidden="true" />}
                  Enrich Data
                </button>
              </div>
              {enrichmentError && <p className="notice error" role="alert"><CircleAlert size={18} aria-hidden="true" /> {enrichmentError}</p>}
            </form>
            <ReviewSummary groups={summary} batch={batch} enrichmentId={pendingImport.enrichment?.id} />
          </div>
          <div className="preview-results">
            <div className="review-filters" role="group" aria-label="Pending review filters">
              <label className="field">
                <span className="field-label">Review rows</span>
                <select ref={reviewFilter} value={selectedReview?.id ?? ""}
                  onChange={(event) => updateReviewFilters({ review: event.target.value })}>
                  <option value="">All review rows</option>
                  {reviewOptions.map(({ id, label, count }) => <option key={id} value={id}>{label} ({count})</option>)}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Direction</span>
                <select value={direction} onChange={(event) => updateReviewFilters({ direction: event.target.value })}>
                  <option value="">Debits and credits</option>
                  <option value="debit">Debits</option>
                  <option value="credit">Credits</option>
                </select>
              </label>
            </div>
            {filtered && (
              <div className="review-filter-note">
                <p className="field-hint" aria-live="polite">
                  {showingIssues ? countLabel(issueCount, "statement read issue") : `${visibleRows.length} of ${rows.length} rows shown`}
                </p>
                <button type="button" className="button text"
                  onClick={() => {
                    reviewFilter.current?.focus({ preventScroll: true });
                    updateReviewFilters({ review: "", direction: "" });
                  }}>Clear filters</button>
              </div>
            )}
            {!showingIssues && <TransactionView rows={visibleRows} taxonomy={taxonomy}
              emptyMessage={filtered ? "No rows match these review filters." : undefined}
              onToggleExcluded={toggleExcluded} reviewBusy={locked}
              onViewMerchantHistory={(row) => setMerchantHistory({ key: row.key, revision })}
              onEdit={(row) => setEditor({ row, revision })} onResolve={(key) => {
                const row = reviewedRows.find((candidate) => previewRowKey(candidate) === key);
                if (row.merchantBlocker) setMerchantMatch({ row, revision });
                else if (row.enrichmentStatus === "conflict") setHelperMatch({ row, revision });
                else setConflict({ row, revision });
              }} />}
          </div>
          <div className="preview-actions">
            {saveError && (
              <p className="notice error preview-save-error" role="alert">
                <CircleAlert size={18} aria-hidden="true" /> {saveError}
              </p>
            )}
            {saveHint && <p id="preview-save-hint" className="field-hint">{saveHint}</p>}
            <div className="preview-action-buttons">
              <button type="button" className="button secondary" disabled={locked} onClick={() => setRejectRevision(revision)}>
                <X size={16} aria-hidden="true" /> Reject import
              </button>
              <button type="button" className="button primary" disabled={locked || blocked} onClick={handleSave}
                aria-describedby={saveHint ? "preview-save-hint" : undefined}>
                {pending === "save" ? <LoaderCircle size={17} className="spin" aria-hidden="true" />
                  : <Check size={17} aria-hidden="true" />}
                Save transactions
              </button>
            </div>
          </div>
        </section>
      )}
      {rejectRevision && (
        <ConfirmDelete
          title="Reject pending import?"
          description="This clears all statements and review data in the pending import. Saved transactions and merchant profiles are kept."
          action="Reject import"
          onConfirm={handleReject}
          onClose={() => setRejectRevision(null)}
        />
      )}
      {conflict && (
        <StatementConflict
          row={conflict.row}
          onSave={async (decision) => {
            const { workspace: updated } = await resolveStatementConflict(conflict.revision, conflict.row.source.id, decision);
            onSave(updated);
          }}
          onClose={() => setConflict(null)}
        />
      )}
      {merchantMatch && (
        <MerchantMatch
          alias={merchantMatch.row.source.merchantAlias}
          blocker={merchantMatch.row.merchantBlocker}
          candidates={merchantMatch.row.merchantCandidates}
          merchants={workspace.merchants}
          onSave={async (decision) => {
            const { workspace: updated } = await resolveMerchantMatch(merchantMatch.revision, merchantMatch.row.source.id, decision);
            onSave(updated);
          }}
          onClose={() => setMerchantMatch(null)}
        />
      )}
      {helperMatch && (
        <HelperConflict row={helperMatch.row} onClose={() => setHelperMatch(null)} onSave={async (decision) => {
          const { workspace: updated } = await resolveHelperMatch(helperMatch.revision, helperMatch.row.transactionId, decision);
          onSave(updated);
        }} />
      )}
      {merchantHistoryRow && (
        <MerchantExpenseHistory
          name={merchantHistoryRow.merchantName ?? merchantHistoryRow.merchantAlias}
          merchant={savedMerchant} expenses={previousExpenses} taxonomy={taxonomy}
          onUse={merchantHistoryRow.excluded ? undefined : usePreviousExpense}
          onClose={() => setMerchantHistory(null)}
        />
      )}
      {editor && (
        <TransactionEditor row={rows[editorIndex] ?? editor.row} merchant={editorMerchant} taxonomy={taxonomy}
          title="Edit preview transaction" action="Save preview edit" initialEdits={editor.initialEdits} inPreview
          merchantLink={merchantOptions.length ? {
            statementName: statementMerchant.merchantAlias,
            options: merchantOptions,
            onLink: async (targetId) => {
              const { workspace: updated } = await linkPreviewMerchant(editor.revision, editor.row.key, targetId);
              updateAfterMerchantSave(updated);
            },
          } : undefined}
          onSaveMerchant={async (original, draft) => {
            const { workspace: updated } = await savePreviewMerchant(editor.revision, editor.row.key, original, draft);
            updateAfterMerchantSave(updated);
          }}
          onSave={async (draft) => {
            const { workspace: updated } = await savePreviewEdit(editor.revision, editor.row.key, draft);
            onSave(updated);
          }}
          onClose={() => setEditor(null)} />
      )}
      {passwordPrompt && <PasswordPrompt fileName={file.name} onUnlock={unlockFile} onClose={closePasswordPrompt} />}
      {tagging && (
        <StatementTagging
          match={tagging.match}
          tags={taxonomy.tags}
          onAdd={async (match) => {
            const statementId = await addStatement(match, tagging.replaceId);
            if (tagging.multiple) {
              setParserChoice(statementId ? { matches: choices, statementId, selectedParserId: match.parser.id } : null);
            }
          }}
          onClose={() => setTagging(null)}
        />
      )}
    </div>
  );
}
