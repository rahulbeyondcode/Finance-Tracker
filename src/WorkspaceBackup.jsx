import { useRef, useState } from "react";
import { Check, CircleAlert, Download, FileJson, FileUp, LockKeyhole } from "lucide-react";
import ConfirmDelete from "./ConfirmDelete.jsx";
import { countLabel } from "./transactionData.js";
import { readWorkspaceSnapshot, replaceWorkspace } from "./workspace.js";
import { createWorkspaceBackup, parseWorkspaceBackup } from "./workspaceBackup.js";

function BackupFeedback({ feedback }) {
  if (!feedback) return null;
  return feedback.error
    ? <p className="notice error" role="alert"><CircleAlert size={17} /> {feedback.error}</p>
    : <p className="notice success" role="status"><Check size={17} /> {feedback.message}</p>;
}

export function WorkspaceExport() {
  const [feedback, setFeedback] = useState(null);

  function download() {
    try {
      const { text, filename } = createWorkspaceBackup();
      const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setFeedback({ message: "Backup download started." });
    } catch (error) {
      setFeedback({ error: error.message });
    }
  }

  return (
    <section className="card" aria-labelledby="backup-export-title">
      <div className="card-heading">
        <span className="heading-icon lavender"><Download size={21} /></span>
        <div>
          <h2 id="backup-export-title">Download a full backup</h2>
          <p>Use this file to move your workspace or keep a copy for later.</p>
        </div>
      </div>
      <div className="backup-body">
        <div className="backup-file">
          <FileJson size={23} aria-hidden="true" />
          <div className="file-details">
            <strong>Ledger backup</strong>
            <span>One JSON file with transactions, statement records, custom parsers, merchants, labels, helpers, and pending reviews.</span>
          </div>
          <button className="button primary" type="button" onClick={download}>
            <Download size={16} aria-hidden="true" /> Download backup
          </button>
        </div>
        <BackupFeedback feedback={feedback} />
        <div className="helper-upload-note">
          <LockKeyhole size={15} aria-hidden="true" />
          <p>Ledger creates the backup on this device. It contains financial data, so keep it private. Original PDFs are not stored by Ledger.</p>
        </div>
      </div>
    </section>
  );
}

function backupContents({ imports, transactionHistory, parsers, merchants, categories, tags, helpers, pendingImport }) {
  return [
    countLabel(imports.length, "saved statement"),
    countLabel(transactionHistory.filter(({ deleted }) => !deleted).length, "transaction"),
    countLabel(parsers.length, "parser"),
    countLabel(merchants.length, "merchant"),
    `${categories.length} ${categories.length === 1 ? "category" : "categories"}`,
    countLabel(tags.length, "tag"),
    countLabel(helpers.length, "helper record"),
    countLabel(pendingImport?.statements.length ?? 0, "pending statement"),
  ].join(" · ");
}

export function WorkspaceImport({ onRestore }) {
  const input = useRef(null);
  const [reading, setReading] = useState(false);
  const [preview, setPreview] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [feedback, setFeedback] = useState(null);

  async function selectFile(event) {
    const file = event.currentTarget.files[0];
    event.currentTarget.value = "";
    if (!file || reading) return;

    setReading(true);
    setPreview(null);
    setFeedback(null);
    try {
      const snapshot = readWorkspaceSnapshot();
      const { workspace, exportedAt } = parseWorkspaceBackup(await file.text());
      setPreview({ name: file.name, workspace, exportedAt, snapshot });
    } catch (error) {
      setFeedback({ error: error.message });
    } finally {
      setReading(false);
    }
  }

  async function restore() {
    const workspace = await replaceWorkspace(preview.workspace, preview.snapshot);
    onRestore(workspace);
    setPreview(null);
    setFeedback({ message: "Workspace restored. Your data is now available in this browser." });
  }

  return (
    <section className="card" aria-labelledby="backup-import-title">
      <div className="card-heading">
        <span className="heading-icon pink"><FileUp size={21} /></span>
        <div>
          <h2 id="backup-import-title">Restore from a backup</h2>
          <p>Choose a Ledger backup to replace the workspace saved in this browser.</p>
        </div>
      </div>
      <div className="backup-body">
        <div className="backup-file">
          <FileJson size={23} aria-hidden="true" />
          <div className="file-details">
            <strong>{preview?.name ?? "Ledger backup"}</strong>
            <span>{preview ? `Exported ${new Date(preview.exportedAt).toLocaleString()}` : "JSON file from Export workspace"}</span>
          </div>
          <button className="button primary" type="button" disabled={reading} onClick={() => input.current?.click()}>
            <FileUp size={16} aria-hidden="true" /> {reading ? "Reading backup…" : "Choose backup file"}
          </button>
        </div>
        <input ref={input} type="file" hidden aria-label="Ledger backup file" accept=".json,application/json"
          disabled={reading} onChange={selectFile} />
        {preview && (
          <div className="backup-preview">
            <div role="status">
              <strong>Backup ready to restore</strong>
              <p className="field-hint">{backupContents(preview.workspace)}</p>
            </div>
            <button className="button danger-outline" type="button" onClick={() => setConfirming(true)}>
              Restore workspace
            </button>
          </div>
        )}
        <BackupFeedback feedback={feedback} />
        <div className="helper-upload-note">
          <LockKeyhole size={15} aria-hidden="true" />
          <p>Only restore backups you trust. They can include custom parser code.</p>
        </div>
      </div>
      {confirming && <ConfirmDelete title="Replace this workspace?" action="Replace workspace"
        description="Restoring replaces all workspace data in this browser with the selected backup. Export your current workspace first if you want to keep a copy."
        onConfirm={restore} onClose={() => setConfirming(false)} />}
    </section>
  );
}
