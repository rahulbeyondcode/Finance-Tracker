import { useRef, useState } from "react";
import { ArrowRight, Check, CircleAlert, Download, FileUp, LockKeyhole } from "lucide-react";
import ConfirmDelete from "./ConfirmDelete.jsx";
import Mascot from "./Mascot.jsx";
import { countLabel } from "./transactionData.js";
import { useFileDrop } from "./useFileDrop.js";
import { readWorkspaceSnapshot, replaceWorkspace } from "./workspace.js";
import { createWorkspaceBackup, parseWorkspaceBackup } from "./workspaceBackup.js";

function BackupFeedback({ feedback }) {
  if (!feedback) return null;
  return feedback.error
    ? <p className="notice error" role="alert"><CircleAlert size={17} /> {feedback.error}</p>
    : <p className="notice success" role="status"><Check size={17} /> {feedback.message}</p>;
}

function BackupContents({ workspace }) {
  const { imports, transactionHistory, parsers, merchants, categories, tags, helpers, pendingImport } = workspace;
  const pending = pendingImport?.statements.length ?? 0;
  const transactions = transactionHistory.filter(({ deleted }) => !deleted).length;
  const contents = [
    [imports.length, countLabel(imports.length, "saved statement")],
    [transactions, countLabel(transactions, "transaction")],
    [parsers.length, countLabel(parsers.length, "parser")],
    [merchants.length, countLabel(merchants.length, "merchant")],
    [categories.length, `${categories.length} ${categories.length === 1 ? "category" : "categories"}`],
    [tags.length, countLabel(tags.length, "tag")],
    [helpers.length, countLabel(helpers.length, "helper record")],
    [pending, countLabel(pending, "pending statement")],
  ].filter(([count]) => count > 0);
  if (!contents.length) return <p className="field-hint">Nothing saved yet.</p>;
  return (
    <ul className="backup-contents">
      {contents.map(([, label]) => <li className="summary-item" key={label}>{label}</li>)}
    </ul>
  );
}

function SaveBackup({ workspace }) {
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
          <p>Keep a copy safe, or use it to move Ledger to another browser.</p>
        </div>
      </div>
      <div className="backup-body">
        <div className="backup-file">
          <Mascot pose={feedback?.message ? "guarding" : "saving"} />
          <div className="file-details">
            <strong>Ledger backup</strong>
            <span>One file with everything Ledger keeps in this browser.</span>
          </div>
          <button className="button primary" type="button" onClick={download}>
            <Download size={16} aria-hidden="true" /> Download backup
          </button>
        </div>
        <BackupFeedback feedback={feedback} />
        <div className="backup-preview">
          <div>
            <strong>What will be saved</strong>
            <BackupContents workspace={workspace} />
          </div>
        </div>
        <div className="helper-upload-note">
          <LockKeyhole size={15} aria-hidden="true" />
          <p>Ledger creates the backup on this device. It contains financial data, so keep it private. Original PDFs are not stored by Ledger.</p>
        </div>
      </div>
    </section>
  );
}

function RestoreBackup({ onRestore }) {
  const input = useRef(null);
  const [reading, setReading] = useState(false);
  const [preview, setPreview] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const { dragging, dropProps } = useFileDrop({ disabled: reading, onFiles: dropFiles });

  function dropFiles(files) {
    if (files.length > 1) {
      setPreview(null);
      setFeedback({ error: "Choose one backup file at a time." });
    } else selectFile(files[0]);
  }

  async function selectFile(file) {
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
          <p>Choose a file, check what’s inside, then restore it.</p>
        </div>
      </div>
      <div className="backup-body">
        <div className={`backup-file${dragging ? " dragging" : ""}${preview ? " has-file" : ""}`} {...dropProps}>
          <Mascot pose={feedback?.message ? "happy" : "restoring"} />
          <div className="file-details">
            <strong>
              {preview?.name ?? (
                <>
                  <span className="drop-desktop-label">Drop your backup file here</span>
                  <span className="drop-touch-label">Choose your backup file</span>
                </>
              )}
            </strong>
            <span>{preview ? `Saved on ${new Date(preview.exportedAt).toLocaleString()}` : "Its name starts with ledger-backup"}</span>
          </div>
          <button className={`button ${preview ? "text" : "primary"}`} type="button" disabled={reading} onClick={() => input.current?.click()}>
            {!preview && <FileUp size={16} aria-hidden="true" />} {reading ? "Reading backup…" : preview ? "Choose another file" : "Choose backup file"}
          </button>
        </div>
        <input ref={input} type="file" hidden aria-label="Ledger backup file" accept=".json,application/json"
          disabled={reading} onChange={(event) => {
            selectFile(event.currentTarget.files[0]);
            event.currentTarget.value = "";
          }} />
        {preview && (
          <div className="backup-preview backup-ready">
            <div role="status">
              <strong>Backup ready to restore</strong>
              <BackupContents workspace={preview.workspace} />
              <p className="field-hint">Restoring replaces everything currently in this browser.</p>
            </div>
            <button className="button primary" type="button" onClick={() => setConfirming(true)}>
              Restore workspace <ArrowRight size={17} aria-hidden="true" />
            </button>
          </div>
        )}
        <BackupFeedback feedback={feedback} />
        <div className="helper-upload-note">
          <LockKeyhole size={15} aria-hidden="true" />
          <p>Only restore backups you trust. They can include custom parser code. To keep what’s here now, <a className="text-link" href="#export-workspace">save a backup</a> first.</p>
        </div>
      </div>
      {confirming && <ConfirmDelete title="Replace this workspace?" action="Replace workspace"
        description="Restoring replaces all workspace data in this browser with the selected backup. Save a backup of your current workspace first if you want to keep it."
        onConfirm={restore} onClose={() => setConfirming(false)} />}
    </section>
  );
}

const tabs = [
  { href: "#export-workspace", label: "Save a backup", Icon: Download, restore: false },
  { href: "#import-workspace", label: "Restore a backup", Icon: FileUp, restore: true },
];

export default function Backups({ workspace, restoring, onRestore }) {
  return (
    <>
      <nav className="page-tabs" aria-label="Backup options">
        {tabs.map(({ href, label, Icon, restore }) => (
          <a key={href} href={href} aria-current={restore === restoring ? "page" : undefined}>
            <Icon size={17} aria-hidden="true" /> {label}
          </a>
        ))}
      </nav>
      {restoring ? <RestoreBackup onRestore={onRestore} /> : <SaveBackup workspace={workspace} />}
    </>
  );
}
