import { getDistinctExpenses, getMerchantKey, hasLabels } from "./transactionData.js";

export const STORAGE_KEY = "ledger-statement-workspace-v1";

export const EMPTY_WORKSPACE = { parsers: [], imports: [] };

export function loadWorkspace() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === null) return EMPTY_WORKSPACE;

    const workspace = JSON.parse(saved);
    if (!Array.isArray(workspace?.parsers) || !Array.isArray(workspace?.imports)) {
      throw new Error("Invalid workspace data");
    }
    // Keep the labels older workspaces showed before expenses had their own assignments.
    if (!workspace.expenseAssignments && workspace.imports.length) {
      const expenses = getDistinctExpenses(getWorkspaceStatements(workspace));
      return { ...workspace, expenseAssignments: snapshotDefaults(expenses, workspace.merchantDetails) };
    }
    return workspace;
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

export function assertNewPdf(imports, fingerprint) {
  if (imports.some((entry) => entry.fingerprint === fingerprint)) {
    throw new Error("This PDF has already been imported.");
  }
}

function updateWorkspace(update, failureMessage) {
  function commit() {
    const workspace = loadWorkspace();
    const result = update(workspace);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(result.workspace));
    } catch {
      throw new Error(failureMessage);
    }
    return result;
  }

  return navigator.locks ? navigator.locks.request(STORAGE_KEY, commit) : commit();
}

function sameParser(a, b) {
  return a && a.id === b.id && a.name === b.name && a.code === b.code;
}

export async function saveCustomParser(name, code, original) {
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
    const parser = { id: original?.id ?? crypto.randomUUID(), name: normalized, code };
    const parsers = original
      ? workspace.parsers.map((entry) => entry.id === parser.id ? parser : entry)
      : [...workspace.parsers, parser];
    return { workspace: { ...workspace, parsers }, parser };
  }, "The parser could not be saved. Browser storage may be disabled or full.");
}

export async function saveImport(preview) {
  return updateWorkspace((workspace) => {
    const parsers = workspace.parsers.filter(({ code }) => code);
    if (parsers.length !== preview.parsers.length ||
        !parsers.every((parser, index) => sameParser(parser, preview.parsers[index]))) {
      throw new Error("The Parser Library changed after this preview. Preview the PDF again before saving.");
    }
    const { parser } = preview;

    const { issues, ...statement } = preview.statement;
    assertNewPdf(workspace.imports, statement.fingerprint);
    if (issues.length || !statement.transactions.length) {
      throw new Error("Only a complete statement can be saved.");
    }

    const updated = {
      ...workspace,
      expenseAssignments: { ...workspace.expenseAssignments },
      imports: [
        { ...statement, id: crypto.randomUUID(), parserId: parser.id, importedAt: new Date().toISOString() },
        ...workspace.imports,
      ],
    };
    if (Object.values(workspace.merchantDetails ?? {}).some(hasLabels)) {
      // Overlapping statements can add a new source for an expense already saved.
      const existingKeys = new Set(getDistinctExpenses(getWorkspaceStatements(workspace)).map(({ expenseKey }) => expenseKey));
      const newExpenses = getDistinctExpenses(getWorkspaceStatements(updated)).filter(({ expenseKey }) => !existingKeys.has(expenseKey));
      Object.assign(updated.expenseAssignments, snapshotDefaults(newExpenses, workspace.merchantDetails));
    }

    return { workspace: updated, parser };
  }, "The import could not be saved. Browser storage may be disabled or full.");
}

export async function deleteAllStatements() {
  return updateWorkspace((workspace) => {
    const updated = { ...workspace, imports: [], expenseAssignments: {} };
    delete updated.hiddenExpenseKeys;
    return { workspace: updated };
  }, "The statements could not be deleted. Browser storage may be disabled or full.");
}

export function hideExpense(key) {
  return hideExpenses([key]);
}

export async function hideExpenses(keys) {
  return updateWorkspace((workspace) => {
    const hidden = new Set([...(workspace.hiddenExpenseKeys ?? []), ...keys]);
    return { workspace: { ...workspace, hiddenExpenseKeys: [...hidden] } };
  }, "The selected expenses could not be deleted. Browser storage may be disabled or full.");
}

export async function deleteMerchant(key) {
  return updateWorkspace((workspace) => {
    const details = { ...workspace.merchantDetails };
    delete details[key];
    const hidden = new Set(workspace.hiddenMerchantKeys);
    hidden.add(key);
    return { workspace: { ...workspace, merchantDetails: details, hiddenMerchantKeys: [...hidden] } };
  }, "The merchant could not be deleted. Browser storage may be disabled or full.");
}

export const DEFAULT_TAG_COLOR = "#6043cd";
export const labelKinds = {
  categories: { singular: "category", field: "title" },
  tags: { singular: "tag", field: "name" },
};

export function buildLabel(kind, draft, labels) {
  const { singular, field } = labelKinds[kind];
  const name = (draft[field] ?? "").trim();
  if (!name) throw new Error(`Enter a ${singular} ${field}.`);
  const nameKey = name.normalize("NFKC").toLowerCase();
  if (labels.some((label) => label.id !== draft.id && label[field].normalize("NFKC").toLowerCase() === nameKey)) {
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
    if (original && JSON.stringify(labels.find(({ id }) => id === original.id)) !== JSON.stringify(original)) {
      throw new Error("This entry changed in another tab. Reopen the editor.");
    }
    const label = buildLabel(kind, draft, labels);
    const updated = original ? labels.map((entry) => entry.id === label.id ? label : entry) : [...labels, label];
    return { workspace: { ...workspace, [kind]: updated } };
  }, "The entry could not be saved. Browser storage may be disabled or full.");
}

export async function deleteLabel(kind, labelId) {
  return updateWorkspace((workspace) => {
    function removeAssignment(details) {
      return Object.fromEntries(Object.entries(details ?? {}).map(([key, record]) => {
        if (kind === "categories" && record.categoryId === labelId) {
          return [key, { ...record, categoryId: "" }];
        }
        if (kind === "tags" && record.tagIds?.includes(labelId)) {
          return [key, { ...record, tagIds: record.tagIds.filter((id) => id !== labelId) }];
        }
        return [key, record];
      }));
    }
    const labels = (workspace[kind] ?? []).filter(({ id }) => id !== labelId);
    return {
      workspace: {
        ...workspace,
        [kind]: labels,
        merchantDetails: removeAssignment(workspace.merchantDetails),
        expenseAssignments: removeAssignment(workspace.expenseAssignments),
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

function labelsOf(details) {
  return { categoryId: details?.categoryId ?? "", tagIds: details?.tagIds ?? [] };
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

function writeExpenseAssignment(assignments, key, assignment) {
  if (hasLabels(assignment)) assignments[key] = assignment;
  else delete assignments[key];
}

export async function saveExpenseLabels(keys, kind, selection) {
  return updateWorkspace((workspace) => {
    const available = new Set(getDistinctExpenses(getWorkspaceStatements(workspace), workspace.hiddenExpenseKeys)
      .map(({ expenseKey }) => expenseKey));
    if (keys.some((key) => !available.has(key))) {
      throw new Error("Some selected expenses are no longer available. Select the expenses again.");
    }

    const taxonomy = selection ? labelsForSave(workspace, selection) : {};
    const assignments = { ...workspace.expenseAssignments };
    for (const key of keys) {
      const previous = labelsOf(assignments[key]);
      const assignment = kind === "categories"
        ? { ...previous, categoryId: selection?.categoryId ?? "" }
        : { ...previous, tagIds: selection ? [...new Set([...previous.tagIds, ...selection.tagIds])] : [] };
      writeExpenseAssignment(assignments, key, assignment);
    }
    return { workspace: { ...workspace, ...taxonomy, expenseAssignments: assignments } };
  }, "The selected expenses could not be updated. Browser storage may be disabled or full.");
}

function snapshotDefaults(expenses, merchantDetails = {}) {
  return Object.fromEntries(expenses.flatMap(({ expenseKey, description }) => {
    const key = getMerchantKey(description);
    const defaults = Object.hasOwn(merchantDetails, key) ? merchantDetails[key] : null;
    return hasLabels(defaults) ? [[expenseKey, labelsOf(defaults)]] : [];
  }));
}

function merchantProfile(details, defaultTitle) {
  return { title: details?.title ?? defaultTitle, nickname: details?.nickname ?? "", fields: details?.fields ?? [] };
}

export async function saveMerchantDetails(initial, { title, nickname, fields, categoryId, tagIds, newLabels }, expense) {
  return updateWorkspace((workspace) => {
    const { key, details: original } = initial;
    const details = workspace.merchantDetails ?? {};
    const current = Object.hasOwn(details, key) ? details[key] : null;

    const name = title.trim();
    if (!name) throw new Error("Enter a merchant title.");

    const fieldNames = new Set(["title", "nickname"]);
    const newReservedNames = new Set(["category", "tags"]);
    const previousNames = new Set((original?.fields ?? []).map(({ name }) => name.normalize("NFKC").trim().toLowerCase()));
    const customFields = fields.map(({ name, value }) => {
      const label = name.trim();
      if (!label) throw new Error("Enter a name for every custom field.");
      const fieldKey = label.normalize("NFKC").toLowerCase();
      if (fieldNames.has(fieldKey) || (newReservedNames.has(fieldKey) && !previousNames.has(fieldKey))) {
        throw new Error("Use a different name for each field. Title, Nickname, Category and Tags are reserved.");
      }
      fieldNames.add(fieldKey);
      return { name: label, value: value.trim() };
    });

    const taxonomy = labelsForSave(workspace, { categoryId, tagIds, newLabels });
    const profile = { title: name, nickname: nickname.trim(), fields: customFields };
    const originalProfile = merchantProfile(original, initial.title);
    const updateProfile = !expense || JSON.stringify(profile) !== JSON.stringify(originalProfile);
    const updated = { ...workspace, ...taxonomy };

    if (expense) {
      const { expenseKey } = expense;
      const exists = getDistinctExpenses(getWorkspaceStatements(workspace), workspace.hiddenExpenseKeys)
        .some((row) => row.expenseKey === expenseKey);
      if (!exists) throw new Error("This expense is no longer available.");

      const assignments = { ...workspace.expenseAssignments };
      if (JSON.stringify(labelsOf(assignments[expenseKey])) !== JSON.stringify(labelsOf(expense.assignment))) {
        throw new Error("This expense changed in another tab. Reopen the editor to see its latest labels.");
      }
      writeExpenseAssignment(assignments, expenseKey, { categoryId, tagIds });
      updated.expenseAssignments = assignments;
    }

    if (updateProfile) {
      const currentValue = expense ? merchantProfile(current, initial.title) : current;
      const originalValue = expense ? originalProfile : original;
      if (JSON.stringify(currentValue) !== JSON.stringify(originalValue)) {
        throw new Error("This merchant changed in another tab. Reopen the editor to see the latest details.");
      }
      const defaults = expense ? labelsOf(current) : { categoryId, tagIds };
      updated.merchantDetails = { ...details, [key]: { ...profile, ...defaults } };
      if (workspace.hiddenMerchantKeys) {
        updated.hiddenMerchantKeys = workspace.hiddenMerchantKeys.filter((entry) => entry !== key);
      }
    }
    return { workspace: updated };
  }, "The merchant could not be saved. Browser storage may be disabled or full.");
}

export function getWorkspaceStatements({ imports, parsers }) {
  const byId = new Map(parsers.map((parser) => [parser.id, parser]));
  return imports.flatMap((entry) => {
    const parser = byId.get(entry.parserId);
    if (!parser) return [];
    const { accountId, issuer } = entry;
    return [{ accountId, issuer, rows: getTaggedTransactions(entry, parser) }];
  });
}

export function getTaggedTransactions(statement, parser) {
  return statement.transactions.map((transaction, index) => ({
    key: `${statement.id ?? "preview"}-${index}`,
    ...transaction,
    currency: statement.currency,
    parserId: parser.id,
    parserName: parser.name,
    sourceFile: statement.sourceFile,
  }));
}
