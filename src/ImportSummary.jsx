import { CircleCheck, ExternalLink, ListChecks, Sparkles } from "lucide-react";
import { getHistoryRows } from "./statementHistory.js";
import { getReviewState } from "./Transactions.jsx";
import { countLabel, encodeTransactionIds } from "./transactionData.js";

const parsed = (row) => row.outcome !== "update";
const newRow = (row) => row.outcome === "new" && !row.merchantBlocker;
const affected = (row) => newRow(row) || row.outcome === "restored" || Boolean(row.enrichmentStatus);
const groupIcons = { statements: ListChecks, review: CircleCheck, enrichment: Sparkles };

export function reviewSummary(rows, issueCount, hasEnrichment) {
  const groups = [
    {
      id: "statements",
      title: "Statement rows",
      items: [
        ["parsed", "Parsed", parsed],
        ["new", "New", newRow],
        ["restored", "To restore", (row) => row.outcome === "restored"],
        ["duplicates", "Duplicates", (row) => row.outcome === "duplicate"],
        ["excluded", "Excluded rows", (row) => row.excluded],
        ["statement-conflicts", "Statement conflicts", (row) => row.outcome === "conflict" || row.merchantBlocker === "alias-conflict"],
        ["fuzzy", "Fuzzy merchant matches", (row) => row.merchantBlocker === "fuzzy"],
      ],
    },
    {
      id: "review",
      title: "Review status",
      items: [
        ["normal", "No warnings", (row) => getReviewState(row) === "normal"],
        ["warnings", "Non-blocking warnings", (row) => getReviewState(row) === "warning"],
        ["errors", "Red conflict rows", (row) => getReviewState(row) === "conflict"],
        ["assumed-time", "Assumed time", (row) => !row.excluded && row.timeSource === "assumed"],
        ["unenriched", "Affected rows not enriched", (row) => affected(row) && !row.enriched],
        ["issues", "Statement read issues", () => false, issueCount],
      ],
    },
  ];
  if (hasEnrichment) {
    groups.unshift({
      id: "enrichment",
      title: "Enrichment results",
      items: [
        ["matched", "Timestamps matched", (row) => row.enrichmentStatus === "enriched"],
        ["unmatched", "Without a match", (row) => row.enrichmentStatus === "unmatched"],
        ["helper-conflicts", "Helper conflicts", (row) => row.enrichmentStatus === "conflict"],
      ],
    });
  }
  return groups.map(({ id, title, items }) => ({
    id, title, items: items.map(([id, label, match, count]) => ({
      id, label, match, count: count ?? rows.filter(match).length,
    })),
  }));
}

export function ReviewSummary({ groups, batch, enrichmentId }) {
  return (
    <div className="import-summary" aria-label="Import summary" role="group">
      {groups.map(({ id: groupId, title, items }) => {
        const Icon = groupIcons[groupId];
        return (
          <div className="summary-group" data-summary-group={groupId} key={groupId}>
            <h3><Icon size={16} aria-hidden="true" /> {title}</h3>
            <div className="summary-items">
              {items.map(({ id, label, count }) => {
                const text = `${label}: ${count}`;
                const params = new URLSearchParams({ review: id, batch });
                if (groupId === "enrichment" && enrichmentId) params.set("run", enrichmentId);
                return count ? (
                  <a key={id} className="summary-item" data-result={id} href={`#import?${params}`}
                    target="_blank" rel="noopener" aria-label={`${text}: Open in new tab`}>
                    <span>{label}: <strong>{count}</strong></span> <ExternalLink size={13} aria-hidden="true" />
                  </a>
                ) : <span key={id} className="summary-item">{text}</span>;
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function SavedImportSummary({ result }) {
  const { rows, enrichmentRows, workspace } = result;
  const history = new Map(getHistoryRows(workspace).map((record) => [record.id, record]));
  const reviewed = [...rows, ...enrichmentRows];
  const unenriched = new Map();
  for (const row of reviewed) {
    if (affected(row) && history.get(row.transactionId)?.enriched === false) unenriched.set(row.transactionId, row);
  }
  const groups = [
    ["New transactions", rows.filter(newRow)],
    ["Restored transactions", rows.filter(({ outcome }) => outcome === "restored")],
    ["Duplicate rows", rows.filter(({ outcome }) => outcome === "duplicate")],
    ["Timestamps matched", reviewed.filter(({ enrichmentStatus }) => enrichmentStatus === "enriched")],
    ["Without a match", reviewed.filter(({ enrichmentStatus }) => enrichmentStatus === "unmatched")],
    ["Still not enriched", [...unenriched.values()]],
  ];
  return (
    <div className="saved-import-summary" aria-label="Saved import summary" role="group">
      {groups.filter(([, items]) => items.length > 0).map(([label, items]) => {
        const byDirection = { debit: new Set(), credit: new Set() };
        for (const { transactionId } of items) {
          const transaction = history.get(transactionId);
          if (transaction) byDirection[transaction.direction].add(transactionId);
        }
        return (
          <div className="summary-group" key={label}>
            <strong>{label}: {items.length}</strong>
            <div className="summary-items">
              {Object.entries(byDirection).filter(([, ids]) => ids.size > 0).map(([direction, ids]) => {
                const credit = direction === "credit";
                const params = new URLSearchParams({ selection: encodeTransactionIds(ids), result: label.toLowerCase(), dates: "all" });
                const text = countLabel(ids.size, credit ? "credit" : "expense");
                return (
                  <a key={direction} className="summary-item" href={`#${credit ? "credits" : "expenses"}?${params}`}
                    target="_blank" rel="noopener" aria-label={`${label} – ${text}: Open in new tab`}>
                    {text} <ExternalLink size={13} aria-hidden="true" />
                  </a>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
