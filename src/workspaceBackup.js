import { isCurrencyCode, isTransactionDate } from "./transactionData.js";
import { EMPTY_WORKSPACE, loadWorkspace } from "./workspace.js";
import { getIncludedStatementRows } from "./statementHistory.js";

const FORMAT = "ledger-workspace-backup";
const VERSION = 1;

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isText = (value) => typeof value === "string";
const hasText = (record, ...fields) => fields.every((field) => isText(record[field]));
const textList = (value) => Array.isArray(value) && value.every(isText);
const optionalText = (value) => value == null || isText(value);
const isAmount = (value) => isText(value) && /^\d+\.\d{2}$/.test(value);
const isDirection = (value) => value === "debit" || value === "credit";
const isTag = (tag) => isObject(tag) && hasText(tag, "id", "name", "color") && /^#[0-9a-f]{6}$/i.test(tag.color);
const isCategory = (category) => isObject(category) && hasText(category, "id", "title");

function validFields(record, fields) {
  return isObject(record) && Object.entries(record).every(([key, value]) =>
    Object.hasOwn(fields, key) && fields[key](value),
  );
}

function isCorrection(value) {
  return validFields(value, { date: isTransactionDate, amount: isAmount, currency: isCurrencyCode, direction: isDirection });
}

function isStatement(statement) {
  const { transactions, originalParsedData, rowTags, defaultTagIds, period, currency, excludedRowIndexes } = statement;
  return hasText(statement, "fingerprint", "sourceFile", "parserId", "sourceParserName") &&
    optionalText(statement.issuer) && optionalText(statement.accountId) && isCurrencyCode(currency) &&
    (period == null || isObject(period) && isTransactionDate(period.from) && isTransactionDate(period.to) && period.from <= period.to) &&
    Array.isArray(transactions) && Array.isArray(originalParsedData?.transactions) &&
    (excludedRowIndexes === undefined || Array.isArray(excludedRowIndexes) &&
      excludedRowIndexes.every((index) => Number.isSafeInteger(index) && index >= 0 && index < transactions.length) &&
      new Set(excludedRowIndexes).size === excludedRowIndexes.length) &&
    originalParsedData.transactions.length === transactions.length &&
    transactions.every((row, index) => isObject(row) && originalParsedData.transactions[index] != null &&
      isTransactionDate(row.date) && isAmount(row.amount) && isDirection(row.direction) &&
      isText(row.description) && optionalText(row.time) && optionalText(row.reference) &&
      (row.balance == null || isText(row.balance) && /^-?\d+\.\d{2}$/.test(row.balance))) &&
    (defaultTagIds === undefined || textList(defaultTagIds)) &&
    (rowTags == null || Array.isArray(rowTags) && rowTags.every((row) =>
      isObject(row) && (row.accountTag === undefined || isText(row.accountTag)) &&
      (row.tagIds === undefined || textList(row.tagIds))));
}

function isPreviewEdit(edit) {
  return isObject(edit) && isText(edit.key) && textList(edit.helperIds) &&
    validFields(edit.details, {
      title: isText, description: isText, categoryId: isText, time: isText, timeSource: isText,
      enriched: (value) => typeof value === "boolean", tagIds: textList, corrections: isCorrection,
    }) &&
    (edit.tagChanges == null || isObject(edit.tagChanges) &&
      textList(edit.tagChanges.addedIds) && textList(edit.tagChanges.removedIds));
}

function isDecisionMap(value) {
  return value == null || isObject(value) && Object.values(value).every(isText);
}

function validateWorkspace(workspace) {
  function require(condition, section) {
    if (!condition) throw new Error(`This backup has missing or invalid ${section}.`);
  }

  require(isObject(workspace) && workspace.parserTagVersion === 1, "workspace data");
  for (const section of Object.keys(EMPTY_WORKSPACE)) {
    const records = workspace[section];
    require(Array.isArray(records) && records.every((record) => isObject(record) && isText(record.id)) &&
      new Set(records.map(({ id }) => id)).size === records.length, section);
  }

  const { parsers, imports, transactionHistory, merchants, categories, tags, helpers, pendingImport, analytics, statementPasswords, savedFilters } = workspace;
  require(analytics === undefined || validFields(analytics, { countedTransfers: textList, leftOutTagIds: textList }), "analytics choices");
  require(statementPasswords === undefined || textList(statementPasswords), "statement passwords");
  require(savedFilters === undefined || Array.isArray(savedFilters) && savedFilters.every((filter) => isObject(filter) &&
    hasText(filter, "id", "name", "search", "params") && (filter.dates === null || isText(filter.dates))) &&
    new Set(savedFilters.map(({ id }) => id)).size === savedFilters.length, "saved filters");
  require(parsers.every((parser) => hasText(parser, "name", "code") && textList(parser.tagIds)), "parsers");
  require(categories.every(isCategory) && tags.every(isTag), "categories or tags");
  require(merchants.every((merchant) =>
    hasText(merchant, "name", "nickname", "defaultTitle", "defaultDescription", "categoryId") &&
    textList(merchant.aliases) && textList(merchant.tagIds) &&
    Array.isArray(merchant.fields) && merchant.fields.every((field) => isObject(field) && hasText(field, "name", "value")),
  ), "merchants");
  require(helpers.every((helper) =>
    hasText(helper, "time", "merchantAlias", "spentFrom", "amount") && /^\d+$/.test(helper.amount) &&
    isTransactionDate(helper.date) && isCurrencyCode(helper.currency) && isDirection(helper.direction) &&
    isText(helper.source?.file) && helper.originalParsedData != null,
  ), "helper records");

  require(imports.every((statement) => isStatement(statement) && isText(statement.importedAt)), "saved statements");
  const sourceIds = new Set(imports.flatMap((statement) =>
    getIncludedStatementRows(statement).map(({ index }) => `${statement.id}:${index}`),
  ));
  const merchantIds = new Set(merchants.map(({ id }) => id));
  require(transactionHistory.every((record) =>
    hasText(record, "title", "description", "categoryId", "time", "timeSource") &&
    textList(record.tagIds) && (record.helperIds == null || textList(record.helperIds)) &&
    (record.merchantId == null || merchantIds.has(record.merchantId)) &&
    Array.isArray(record.sourceIds) && record.sourceIds.length > 0 && record.sourceIds.every((id) => sourceIds.has(id)) &&
    (record.corrections == null || isCorrection(record.corrections)),
  ), "transaction history");

  if (pendingImport == null) return;
  const archivedIds = new Set(imports.map(({ id }) => id));
  require(isObject(pendingImport) && isText(pendingImport.revision) && optionalText(pendingImport.batchId) &&
    Array.isArray(pendingImport.statements) && pendingImport.statements.every((statement) =>
      isObject(statement) && hasText(statement, "id", "fingerprint") && (statement.replay === true
        ? archivedIds.has(statement.id)
        : !statement.replay && isStatement(statement) && textList(statement.issues))),
  "pending statements");
  const { edits, labels, enrichment, decisions, merchantDecisions, excludedRowKeys } = pendingImport;
  require((edits == null || Array.isArray(edits) && edits.every(isPreviewEdit)) &&
    (labels == null || isObject(labels) && Array.isArray(labels.categories) && labels.categories.every(isCategory) &&
      Array.isArray(labels.tags) && labels.tags.every(isTag)) &&
    (enrichment == null || isObject(enrichment) && isText(enrichment.id) && Number.isSafeInteger(enrichment.helperCount) &&
      enrichment.helperCount >= 0 && enrichment.helperCount <= helpers.length && isDecisionMap(enrichment.decisions)) &&
    isDecisionMap(decisions) && isDecisionMap(merchantDecisions) &&
    (excludedRowKeys === undefined || textList(excludedRowKeys)), "pending review data");
}

export function createWorkspaceBackup() {
  const workspace = loadWorkspace();
  const exportedAt = new Date().toISOString();
  const text = JSON.stringify({ format: FORMAT, version: VERSION, exportedAt, workspace });
  return { text, filename: `ledger-backup-${exportedAt.slice(0, 10)}.json` };
}

export function parseWorkspaceBackup(text) {
  let backup;
  try {
    backup = JSON.parse(text);
  } catch {
    throw new Error("This file could not be read as JSON. Choose a Ledger backup file.");
  }
  if (backup?.format !== FORMAT) {
    throw new Error("This is not a Ledger workspace backup. Choose a file you saved from Backups.");
  }
  if (backup.version !== VERSION) {
    throw new Error("This backup version is not supported by this copy of Ledger.");
  }
  if (!isText(backup.exportedAt) || !Number.isFinite(Date.parse(backup.exportedAt))) {
    throw new Error("This backup has a missing or invalid export date.");
  }
  validateWorkspace(backup.workspace);
  return backup;
}
