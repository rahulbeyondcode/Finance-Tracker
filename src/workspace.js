import { reviewImport } from "./enrichment.js";
import { normalizeHelperRecords, retainHelperRecords } from "./helperData.js";
import { merchantDraft, uniqueAliases } from "./merchantData.js";
import { replaceFilterMerchants } from "./savedFilters.js";
import { getHistoryRows, getIncludedStatementRows, getPendingStatements, previewRowKey, reviewStatementImports } from "./statementHistory.js";
import { getMerchantKey, UNASSIGNED_MERCHANT } from "./transactionData.js";
import { NEW_MERCHANT, editTransactionDetails } from "./transactionEdit.js";

export const STORAGE_KEY = "ledger-workspace-v2";

export const EMPTY_WORKSPACE = { parsers: [], imports: [], transactionHistory: [], merchants: [], categories: [], tags: [], helpers: [] };

export function readWorkspaceSnapshot() {
  return localStorage.getItem(STORAGE_KEY);
}

function parseWorkspace(saved) {
  const workspace = JSON.parse(saved);
  if (!Object.keys(EMPTY_WORKSPACE).every((key) => Array.isArray(workspace?.[key]))) {
    throw new Error("Invalid workspace data");
  }
  if (workspace.pendingImport && (
    typeof workspace.pendingImport.revision !== "string" ||
    !Array.isArray(workspace.pendingImport.statements)
  )) {
    throw new Error("Invalid pending import data");
  }
  return workspace.parserTagVersion === 1 ? workspace : migrateParserTags(workspace);
}

export function loadWorkspace() {
  try {
    const saved = readWorkspaceSnapshot();
    return saved === null ? { ...EMPTY_WORKSPACE, parserTagVersion: 1 } : parseWorkspace(saved);
  } catch {
    throw new Error("Saved workspace data could not be read from this browser.");
  }
}

export function normalizeParserName(name) {
  const normalized = name.normalize("NFKC").trim();
  if (!normalized || normalized.length > 60) {
    throw new Error("Enter a parser name between 1 and 60 characters.");
  }
  return normalized;
}

function withWorkspaceLock(commit) {
  return navigator.locks ? navigator.locks.request(STORAGE_KEY, commit) : commit();
}

function writeWorkspace(workspace, failureMessage) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
  } catch {
    throw new Error(failureMessage);
  }
}

function updateWorkspace(update, failureMessage) {
  return withWorkspaceLock(() => {
    const workspace = loadWorkspace();
    const result = update(workspace);
    if (result.workspace !== workspace) writeWorkspace(result.workspace, failureMessage);
    return result;
  });
}

export function replaceWorkspace(workspace, previousSnapshot) {
  return withWorkspaceLock(() => {
    if (readWorkspaceSnapshot() !== previousSnapshot) {
      throw new Error("This workspace changed after you chose the backup. Cancel and choose the backup again.");
    }
    writeWorkspace(workspace, "The backup could not be restored. Browser storage may be disabled or full.");
    return workspace;
  });
}

// Stores the cloud copy exactly as it was saved, so both copies can be compared later.
export function replaceWorkspaceSnapshot(text, previousSnapshot) {
  return withWorkspaceLock(() => {
    let workspace;
    try {
      workspace = parseWorkspace(text);
    } catch {
      throw new Error("The cloud copy could not be read. Nothing on this device was changed.");
    }
    if (readWorkspaceSnapshot() !== previousSnapshot) {
      throw new Error("Ledger changed while the cloud copy was loading. Try again.");
    }
    try {
      localStorage.setItem(STORAGE_KEY, text);
    } catch {
      throw new Error("The cloud copy could not be saved. Browser storage may be disabled or full.");
    }
    return workspace;
  });
}

function sameParser(a, b) {
  return a && b && a.id === b.id && a.name === b.name && a.code === b.code &&
    JSON.stringify(a.tagIds ?? []) === JSON.stringify(b.tagIds ?? []);
}

export async function saveCustomParser(name, code, original, selection) {
  return updateWorkspace((workspace) => {
    const normalized = normalizeParserName(name);
    const nameKey = normalized.toLowerCase();
    const current = original && workspace.parsers.find(({ id }) => id === original.id);
    if (original && !sameParser(current, original)) {
      throw new Error("This parser changed in another tab. Reopen the editor to see the latest version.");
    }
    if (workspace.parsers.some((parser) =>
      parser.id !== original?.id && parser.name.normalize("NFKC").trim().toLowerCase() === nameKey
    )) {
      throw new Error("That parser name is already in use.");
    }
    const tagIds = [...new Set(selection?.tagIds ?? current?.tagIds ?? [])];
    const tags = [...workspace.tags];
    const pendingTags = workspace.pendingImport?.labels?.tags ?? [];
    if (!tagIds.length) {
      if (original) throw new Error("Keep at least one tag on the parser.");
      tagIds.push(getOrCreateParserTag(normalized, tags, pendingTags).id);
    }
    for (const draft of selection?.newLabels.tags ?? []) {
      if (tagIds.includes(draft.id)) tags.push(buildLabel("tags", draft, [...tags, ...pendingTags]));
    }
    if (tagIds.some((id) => !tags.some((tag) => tag.id === id))) {
      throw new Error("A selected tag is no longer available. Reopen the editor and choose again.");
    }
    const parser = { id: original?.id ?? crypto.randomUUID(), name: normalized, code, tagIds };
    const parsers = original
      ? workspace.parsers.map((entry) => entry.id === parser.id ? parser : entry)
      : [...workspace.parsers, parser];
    return { workspace: withCommittedParserTags(workspace, parsers, tags), parser };
  }, "The parser could not be saved. Browser storage may be disabled or full.");
}

export async function deleteParser(original) {
  return updateWorkspace((workspace) => {
    if (!sameParser(workspace.parsers.find(({ id }) => id === original.id), original)) {
      throw new Error("This parser changed. Open its latest details before deleting it.");
    }
    return { workspace: { ...workspace, parsers: workspace.parsers.filter(({ id }) => id !== original.id) } };
  }, "The parser could not be deleted.");
}

// Newest first, so the passwords most likely to work are tried first.
export async function saveStatementPassword(password) {
  return updateWorkspace((workspace) => {
    const saved = workspace.statementPasswords ?? [];
    if (saved.includes(password)) return { workspace };
    return { workspace: { ...workspace, statementPasswords: [password, ...saved] } };
  }, "The password could not be saved. Browser storage may be disabled or full.");
}

export async function importHelperData(data, file) {
  return updateWorkspace((workspace) => {
    if (!/\.json$/i.test(file)) throw new Error("Choose a .json file.");
    const records = normalizeHelperRecords(data, file);
    const retained = retainHelperRecords(workspace.helpers, records);
    const updated = retained.length ? { ...workspace, helpers: [...workspace.helpers, ...retained] } : workspace;
    return { workspace: updated, retained: retained.length, duplicates: records.length - retained.length };
  }, "The helper data could not be retained. Browser storage may be disabled or full.");
}

export async function deleteHelpers(ids) {
  return updateWorkspace((workspace) => {
    const selected = new Set(ids);
    const helpers = workspace.helpers.filter(({ id }) => !selected.has(id));
    const deleted = workspace.helpers.length - helpers.length;
    if (!deleted) return { workspace, deleted };

    function removeLinks(record) {
      if (!record.helperIds?.some((id) => selected.has(id))) return record;
      return { ...record, helperIds: record.helperIds.filter((id) => !selected.has(id)) };
    }

    const updated = refreshPendingReview(workspace);
    const pending = updated.pendingImport;
    if (pending?.edits) pending.edits = pending.edits.map(removeLinks);
    if (pending?.enrichment) {
      const { helperCount, decisions } = pending.enrichment;
      const count = workspace.helpers.slice(0, helperCount).filter(({ id }) => !selected.has(id)).length;
      if (count) {
        pending.enrichment = {
          ...pending.enrichment, helperCount: count,
          decisions: Object.fromEntries(Object.entries(decisions ?? {}).filter(([, id]) => !selected.has(id))),
        };
      } else {
        delete pending.enrichment;
      }
    }
    return {
      workspace: { ...updated, helpers, transactionHistory: workspace.transactionHistory.map(removeLinks) },
      deleted,
    };
  }, "The selected helper records could not be deleted.");
}

export async function stageStatement({ parser, statement, rowTagNames, statementTagNames }, replaceId) {
  return updateWorkspace((workspace) => {
    const pending = workspace.pendingImport;
    const staged = pending?.statements ?? [];
    const matchingPreview = staged.find(({ fingerprint }) => fingerprint === statement.fingerprint);
    if (matchingPreview && !replaceId) return { workspace, alreadyPending: true };
    const archived = workspace.imports.find(({ fingerprint }) => fingerprint === statement.fingerprint);
    if (!archived && !sameParser(workspace.parsers.find(({ id }) => id === parser?.id), parser)) {
      throw new Error("This parser or saved statement changed while reading the PDF. Preview the PDF again.");
    }
    const labels = [];
    let entry;
    if (archived) {
      entry = { id: archived.id, fingerprint: archived.fingerprint, replay: true };
    } else {
      const defaultTags = uniqueAliases(statementTagNames ?? []);
      if (!defaultTags.length) {
        throw new Error("Choose at least one tag for this statement.");
      }
      if (rowTagNames?.length !== statement.transactions.length) {
        throw new Error("Every transaction needs at least one tag.");
      }
      const { tags } = getReviewTaxonomy(workspace);
      const byName = new Map(tags.map((tag) => [getMerchantKey(tag.name), tag]));
      function resolveTag(name) {
        const key = getMerchantKey(name);
        let tag = byName.get(key);
        if (!tag) {
          tag = buildLabel("tags", { name, color: DEFAULT_TAG_COLOR }, [...tags, ...labels]);
          labels.push(tag);
          byName.set(key, tag);
        }
        return tag.id;
      }
      const defaultTagIds = new Set(defaultTags.map(resolveTag));
      const rowTags = rowTagNames.map((names) => {
        const [accountTag, ...additionalTags] = uniqueAliases(names);
        if (!accountTag) throw new Error("Every transaction needs at least one tag.");
        const tagIds = additionalTags.map(resolveTag).filter((id) => !defaultTagIds.has(id));
        return { accountTag, tagIds };
      });
      entry = {
        ...statement, rowTags, id: crypto.randomUUID(), parserId: parser.id, sourceParserName: parser.name,
        defaultTagIds: [...defaultTagIds],
      };
    }
    let statements;
    if (replaceId) {
      if (matchingPreview?.id !== replaceId) {
        throw new Error("This preview changed in another tab. Preview the PDF again to choose a parser.");
      }
      statements = staged.map((item) => item.id === replaceId ? entry : item);
    } else {
      statements = [...staged, entry];
    }

    const pendingImport = {
      ...pending,
      batchId: pending?.batchId ?? staged[0]?.id ?? crypto.randomUUID(),
      revision: crypto.randomUUID(),
      statements,
    };
    if (replaceId && pendingImport.excludedRowKeys) {
      pendingImport.excludedRowKeys = pendingImport.excludedRowKeys.filter((key) => !key.startsWith(`${replaceId}:`));
    }
    if (labels.length) {
      pendingImport.labels = {
        categories: pending?.labels?.categories ?? [],
        tags: [...(pending?.labels?.tags ?? []), ...labels],
      };
    }
    return { workspace: { ...workspace, pendingImport }, statementId: entry.id };
  }, "The preview could not be saved. Browser storage may be disabled or full.");
}

function readPendingImport(workspace, revision) {
  const { pendingImport } = workspace;
  if (!pendingImport?.statements.length || pendingImport.revision !== revision) {
    throw new Error("The pending import changed in another tab. Review the latest preview and try again.");
  }
  return pendingImport;
}

export async function rejectImport(revision) {
  return updateWorkspace((workspace) => {
    readPendingImport(workspace, revision);
    const { pendingImport, ...committed } = workspace;
    return { workspace: committed };
  }, "The pending import could not be rejected. Browser storage may be disabled.");
}

export async function setPreviewRowExcluded(revision, key, exclude) {
  return updateWorkspace((workspace) => {
    const pending = readPendingImport(workspace, revision);
    const { rows, enrichmentRows } = reviewImport(workspace);
    if (![...rows, ...enrichmentRows].some((row) => previewRowKey(row) === key)) {
      throw new Error("This row is no longer in the review.");
    }
    const excluded = new Set(pending.excludedRowKeys);
    if (exclude) excluded.add(key);
    else excluded.delete(key);
    const pendingImport = { ...pending, revision: crypto.randomUUID(), excludedRowKeys: [...excluded] };
    if (!excluded.size) delete pendingImport.excludedRowKeys;
    return { workspace: { ...workspace, pendingImport } };
  }, "The row selection could not be saved. Browser storage may be disabled or full.");
}

export async function resolveStatementConflict(revision, sourceId, decision) {
  return updateWorkspace((workspace) => {
    const pending = readPendingImport(workspace, revision);
    const { rows } = reviewStatementImports(workspace);
    const row = rows.find(({ source }) => source.id === sourceId);
    if (row?.outcome !== "conflict" || (
      decision !== "separate" && !row.candidates.some(({ transactionId }) => transactionId === decision)
    )) {
      throw new Error("This match is no longer available. Review the latest preview and choose again.");
    }
    const pendingImport = {
      ...pending,
      revision: crypto.randomUUID(),
      decisions: { ...pending.decisions, [sourceId]: decision },
    };
    return { workspace: { ...workspace, pendingImport } };
  }, "The resolution could not be saved. Browser storage may be disabled or full.");
}

export async function resolveMerchantMatch(revision, sourceId, decision) {
  return updateWorkspace((workspace) => {
    const pending = readPendingImport(workspace, revision);
    const { rows } = reviewStatementImports(workspace);
    const row = rows.find(({ source }) => source.id === sourceId);
    const allowed = row?.merchantBlocker === "alias-conflict"
      ? row.merchantCandidates.includes(decision)
      : decision === "new" || workspace.merchants.some(({ id }) => id === decision);
    if (!row?.merchantBlocker || !allowed) {
      throw new Error("This merchant match changed. Review the latest preview and choose again.");
    }
    const pendingImport = {
      ...pending,
      revision: crypto.randomUUID(),
      merchantDecisions: { ...pending.merchantDecisions, [sourceId]: decision },
    };
    return { workspace: { ...workspace, pendingImport } };
  }, "The merchant decision could not be saved.");
}

export async function enrichImport(revision) {
  return updateWorkspace((workspace) => {
    const pending = readPendingImport(workspace, revision);
    if (!workspace.helpers.length) throw new Error("Import helper data before enriching transactions.");
    const pendingImport = {
      ...pending,
      revision: crypto.randomUUID(),
      enrichment: { id: crypto.randomUUID(), decisions: pending.enrichment?.decisions, helperCount: workspace.helpers.length },
    };
    return { workspace: { ...workspace, pendingImport } };
  }, "The enrichment review could not be saved.");
}

export async function resolveHelperMatch(revision, transactionId, decision) {
  return updateWorkspace((workspace) => {
    const pending = readPendingImport(workspace, revision);
    const { rows, enrichmentRows } = reviewImport(workspace);
    const row = [...rows, ...enrichmentRows].find((item) =>
      item.transactionId === transactionId && item.enrichmentStatus === "conflict",
    );
    if (!row || (decision !== "skip" && !row.helperCandidates.some(({ id }) => id === decision))) {
      throw new Error("The helper match changed. Review the latest preview and choose again.");
    }
    const pendingImport = {
      ...pending,
      revision: crypto.randomUUID(),
      enrichment: { ...pending.enrichment, decisions: { ...pending.enrichment.decisions, [transactionId]: decision } },
    };
    return { workspace: { ...workspace, pendingImport } };
  }, "The helper decision could not be saved.");
}

export async function saveImport(revision) {
  return updateWorkspace((workspace) => {
    readPendingImport(workspace, revision);
    const { pendingImport, ...committed } = workspace;
    const { rows, enrichmentRows, transactionHistory, merchants } = reviewImport(workspace);
    if (rows.some(({ outcome, merchantBlocker }) => outcome === "conflict" || merchantBlocker)) {
      throw new Error("Resolve all statement conflicts and merchant matches before saving.");
    }
    if ([...rows, ...enrichmentRows].some(({ enrichmentStatus }) => enrichmentStatus === "conflict")) {
      throw new Error("Resolve all helper matches before saving.");
    }
    const importedAt = new Date().toISOString();
    const archived = new Set(workspace.imports.map(({ fingerprint }) => fingerprint));
    const excluded = new Set(pendingImport.excludedRowKeys);
    const imports = getPendingStatements(workspace).filter(({ fingerprint }) => !archived.has(fingerprint)).flatMap(({ issues, ...statement }) => {
      if (issues.length || !statement.transactions.length) {
        throw new Error("Only complete statements can be saved.");
      }
      // Keep source positions stable for saved transactions and skip the same rows on replay.
      const excludedRowIndexes = new Set(statement.excludedRowIndexes);
      for (const { index } of getIncludedStatementRows(statement)) {
        if (excluded.has(`${statement.id}:${index}`)) excludedRowIndexes.add(index);
      }
      if (excludedRowIndexes.size === statement.transactions.length) return [];
      const decisions = Object.fromEntries(Object.entries(pendingImport.decisions ?? {})
        .filter(([sourceId]) => sourceId.startsWith(`${statement.id}:`) && !excluded.has(sourceId)));
      const merchantDecisions = Object.fromEntries(Object.entries(pendingImport.merchantDecisions ?? {})
        .filter(([sourceId]) => sourceId.startsWith(`${statement.id}:`) && !excluded.has(sourceId)));
      return [{
        ...statement, importedAt,
        ...(excludedRowIndexes.size && { excludedRowIndexes: [...excludedRowIndexes] }),
        ...(Object.keys(decisions).length && { reconciliationDecisions: decisions }),
        ...(Object.keys(merchantDecisions).length && { merchantDecisions }),
      }];
    }).reverse();

    const taxonomy = pendingImport.labels
      ? labelsForSave(workspace, { categoryId: "", tagIds: [], newLabels: pendingImport.labels })
      : {};
    return {
      workspace: { ...committed, ...taxonomy, merchants, transactionHistory, imports: [...imports, ...workspace.imports] },
      rows, enrichmentRows,
    };
  }, "The import could not be saved. Browser storage may be disabled or full.");
}

export async function deleteAllStatements() {
  return updateWorkspace((workspace) => {
    const updated = refreshPendingReview(workspace);
    // A replay in the open review must still have its source if the archive is cleared before saving it.
    if (updated.pendingImport) updated.pendingImport.statements = getPendingStatements(workspace);
    return { workspace: { ...updated, imports: [], transactionHistory: [] } };
  }, "The statements could not be deleted. Browser storage may be disabled or full.");
}

export async function deleteStatement(id) {
  return updateWorkspace((workspace) => {
    const imports = workspace.imports.filter((statement) => statement.id !== id);
    if (imports.length === workspace.imports.length) return { workspace };
    const prefix = `${id}:`;
    const transactionHistory = workspace.transactionHistory.flatMap((transaction) => {
      const sourceIds = transaction.sourceIds.filter((sourceId) => !sourceId.startsWith(prefix));
      if (!sourceIds.length) return [];
      return sourceIds.length === transaction.sourceIds.length ? [transaction] : [{ ...transaction, sourceIds }];
    });

    const updated = refreshPendingReview(workspace);
    const pending = updated.pendingImport;
    if (pending) {
      const removed = new Set(workspace.transactionHistory.map((transaction) => transaction.id));
      for (const transaction of transactionHistory) removed.delete(transaction.id);
      const keepSource = (sourceId) => !sourceId.startsWith(prefix);
      pending.statements = pending.statements.filter((statement) => statement.id !== id);
      if (pending.decisions) pending.decisions = Object.fromEntries(
        Object.entries(pending.decisions).filter(([sourceId, target]) => keepSource(sourceId) && !removed.has(target)),
      );
      if (pending.merchantDecisions) pending.merchantDecisions = Object.fromEntries(
        Object.entries(pending.merchantDecisions).filter(([sourceId]) => keepSource(sourceId)),
      );
      if (pending.edits) pending.edits = pending.edits.filter(({ key }) =>
        keepSource(key) && !removed.has(key.replace(/^enrichment:/, "")),
      );
      if (pending.excludedRowKeys) pending.excludedRowKeys = pending.excludedRowKeys.filter((key) =>
        keepSource(key) && !removed.has(key.replace(/^enrichment:/, "")),
      );
      if (pending.enrichment?.decisions) pending.enrichment = {
        ...pending.enrichment,
        decisions: Object.fromEntries(Object.entries(pending.enrichment.decisions).filter(([target]) => !removed.has(target))),
      };
      if (!pending.statements.length) delete updated.pendingImport;
    }
    return { workspace: { ...updated, imports, transactionHistory } };
  }, "The selected statement could not be deleted.");
}

export async function hideExpenses(keys) {
  return updateWorkspace((workspace) => {
    const selected = new Set(keys);
    const transactionHistory = workspace.transactionHistory.map((transaction) =>
      selected.has(transaction.id) ? { ...transaction, deleted: true } : transaction,
    );
    return { workspace: { ...refreshPendingReview(workspace), transactionHistory } };
  }, "The selected expenses could not be deleted. Browser storage may be disabled or full.");
}

// Adds or removes one ID in a list that decides what Analytics counts. Transactions do not change.
export async function saveAnalyticsSettings(field, id, add) {
  return updateWorkspace((workspace) => {
    const others = (workspace.analytics?.[field] ?? []).filter((entry) => entry !== id);
    return { workspace: { ...workspace, analytics: { ...workspace.analytics, [field]: add ? [...others, id] : others } } };
  }, "This choice could not be saved. Browser storage may be disabled or full.");
}

export const filterNameKey = (name) => name.normalize("NFKC").trim().toLowerCase();

// Saved filters are shared by Expenses and Credits. `replaceId` is the filter the user agreed to replace.
export async function saveFilter(name, { search, params, dates }, replaceId) {
  return updateWorkspace((workspace) => {
    const normalized = name.normalize("NFKC").trim();
    if (!normalized || normalized.length > 60) throw new Error("Enter a filter name between 1 and 60 characters.");
    const saved = workspace.savedFilters ?? [];
    const existing = saved.find((filter) => filterNameKey(filter.name) === filterNameKey(normalized));
    if (existing && existing.id !== replaceId) throw new Error("That filter name is already in use.");
    const filter = { id: existing?.id ?? crypto.randomUUID(), name: normalized, search, params, dates };
    const savedFilters = existing ? saved.map((entry) => entry === existing ? filter : entry) : [...saved, filter];
    return { workspace: { ...workspace, savedFilters } };
  }, "The filter could not be saved. Browser storage may be disabled or full.");
}

export async function deleteSavedFilter(id) {
  return updateWorkspace((workspace) => ({
    workspace: { ...workspace, savedFilters: (workspace.savedFilters ?? []).filter((filter) => filter.id !== id) },
  }), "The filter could not be deleted. Browser storage may be disabled or full.");
}

export async function setTransactionEnriched(keys, enriched) {
  return updateWorkspace((workspace) => {
    const selected = new Set(keys);
    let changed = 0;
    const transactionHistory = workspace.transactionHistory.map((record) => {
      if (!selected.has(record.id) || record.deleted || record.enriched === enriched) return record;
      changed += 1;
      return { ...record, enriched };
    });
    return changed
      ? { workspace: { ...refreshPendingReview(workspace), transactionHistory }, changed }
      : { workspace, changed };
  }, "The enrichment status could not be saved.");
}

function refreshPendingReview(workspace) {
  return workspace.pendingImport
    ? { ...workspace, pendingImport: { ...workspace.pendingImport, revision: crypto.randomUUID() } }
    : workspace;
}

export const DEFAULT_TAG_COLOR = "#6043cd";

function labelNameKey(name) {
  return name.normalize("NFKC").toLowerCase();
}

function getOrCreateParserTag(name, tags, pendingTags, id) {
  const matchesName = (tag) => labelNameKey(tag.name) === labelNameKey(name);
  const existing = tags.find(matchesName);
  if (existing) return existing;
  const tag = pendingTags.find(matchesName) ?? buildLabel("tags", { id, name, color: DEFAULT_TAG_COLOR }, tags);
  tags.push(tag);
  return tag;
}

function withCommittedParserTags(workspace, parsers, tags) {
  const updated = { ...workspace, parsers, tags };
  if (updated.pendingImport?.labels) {
    const { pendingImport } = updated;
    const savedIds = new Set(tags.map(({ id }) => id));
    updated.pendingImport = {
      ...pendingImport, labels: { ...pendingImport.labels, tags: pendingImport.labels.tags.filter(({ id }) => !savedIds.has(id)) },
    };
  }
  return updated;
}

function migrateParserTags(workspace) {
  const legacyTags = new Map();
  const pendingTags = workspace.pendingImport?.labels?.tags ?? [];
  const tags = workspace.tags.map(({ parserId, parserName, ...tag }) => {
    if (parserId) legacyTags.set(parserId, tag.id);
    return { ...tag, name: parserName ?? tag.name };
  });
  function legacyTagId(parserId, name) {
    if (!legacyTags.has(parserId)) {
      const tag = getOrCreateParserTag(name || "Statement", tags, pendingTags, `parser:${parserId}`);
      legacyTags.set(parserId, tag.id);
    }
    return legacyTags.get(parserId);
  }
  const parsers = workspace.parsers.map((parser) => ({
    ...parser, tagIds: [...new Set([legacyTagId(parser.id, parser.name), ...(parser.tagIds ?? [])])],
  }));
  const tagsByStatement = new Map();
  function migrateStatement(statement) {
    if (statement.replay) return statement;
    const tagId = legacyTagId(statement.parserId, statement.sourceParserName);
    tagsByStatement.set(statement.id, tagId);
    return { ...statement, defaultTagIds: [...new Set([tagId, ...(statement.defaultTagIds ?? [])])] };
  }

  const imports = workspace.imports.map(migrateStatement);
  const pendingImport = workspace.pendingImport && {
    ...workspace.pendingImport, statements: workspace.pendingImport.statements.map(migrateStatement),
  };
  function addLegacyTags(tagIds, sourceIds) {
    const sourceTagIds = sourceIds.map((id) => tagsByStatement.get(id.slice(0, id.lastIndexOf(":")))).filter(Boolean);
    return [...new Set([...sourceTagIds, ...tagIds])];
  }
  const transactionHistory = workspace.transactionHistory.map((transaction) => ({
    ...transaction, tagIds: addLegacyTags(transaction.tagIds, transaction.sourceIds),
  }));
  const updated = withCommittedParserTags({
    ...workspace, parserTagVersion: 1, imports, transactionHistory, ...(pendingImport && { pendingImport }),
  }, parsers, tags);
  if (pendingImport?.edits?.length && pendingImport.statements.length) {
    const review = reviewStatementImports(updated);
    const transactions = new Map(review.transactionHistory.map(({ id, sourceIds }) => [id, sourceIds]));
    const rowSources = new Map(review.rows.map(({ source, transactionId }) => [source.id, transactions.get(transactionId)]));
    updated.pendingImport.edits = pendingImport.edits.map((edit) => {
      if (!edit.details.tagIds) return edit;
      const sourceIds = rowSources.get(edit.key) ?? transactions.get(edit.key.replace(/^enrichment:/, "")) ?? [edit.key];
      return edit.details.tagIds
        ? { ...edit, details: { ...edit.details, tagIds: addLegacyTags(edit.details.tagIds, sourceIds) } }
        : edit;
    });
  }
  return updated;
}

export const labelKinds = {
  categories: { singular: "category", field: "title" },
  tags: { singular: "tag", field: "name" },
};

export function buildLabel(kind, draft, labels) {
  const { singular, field } = labelKinds[kind];
  const name = (draft[field] ?? "").trim();
  if (!name) throw new Error(`Enter a ${singular} ${field}.`);
  const nameKey = labelNameKey(name);
  const keepsName = labels.some((label) => label.id === draft.id && labelNameKey(label[field]) === nameKey);
  if (!keepsName && labels.some((label) => labelNameKey(label[field]) === nameKey)) {
    throw new Error(`That ${singular} ${field} is already in use.`);
  }
  const id = draft.id ?? crypto.randomUUID();
  if (kind === "tags") {
    if (!/^#[0-9a-f]{6}$/i.test(draft.color)) throw new Error("Choose a valid tag colour.");
    return { id, name, color: draft.color };
  }
  return { id, title: name };
}

export async function saveLabel(kind, draft, original) {
  return updateWorkspace((workspace) => {
    const labels = workspace[kind] ?? [];
    const current = original && labels.find(({ id }) => id === original.id);
    if (original && JSON.stringify(current) !== JSON.stringify(original)) {
      throw new Error("This entry changed in another tab. Reopen the editor.");
    }
    const label = buildLabel(kind, draft, labels);
    const updated = original ? labels.map((entry) => entry.id === label.id ? label : entry) : [...labels, label];
    return { workspace: { ...workspace, [kind]: updated } };
  }, "The entry could not be saved. Browser storage may be disabled or full.");
}

export async function deleteLabel(kind, labelId) {
  return updateWorkspace((workspace) => {
    if (kind === "tags" && workspace.parsers.some(({ tagIds }) => tagIds.includes(labelId))) {
      throw new Error("Remove this tag from every parser that uses it before deleting it.");
    }
    function removeAssignment(record) {
      return kind === "categories"
        ? { ...record, categoryId: record.categoryId === labelId ? "" : record.categoryId }
        : { ...record, tagIds: (record.tagIds ?? []).filter((id) => id !== labelId) };
    }
    const labels = (workspace[kind] ?? []).filter(({ id }) => id !== labelId);
    let updated = workspace;
    if (kind === "tags") {
      function removeRowTags(statement) {
        const { rowTags, defaultTagIds } = statement;
        const hasRowTag = rowTags?.some(({ tagIds }) => tagIds?.includes(labelId));
        const hasDefaultTag = defaultTagIds?.includes(labelId);
        if (!hasRowTag && !hasDefaultTag) return statement;
        return {
          ...statement,
          ...(hasRowTag && { rowTags: rowTags.map(removeAssignment) }),
          ...(hasDefaultTag && { defaultTagIds: defaultTagIds.filter((id) => id !== labelId) }),
        };
      }
      updated = {
        ...refreshPendingReview(workspace),
        imports: workspace.imports.map(removeRowTags),
      };
      if (updated.pendingImport) {
        const pending = updated.pendingImport;
        pending.statements = pending.statements.map(removeRowTags);
        if (pending.edits) pending.edits = pending.edits.map((edit) => ({
          ...edit,
          ...(edit.details.tagIds && { details: removeAssignment(edit.details) }),
          ...(edit.tagChanges && { tagChanges: {
            addedIds: edit.tagChanges.addedIds.filter((id) => id !== labelId),
            removedIds: edit.tagChanges.removedIds.filter((id) => id !== labelId),
          } }),
        }));
      }
    }
    return {
      workspace: {
        ...updated,
        [kind]: labels,
        merchants: workspace.merchants.map(removeAssignment),
        transactionHistory: workspace.transactionHistory.map(removeAssignment),
      },
    };
  }, "The entry could not be deleted. Browser storage may be disabled or full.");
}

function appendLabels(kind, saved, drafts) {
  const labels = [...saved];
  for (const draft of drafts) {
    labels.push(buildLabel(kind, draft, labels));
  }
  return labels;
}

export function getReviewTaxonomy(workspace) {
  const labels = workspace.pendingImport?.labels;
  return {
    categories: [...workspace.categories, ...(labels?.categories ?? [])],
    tags: [...workspace.tags, ...(labels?.tags ?? [])],
  };
}

function labelsForSave(workspace, { categoryId, tagIds, newLabels }) {
  const categories = appendLabels("categories", workspace.categories ?? [], newLabels.categories);
  const tags = appendLabels("tags", workspace.tags ?? [], newLabels.tags);
  if ((categoryId && !categories.some(({ id }) => id === categoryId)) ||
      tagIds.some((tagId) => !tags.some(({ id }) => id === tagId))) {
    throw new Error("A selected category or tag was deleted. Reopen the editor and choose again.");
  }
  return { categories, tags };
}

export async function saveExpenseLabels(keys, kind, selection) {
  return updateWorkspace((workspace) => {
    const available = new Set(workspace.transactionHistory.filter(({ deleted }) => !deleted).map(({ id }) => id));
    if (keys.some((key) => !available.has(key))) {
      throw new Error("Some selected expenses are no longer available. Select the expenses again.");
    }

    const taxonomy = selection ? labelsForSave(workspace, selection) : {};
    const selected = new Set(keys);
    const transactionHistory = workspace.transactionHistory.map((transaction) => {
      if (!selected.has(transaction.id)) return transaction;
      if (kind === "categories") return { ...transaction, enriched: true, categoryId: selection?.categoryId ?? "" };
      const tagIds = selection ? [...new Set([...transaction.tagIds, ...selection.tagIds])] : [];
      return { ...transaction, enriched: true, tagIds };
    });
    return { workspace: { ...workspace, ...taxonomy, transactionHistory } };
  }, "The selected expenses could not be updated. Browser storage may be disabled or full.");
}

function buildMerchant(original, draft, otherMerchants) {
  const { nickname, defaultTitle, defaultDescription, categoryId, tagIds } = draft;
  const aliases = uniqueAliases(draft.aliases).filter((alias) => getMerchantKey(alias) !== getMerchantKey(original.name));
  const keys = new Set([original.name, ...aliases].map(getMerchantKey));
  for (const merchant of otherMerchants) {
    const collision = [merchant.name, ...merchant.aliases].find((alias) => keys.has(getMerchantKey(alias)));
    if (collision) throw new Error(`“${collision}” already identifies ${merchant.name}. Use Merge Merchants if they are the same merchant.`);
  }
  const fieldNames = new Set(["merchant", "nickname", "default title", "default description", "aliases", "category", "tags"]);
  const fields = draft.fields.map(({ name, value }) => {
    const label = name.trim();
    const key = getMerchantKey(label);
    if (!key || fieldNames.has(key)) throw new Error("Give each custom field a unique name that isn’t already used by the form.");
    fieldNames.add(key);
    return { name: label, value: value.trim() };
  });
  return {
    id: original.id, name: original.name, nickname: nickname.trim(), aliases, fields,
    defaultTitle: defaultTitle.trim(), defaultDescription: defaultDescription.trim(), categoryId, tagIds,
  };
}

function storeMerchantProfile(workspace, original, draft) {
  const { merchants } = workspace;
  const profile = buildMerchant(original, draft, merchants.filter(({ id }) => id !== original.id));
  const updated = merchants.some(({ id }) => id === profile.id)
    ? merchants.map((merchant) => merchant.id === profile.id ? profile : merchant)
    : [...merchants, profile];
  return { ...refreshPendingReview(workspace), merchants: updated };
}

export async function saveMerchantDetails(original, draft) {
  return updateWorkspace((workspace) => {
    const current = workspace.merchants.find(({ id }) => id === original.id);
    if (JSON.stringify(current) !== JSON.stringify(original)) {
      throw new Error("This merchant changed. Reopen the editor to see the latest details.");
    }
    const taxonomy = labelsForSave(workspace, draft);
    return { workspace: { ...storeMerchantProfile(workspace, current, draft), ...taxonomy } };
  }, "The merchant could not be saved. Browser storage may be disabled or full.");
}

export async function savePreviewMerchant(revision, key, original, draft) {
  return updateWorkspace((workspace) => {
    const pending = readPendingImport(workspace, revision);
    const { rows, enrichmentRows, merchants, transactionHistory } = reviewImport(workspace);
    const row = [...rows, ...enrichmentRows].find((candidate) => previewRowKey(candidate) === key);
    const transaction = row && transactionHistory.find(({ id }) => id === row.transactionId);
    const current = transaction && merchants.find(({ id }) => id === transaction.merchantId);
    if (!current || row.excluded || row.merchantBlocker || JSON.stringify(current) !== JSON.stringify(original)) {
      throw new Error("This merchant match changed. Reopen the transaction to see the latest details.");
    }
    const taxonomy = labelsForSave(getReviewTaxonomy(workspace), draft);
    const updated = storeMerchantProfile(workspace, current, draft);
    if (pending.labels) {
      // Only labels used by the saved profile leave the pending import.
      const categories = pending.labels.categories.filter(({ id }) => id !== draft.categoryId);
      const tags = pending.labels.tags.filter(({ id }) => !draft.tagIds.includes(id));
      const pendingCategoryIds = new Set(categories.map(({ id }) => id));
      const pendingTagIds = new Set(tags.map(({ id }) => id));
      taxonomy.categories = taxonomy.categories.filter(({ id }) => !pendingCategoryIds.has(id));
      taxonomy.tags = taxonomy.tags.filter(({ id }) => !pendingTagIds.has(id));
      updated.pendingImport.labels = { categories, tags };
    }
    return { workspace: { ...updated, ...taxonomy } };
  }, "The merchant could not be saved. Browser storage may be disabled or full.");
}

export async function linkPreviewMerchant(revision, key, targetId) {
  return updateWorkspace((workspace) => {
    readPendingImport(workspace, revision);
    const { rows } = reviewStatementImports(workspace);
    const row = rows.find((candidate) => previewRowKey(candidate) === key);
    const target = workspace.merchants.find(({ id }) => id === targetId);
    if (row?.outcome !== "new" || row.merchantBlocker || !target) {
      throw new Error("This merchant link changed. Reopen the transaction and try again.");
    }
    const draft = merchantDraft(target);
    return {
      workspace: storeMerchantProfile(workspace, target, {
        ...draft, aliases: [...draft.aliases, row.source.merchantAlias],
      }),
    };
  }, "The merchant link could not be saved.");
}

export async function deleteMerchant(original) {
  return updateWorkspace((workspace) => {
    const current = workspace.merchants.find(({ id }) => id === original.id);
    if (JSON.stringify(current) !== JSON.stringify(original)) {
      throw new Error("This merchant changed. Open its latest details before deleting it.");
    }
    const updated = refreshPendingReview(workspace);
    if (updated.pendingImport?.merchantDecisions) updated.pendingImport.merchantDecisions = Object.fromEntries(
      Object.entries(updated.pendingImport.merchantDecisions).filter(([, merchantId]) => merchantId !== original.id),
    );
    const transactionHistory = workspace.transactionHistory.map((transaction) =>
      transaction.merchantId === original.id ? { ...transaction, merchantId: null } : transaction,
    );
    return {
      workspace: { ...updated, merchants: workspace.merchants.filter(({ id }) => id !== original.id), transactionHistory },
    };
  }, "The merchant could not be deleted.");
}

export async function mergeMerchants(primary, sources, draft) {
  return updateWorkspace((workspace) => {
    const all = [primary, ...sources];
    const selected = new Set(all.map(({ id }) => id));
    if (!sources.length || selected.size !== all.length || all.some((original) => {
      const current = workspace.merchants.find(({ id }) => id === original.id);
      return JSON.stringify(current) !== JSON.stringify(original);
    })) {
      throw new Error("The selected merchants changed. Start the merge again with the latest merchant details.");
    }
    const taxonomy = labelsForSave(workspace, draft);
    const other = workspace.merchants.filter(({ id }) => !selected.has(id));
    const aliases = [...primary.aliases, ...sources.flatMap(({ name, aliases }) => [name, ...aliases]), ...draft.aliases];
    const profile = buildMerchant(primary, { ...draft, aliases }, other);
    const transactionHistory = workspace.transactionHistory.map((transaction) =>
      selected.has(transaction.merchantId) ? { ...transaction, merchantId: primary.id } : transaction,
    );
    const updated = refreshPendingReview(workspace);
    if (updated.pendingImport?.merchantDecisions) {
      updated.pendingImport.merchantDecisions = Object.fromEntries(Object.entries(updated.pendingImport.merchantDecisions)
        .map(([sourceId, decision]) => [sourceId, selected.has(decision) ? primary.id : decision]));
    }
    if (updated.savedFilters) updated.savedFilters = replaceFilterMerchants(updated.savedFilters, selected, primary.id);
    return { workspace: { ...updated, ...taxonomy, transactionHistory, merchants: [...other, profile] } };
  }, "The merchant merge could not be saved. Browser storage may be disabled or full.");
}

function merchantForSave(merchants, { merchantId, newMerchantName }) {
  if (merchantId === NEW_MERCHANT) {
    const profile = buildMerchant({ id: `merchant:${crypto.randomUUID()}`, name: newMerchantName.trim() }, {
      nickname: "", defaultTitle: "", defaultDescription: "", categoryId: "", tagIds: [], aliases: [], fields: [],
    }, merchants);
    return { merchantId: profile.id, merchants: [...merchants, profile] };
  }
  if (!merchantId || merchantId === UNASSIGNED_MERCHANT) return { merchantId: null, merchants };
  if (!merchants.some(({ id }) => id === merchantId)) {
    throw new Error("The selected merchant was deleted. Choose another merchant.");
  }
  return { merchantId, merchants };
}

// Moving an expense to another merchant leaves its statement name and both merchant profiles as they are.
export async function saveExpense(original, draft) {
  return updateWorkspace((workspace) => {
    const current = workspace.transactionHistory.find(({ id, deleted }) => id === original.id && !deleted);
    const display = current && getHistoryRows({ ...workspace, transactionHistory: [current] })[0];
    if (!display || ["date", "amount", "direction", "currency", "time", "title", "description",
      "categoryId", "tagIds", "enriched", "timeSource", "merchantId"].some(
      (field) => JSON.stringify(display[field]) !== JSON.stringify(original[field]),
    )) {
      throw new Error("This expense changed. Reopen it to see the latest details.");
    }
    const taxonomy = labelsForSave(workspace, draft);
    const details = editTransactionDetails(display, current.corrections, draft);
    const { merchantId, merchants } = merchantForSave(workspace.merchants, draft);
    const expense = { ...current, ...details, merchantId };
    const transactionHistory = workspace.transactionHistory.map((record) => record.id === expense.id ? expense : record);
    // The review compares merchants, so it must not continue from the earlier one.
    const updated = merchantId === (current.merchantId ?? null) ? workspace : refreshPendingReview(workspace);
    return { workspace: { ...updated, ...taxonomy, merchants, transactionHistory } };
  }, "The expense could not be saved. Browser storage may be disabled or full.");
}

export async function savePreviewEdit(revision, key, draft) {
  return updateWorkspace((workspace) => {
    const pending = readPendingImport(workspace, revision);
    const { rows, enrichmentRows, transactionHistory } = reviewImport(workspace);
    const row = [...rows, ...enrichmentRows].find((item) => previewRowKey(item) === key);
    if (!row || row.excluded) throw new Error("This row is no longer in the review.");
    const transaction = transactionHistory.find(({ id }) => id === row.transactionId);
    const corrections = transaction?.corrections ?? row.edit?.corrections;
    const { title, description, categoryId, tagIds, ...details } = editTransactionDetails(
      { ...(row.transactionFacts ?? row.source.row), ...corrections }, corrections, draft,
    );
    const taxonomy = labelsForSave(getReviewTaxonomy(workspace), draft);
    const previous = pending.edits?.find((edit) => edit.key === key);
    const current = transaction ?? row.edit ?? {};
    // Store row-level overrides instead of taking a copy of the merchant defaults.
    for (const [field, value] of Object.entries({ title, description, categoryId })) {
      if (Object.hasOwn(previous?.details ?? {}, field) || value !== (current[field] ?? "")) details[field] = value;
    }
    const previousTags = current.tagIds ?? row.source.tagIds;
    const addedTags = new Set(previous?.tagChanges?.addedIds ?? []);
    const removedTags = new Set(previous?.tagChanges?.removedIds ?? []);
    for (const id of tagIds) {
      if (!previousTags.includes(id) && !removedTags.delete(id)) addedTags.add(id);
    }
    for (const id of previousTags) {
      if (!tagIds.includes(id) && !addedTags.delete(id)) removedTags.add(id);
    }
    if (previous?.details.tagIds) details.tagIds = tagIds;
    const edits = (pending.edits ?? []).filter((edit) => edit.key !== key);
    edits.push({
      key, details, helperIds: transaction?.helperIds ?? [],
      keepHelperReview: row.enrichmentStatus === "conflict",
      ...((addedTags.size || removedTags.size) && !details.tagIds && {
        tagChanges: { addedIds: [...addedTags], removedIds: [...removedTags] },
      }),
    });
    const pendingImport = {
      ...pending,
      revision: crypto.randomUUID(),
      edits,
      labels: {
        categories: taxonomy.categories.slice(workspace.categories.length),
        tags: taxonomy.tags.slice(workspace.tags.length),
      },
    };
    return { workspace: { ...workspace, pendingImport } };
  }, "The preview edit could not be saved.");
}

export function getWorkspaceStatements({ imports, parsers }) {
  const byId = new Map(parsers.map((parser) => [parser.id, parser]));
  return imports.map((entry) => {
    const { id, accountId, issuer, parserId, sourceParserName } = entry;
    const parser = byId.get(parserId) ?? { id: parserId, name: sourceParserName };
    return { id, accountId, issuer, rows: getTaggedTransactions(entry, parser) };
  });
}

export function getTaggedTransactions(statement, parser) {
  return getIncludedStatementRows(statement).map(({ transaction, index }) => ({
    key: `${statement.id ?? "preview"}-${index}`,
    ...transaction,
    currency: statement.currency,
    parserId: parser.id,
    parserName: parser.name,
    statementTagIds: statement.defaultTagIds ?? [],
    sourceFile: statement.sourceFile,
  }));
}
