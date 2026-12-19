import { createMerchantDirectory, similarMerchantKeys } from "./merchantData.js";
import { previewRowKey, reviewStatementImports } from "./statementHistory.js";
import { getMerchantKey } from "./transactionData.js";

function matchKey(date, direction, currency, amount) {
  return JSON.stringify([date, direction, currency, amount]);
}

function applyDefaults(transaction, merchant) {
  return {
    ...transaction,
    title: merchant.defaultTitle || transaction.title,
    description: merchant.defaultDescription || transaction.description,
    categoryId: merchant.categoryId || transaction.categoryId,
    tagIds: [...new Set([...transaction.tagIds, ...merchant.tagIds])],
  };
}

function getScope(statements) {
  return statements.flatMap(({ period, occurrences }) => {
    const ranges = new Map();
    for (const { accountKey, row } of occurrences) {
      const range = ranges.get(accountKey) ?? { accountKey, from: row.date, to: row.date };
      if (row.date < range.from) range.from = row.date;
      if (row.date > range.to) range.to = row.date;
      ranges.set(accountKey, range);
    }
    return [...ranges.values()].map((range) => period ? { ...range, ...period } : range);
  });
}

function isInScope(source, scope) {
  return scope.some(({ accountKey, from, to }) =>
    source.accountKey === accountKey && source.row.date >= from && source.row.date <= to,
  );
}

function merchantStrength(source, merchant, helper, exactMerchantId) {
  const name = getMerchantKey(helper.merchantAlias);
  if (name === source.aliasKey || (merchant && exactMerchantId === merchant.id)) return 2;
  const known = merchant ? [source.aliasKey, ...[merchant.name, ...merchant.aliases].map(getMerchantKey)] : [source.aliasKey];
  const lookup = (key) => key.replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const helperName = lookup(name);
  return Number(known.some((key) => {
    const alias = lookup(key);
    return similarMerchantKeys(alias, helperName) ||
      (Math.min(alias.length, helperName.length) >= 5 &&
        (helperName.startsWith(`${alias} `) || alias.startsWith(`${helperName} `)));
  }));
}

function keepBest(index, key, option) {
  const previous = index.get(key);
  if (!previous || previous[0].score < option.score) index.set(key, [option]);
  else if (previous[0].score === option.score) previous.push(option);
}

function applyPreviewEdits(review, edits, sources, scope) {
  const edited = new Map();
  if (!edits?.length) return edited;

  const rows = new Map(review.rows.map((row) => [previewRowKey(row), row]));
  const transactions = new Map(review.transactionHistory.map((transaction) => [transaction.id, transaction]));
  const merchants = new Map(review.merchants.map((merchant) => [merchant.id, merchant]));
  const owners = new Map(review.transactionHistory.flatMap((transaction) =>
    (transaction.helperIds ?? []).map((id) => [id, transaction.id]),
  ));
  for (const { key, details, helperIds, keepHelperReview, tagChanges } of edits) {
    const row = rows.get(key);
    const id = row?.transactionId ?? (key.startsWith("enrichment:") ? key.slice("enrichment:".length) : undefined);
    const transaction = transactions.get(id);
    const merchant = merchants.get(transaction?.merchantId);
    // A manual edit protects the time but can still inherit updated defaults during enrichment.
    const base = transaction && merchant && !transaction.enriched && isInScope(sources.get(transaction.sourceIds[0]), scope)
      ? applyDefaults(transaction, merchant) : transaction;
    const changes = tagChanges ? {
      ...details,
      tagIds: [...new Set([
        ...(base?.tagIds ?? row?.source.tagIds ?? []).filter((tagId) => !tagChanges.removedIds.includes(tagId)),
        ...tagChanges.addedIds,
      ])],
    } : details;
    if (row) row.edit = changes;
    if (transaction && !transaction.deleted) {
      edited.set(id, keepHelperReview);
      const links = [...new Set([...(transaction.helperIds ?? []), ...helperIds.filter((link) => !owners.has(link) || owners.get(link) === id)])];
      for (const link of links) owners.set(link, id);
      transactions.set(id, {
        ...base, ...changes,
        ...(details.corrections && { corrections: { ...transaction.corrections, ...details.corrections } }),
        ...(links.length && { helperIds: links }),
      });
    }
  }
  review.transactionHistory = [...transactions.values()];
  return edited;
}

export function reviewImport(workspace) {
  const { pendingStatements, sources, ...review } = reviewStatementImports(workspace);
  const request = workspace.pendingImport?.enrichment;
  const scope = request ? getScope(pendingStatements) : [];
  const excluded = new Set(workspace.pendingImport?.excludedRowKeys);
  const edits = workspace.pendingImport?.edits?.filter(({ key }) => !excluded.has(key));
  const edited = applyPreviewEdits(review, edits, sources, scope);
  if (!request) return { ...review, sources, enrichmentRows: [] };

  const directory = createMerchantDirectory(review.merchants);
  const byFacts = new Map();
  for (const helper of workspace.helpers.slice(0, request.helperCount)) {
    const { date, time, spentFrom, currency, amount, direction } = helper;
    if (!date || !time || !spentFrom || !direction) continue;
    const key = matchKey(date, direction, currency, amount);
    if (!byFacts.has(key)) byFacts.set(key, []);
    byFacts.get(key).push(helper);
  }

  const reserved = new Map();
  for (const transaction of review.transactionHistory) {
    for (const id of transaction.helperIds ?? []) reserved.set(id, transaction.id);
  }
  const entries = new Map();
  const bestAccountMatch = new Map();
  const enrichmentRows = [];
  const previewByTransaction = new Map();
  const excludedStatementTransactions = new Set();
  for (const row of review.rows) {
    if (!row.transactionId) continue;
    if (row.excluded) excludedStatementTransactions.add(row.transactionId);
    else if (!previewByTransaction.has(row.transactionId)) previewByTransaction.set(row.transactionId, row);
  }
  for (const transaction of review.transactionHistory) {
    if (transaction.deleted || transaction.merchantId === undefined) continue;
    const source = sources.get(transaction.sourceIds[0]);
    const updateRow = { source, transactionId: transaction.id, outcome: "update" };
    if (excluded.has(previewRowKey(updateRow))) {
      enrichmentRows.push({ ...updateRow, excluded: true });
      continue;
    }
    if (excludedStatementTransactions.has(transaction.id) && !previewByTransaction.has(transaction.id)) continue;
    const eligible = (!transaction.enriched || edited.get(transaction.id)) && isInScope(source, scope);
    const { date, accountTag, direction, currency } = source.row;
    const key = matchKey(date, direction, currency, source.amountInMinorUnits);
    const merchant = directory.byId.get(transaction.merchantId);
    const candidates = (byFacts.get(key) ?? []).map((helper) => {
      const sameAccount = getMerchantKey(helper.spentFrom) === getMerchantKey(accountTag);
      const strength = merchantStrength(source, merchant, helper, directory.exactMerchantId(helper.merchantAlias));
      if (sameAccount) bestAccountMatch.set(helper.id, Math.max(strength, bestAccountMatch.get(helper.id) ?? 0));
      // Prefer merchant evidence first; account and original time only break ties.
      const score = strength * 4 + Number(sameAccount) * 2 + Number(source.time === helper.time);
      return { id: transaction.id, helper, sameAccount, strength, score };
    });
    entries.set(transaction.id, { transaction, source, eligible, candidates });
  }

  function choicesFor(entry) {
    const { transaction, candidates } = entry;
    const own = new Set(transaction.helperIds ?? []);
    return candidates.filter(({ helper, sameAccount, strength }) => {
      if (own.has(helper.id)) return true;
      if (own.size || (reserved.has(helper.id) && reserved.get(helper.id) !== transaction.id)) return false;
      return sameAccount || strength > (bestAccountMatch.get(helper.id) ?? -1);
    });
  }

  // Reserve explicitly selected helper occurrences before automatically matching any other row.
  for (const [id, entry] of entries) {
    const choice = request.decisions?.[id];
    if (entry.eligible && choicesFor(entry).some(({ helper }) => helper.id === choice) && !reserved.has(choice)) {
      reserved.set(choice, id);
    }
  }

  // A helper must be the unique best candidate on both sides. An account disagreement always needs review.
  const byTransaction = new Map();
  const byHelper = new Map();
  for (const [id, entry] of entries) {
    if (entry.eligible && request.decisions?.[id] && request.decisions[id] !== "skip") continue;
    for (const option of choicesFor(entry)) {
      keepBest(byTransaction, id, option);
      keepBest(byHelper, option.helper.id, option);
    }
  }
  const matched = new Map();
  for (const [id, [option, another]] of byTransaction) {
    if (!option.sameAccount || another || byHelper.get(option.helper.id).length !== 1 || byHelper.get(option.helper.id)[0].id !== id) continue;
    if (!entries.get(id).eligible || request.decisions?.[id]) continue;
    matched.set(id, option.helper);
    if (!edited.has(id)) reserved.set(option.helper.id, id);
  }
  const updates = new Map();

  for (const [id, entry] of entries) {
    const { transaction, source } = entry;
    if (!entry.eligible) {
      if (edited.has(id) && !previewByTransaction.has(id)) {
        enrichmentRows.push({ source, transactionId: id, outcome: "update" });
      }
      continue;
    }
    const manual = edited.has(id);
    const decision = request.decisions?.[id];
    const choices = choicesFor(entry).map(({ helper }) => helper);
    const match = decision ? choices.find((helper) => helper.id === decision) : matched.get(id);
    const conflict = decision !== "skip" && !match && (Boolean(decision) || choices.length > 0);
    const applied = match && (!manual || decision);
    let updated = transaction;
    if (!conflict) {
      const merchant = directory.byId.get(transaction.merchantId);
      if (!manual && merchant) updated = applyDefaults(transaction, merchant);
      if (applied) {
        updated = {
          ...updated,
          ...(!manual && { time: match.time, timeSource: "actual", enriched: true }),
          helperIds: [...new Set([...(transaction.helperIds ?? []), match.id])],
        };
      }
      updates.set(id, updated);
    }

    const row = previewByTransaction.get(id);
    const result = {
      enrichmentStatus: conflict ? "conflict" : applied ? "enriched" : "unmatched",
      helperCandidates: conflict ? choices : [],
    };
    if (row) Object.assign(row, result);
    else enrichmentRows.push({ source, transactionId: id, outcome: "update", ...result });
  }

  return {
    ...review,
    transactionHistory: review.transactionHistory.map((transaction) => updates.get(transaction.id) ?? transaction),
    enrichmentRows,
  };
}
