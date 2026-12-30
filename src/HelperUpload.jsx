import { useEffect, useRef, useState } from "react";
import { Check, CircleAlert, Download, FileUp, LockKeyhole } from "lucide-react";
import { normalizeHelperRecords, SAMPLE_HELPER_ROWS } from "./helperData.js";
import HelperReview from "./HelperReview.jsx";
import Mascot from "./Mascot.jsx";
import { countLabel } from "./transactionData.js";
import { useFileDrop } from "./useFileDrop.js";
import { importHelperData } from "./workspace.js";

const maxBytes = 25 * 1024 * 1024;
const sample = `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(SAMPLE_HELPER_ROWS, null, 2))}`;

export default function HelperUpload({ helpers, chooseButtonRef, params, onSave }) {
  const fileInput = useRef(null);
  const result = useRef(null);
  const [review, setReview] = useState(null);
  const [reading, setReading] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const { dragging, dropProps } = useFileDrop({ disabled: reading, onFiles: dropFiles });
  const savedHelpersParams = new URLSearchParams(params);
  savedHelpersParams.set("section", "helpers");

  useEffect(() => {
    if (feedback?.message) result.current?.focus({ preventScroll: true });
  }, [feedback]);

  function dropFiles(files) {
    if (files.length > 1) setFeedback({ error: "Choose one helper file at a time." });
    else selectFile(files[0]);
  }

  async function selectFile(file) {
    if (!file || reading) return;
    setReading(true);
    setFeedback(null);
    try {
      if (!/\.json$/i.test(file.name)) throw new Error("Choose a .json file.");
      if (file.size > maxBytes) throw new Error("Choose a JSON file that is 25 MB or smaller.");
      const text = await file.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error("This file could not be read as JSON.");
      }
      setReview({ data, file: file.name, records: normalizeHelperRecords(data, file.name) });
    } catch (error) {
      setFeedback({ error: error.message });
    } finally {
      setReading(false);
    }
  }

  return (
    <section className="card helper-upload" aria-labelledby="helper-upload-title">
      <div className="card-heading">
        <span className="heading-icon pink"><FileUp size={21} /></span>
        <div>
          <h2 id="helper-upload-title">Import helper data</h2>
          <p>Match transaction times using a helper JSON file.</p>
        </div>
      </div>
      <div className="helper-upload-body">
        <div className={`helper-file${dragging ? " dragging" : ""}`} {...dropProps}>
          <div className="helper-file-info">
            <Mascot pose={review || feedback?.message ? "happy" : "timing"} />
            <div className="file-details">
              <strong>
                <span className="drop-desktop-label">Drop your helper JSON here</span>
                <span className="drop-touch-label">Select a helper JSON</span>
              </strong>
              <span>JSON only · Up to 25 MB</span>
            </div>
          </div>
          <div className="helper-file-actions">
            <a className="button secondary" href={sample} download="helper-sample.json">
              <Download size={16} aria-hidden="true" /> Download sample
            </a>
            <button ref={chooseButtonRef} className="button primary" type="button"
              disabled={reading} onClick={() => fileInput.current?.click()}>
              {reading ? "Validating…" : "Choose JSON"}
            </button>
          </div>
        </div>
        <input ref={fileInput} type="file" hidden aria-label="Helper JSON file" accept=".json,application/json"
          disabled={reading} onChange={(event) => {
            selectFile(event.currentTarget.files[0]);
            event.currentTarget.value = "";
          }} />
        {feedback?.error && <p className="notice error" role="alert"><CircleAlert size={17} /> {feedback.error}</p>}
        {feedback?.message && (
          <p className="notice success" role="status" ref={result} tabIndex={-1}><Check size={17} /> {feedback.message}</p>
        )}
        <div className="helper-upload-note">
          <LockKeyhole size={15} aria-hidden="true" />
          <p>{countLabel(helpers.length, "helper record")} saved in this browser. Helper imports never create transactions.</p>
          <a id="view-saved-helpers" className="text-link" href={`#local-data?${savedHelpersParams}`}>View saved helpers</a>
        </div>
      </div>
      {review && (
        <HelperReview file={review.file} records={review.records} onClose={() => setReview(null)} onAdd={async () => {
          const saved = await importHelperData(review.data, review.file);
          onSave(saved.workspace);
          setFeedback({
            message: `Added ${countLabel(saved.retained, "helper record")}. Ignored ${countLabel(saved.duplicates, "duplicate")}.`,
          });
        }} />
      )}
    </section>
  );
}
