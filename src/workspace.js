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
      imports: [
        { ...statement, id: crypto.randomUUID(), parserId: parser.id, importedAt: new Date().toISOString() },
        ...workspace.imports,
      ],
    };

    return { workspace: updated, parser };
  }, "The import could not be saved. Browser storage may be disabled or full.");
}

export async function deleteAllStatements() {
  return updateWorkspace((workspace) => {
    return { workspace: { ...workspace, imports: [] } };
  }, "The statements could not be deleted. Browser storage may be disabled or full.");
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
