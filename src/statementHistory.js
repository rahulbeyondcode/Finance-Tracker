import { createMerchantDirectory, merchantDefaults } from "./merchantData.js";
import { getMerchantKey, normalizeTransactionTime, toMinorUnits, UNASSIGNED_MERCHANT } from "./transactionData.js";

function originalText(value) {
  return typeof value === "string" && value.trim() ? value : "";
}

export function getIncludedStatementRows({ transactions, excludedRowIndexes }) {
  const excluded = new Set(excludedRowIndexes);
  return transactions.flatMap((transaction, index) => excluded.has(index) ? [] : [{ transaction, index }]);
}

export function getStatementOccurrences(statement) {
  const { id, parserId, currency, sourceFile, sourceParserName, issuer, accountId, defaultTagIds = [] } = statement;
  return getIncludedStatementRows(statement).map(({ transaction, index }) => {
    const original = statement.originalParsedData.transactions[index];
    const merchantAlias = originalText(original.paidTo) || transaction.description;
    const spentFrom = originalText(original.spentFrom);
    const account = originalText(original.accountId) || originalText(accountId);
    const { accountTag = sourceParserName, tagIds = [] } = statement.rowTags?.[index] ?? {};
    const accountKey = JSON.stringify([
      account && issuer ? ["issuer", getMerchantKey(issuer)] : ["parser", parserId],
      account.trim(), getMerchantKey(accountTag),
    ]);
    const row = { ...transaction, accountTag, currency, parserId, parserName: sourceParserName, sourceFile };
    const { date, direction, reference, balance, amount, time } = row;
    const amountInMinorUnits = toMinorUnits(amount).toString();
    return {
      id: `${id}:${index}`,
      rowNumber: index + 1,
      row,
      original,
      merchantAlias,
      spentFrom,
      accountKey,
      accountId: account.trim(),
      issuer: originalText(original.issuer) || originalText(issuer),
      tagIds: [...new Set([...defaultTagIds, ...tagIds])],
      defaultTagIds,
      time: normalizeTransactionTime(time),
      amountInMinorUnits,
      balance: balance == null ? null : toMinorUnits(balance),
      reference: reference?.trim() ?? "",
      factsKey: JSON.stringify([accountKey, date, direction, currency, amountInMinorUnits]),
      aliasKey: getMerchantKey(merchantAlias),
      referenceKey: reference && JSON.stringify([accountKey, date, direction, reference.trim()]),
    };
  });
}

function newTransaction(source, merchant) {
  const defaults = merchantDefaults(merchant);
  return {
    id: source.id,
    sourceIds: [source.id],
    time: source.time || "00:00",
    timeSource: source.time ? "actual" : "assumed",
    enriched: false,
    merchantId: merchant?.id,
    ...defaults,
    tagIds: [...new Set([...source.tagIds, ...defaults.tagIds])],
  };
}

export function getHistoryRows({ imports, parsers, transactionHistory }) {
  const sources = new Map(imports.flatMap(getStatementOccurrences).map((source) => [source.id, source]));
  const parserNames = new Map(parsers.map(({ id, name }) => [id, name]));
  return transactionHistory.filter(({ deleted }) => !deleted).map((transaction) => {
    const source = sources.get(transaction.sourceIds[0]);
    const parserName = parserNames.get(source.row.parserId) ?? source.row.parserName;
    const { id, time, timeSource, enriched, merchantId, title, description, categoryId, tagIds } = transaction;
    return {
      ...source.row,
      ...transaction.corrections,
      id,
      time,
      timeSource,
      enriched,
      merchantId: merchantId ?? UNASSIGNED_MERCHANT,
      title,
      description,
      categoryId,
      tagIds,
      merchantAlias: source.merchantAlias,
      spentFrom: source.spentFrom || parserName,
      parserName,
      originalParsedData: { parserId: source.row.parserId, parser: source.row.parserName ?? parserName, data: source.original },
    };
  });
}

export function previewRowKey(row) {
  return row.outcome === "update" ? `enrichment:${row.transactionId}` : row.source.id;
}

export function getPendingStatements({ imports, pendingImport }) {
  const archived = new Map(imports.map((statement) => [statement.id, statement]));
  return (pendingImport?.statements ?? []).map((entry) => {
    if (!entry.replay) return entry;
    return { ...archived.get(entry.id), issues: [] };
  });
}

function matchEvidence(incoming, saved, merchantId, savedMerchantId) {
  const sameMerchant = incoming.aliasKey === saved.aliasKey || (merchantId && merchantId === savedMerchantId);
  if (incoming.factsKey !== saved.factsKey || !sameMerchant) {
    return incoming.referenceKey && incoming.referenceKey === saved.referenceKey ? "conflict" : "";
  }
  if (incoming.reference && saved.reference && incoming.reference !== saved.reference) return "";
  if (incoming.time && saved.time && incoming.time !== saved.time) return "";

  const strong = Boolean(incoming.reference && saved.reference || incoming.time && saved.time);
  if (incoming.balance !== null && saved.balance !== null && incoming.balance !== saved.balance) {
    return strong ? "conflict" : "";
  }
  return strong ? "strong" : "possible";
}

function addToIndex(index, key, value) {
  const items = index.get(key) ?? [];
  items.push(value);
  index.set(key, items);
}

function getCandidates(source, merchantId, factsIndex, referenceIndex) {
  const candidates = new Map();
  const related = [
    ...(factsIndex.get(source.factsKey) ?? []),
    ...(referenceIndex.get(source.referenceKey) ?? []),
  ];
  for (const { observation, transactionId, merchantId: savedMerchantId } of related) {
    const evidence = matchEvidence(source, observation, merchantId, savedMerchantId);
    if (!evidence) continue;
    const previous = candidates.get(transactionId);
    if (!previous || previous.evidence === "possible" || evidence === "conflict") {
      candidates.set(transactionId, { transactionId, observation, evidence });
    }
  }
  return [...candidates.values()];
}

export function reviewStatementImports(workspace) {
  const { imports, transactionHistory, pendingImport, merchants } = workspace;
  const directory = createMerchantDirectory(merchants);
  const archivedOccurrences = new Map(imports.map((statement) => [statement.id, getStatementOccurrences(statement)]));
  // Replayed statements use the same normalized occurrences as the archive.
  const pendingStatements = getPendingStatements(workspace).map((statement) => ({
    period: statement.period,
    occurrences: archivedOccurrences.get(statement.id) ?? getStatementOccurrences(statement),
  }));
  const sources = new Map([...archivedOccurrences.values()].flat().map((source) => [source.id, source]));
  const records = new Map(transactionHistory.map((transaction) => [transaction.id, transaction]));
  const owners = new Map();
  const facts = new Map();
  const references = new Map();
  const rows = [];
  const excluded = new Set(pendingImport?.excludedRowKeys);

  function indexSource(source, transactionId) {
    sources.set(source.id, source);
    owners.set(source.id, transactionId);
    const observation = { observation: source, transactionId, merchantId: records.get(transactionId).merchantId };
    addToIndex(facts, source.factsKey, observation);
    if (source.referenceKey) addToIndex(references, source.referenceKey, observation);
  }

  function link(row, transactionId) {
    const transaction = records.get(transactionId);
    row.outcome = transaction.deleted ? "restored" : "duplicate";
    row.transactionId = transactionId;
    const { date, amount, currency, direction } = sources.get(transaction.sourceIds[0]).row;
    row.transactionFacts = { date, amount, currency, direction };
    const source = row.source;
    const existing = owners.has(source.id);
    if (!existing || transaction.deleted) {
      records.set(transactionId, {
        ...transaction,
        deleted: false,
        sourceIds: existing ? transaction.sourceIds : [...transaction.sourceIds, source.id],
        ...(!existing && source.defaultTagIds.length && {
          tagIds: [...new Set([...transaction.tagIds, ...source.defaultTagIds])],
        }),
      });
    }
  }

  for (const transaction of records.values()) {
    for (const sourceId of transaction.sourceIds) indexSource(sources.get(sourceId), transaction.id);
  }

  for (const { occurrences } of pendingStatements) {
    const used = new Set();
    const entries = occurrences.map((source) => {
      if (excluded.has(source.id)) {
        return { source, candidates: [], outcome: "excluded", excluded: true, transactionId: owners.get(source.id) };
      }
      const { merchant } = directory.match(source.merchantAlias, pendingImport.merchantDecisions?.[source.id]);
      return { source, candidates: getCandidates(source, merchant?.id, facts, references) };
    });

    // Replay a known source occurrence or apply an explicit decision before making any automatic pairing.
    for (const row of entries) {
      if (row.excluded) continue;
      const { source, candidates } = row;
      const linked = owners.get(source.id);
      const decision = pendingImport.decisions?.[source.id];
      if (decision === "separate") row.outcome = "new";
      const target = linked ?? candidates.find(({ transactionId }) => transactionId === decision)?.transactionId;
      if (target && !used.has(target)) {
        link(row, target);
        used.add(target);
      }
    }

    // Strong evidence gets the first opportunity. Both the row and the occurrence must have one clear match.
    for (const evidence of ["strong", "possible"]) {
      const proposals = new Map();
      const claims = new Map();
      for (const row of entries) {
        if (row.outcome) continue;
        const available = row.candidates.filter(({ transactionId }) => !used.has(transactionId));
        if (pendingImport.decisions?.[row.source.id] || available.some((candidate) => candidate.evidence === "conflict")) {
          for (const { transactionId } of available) addToIndex(claims, transactionId, row);
          continue;
        }
        const choices = available.some((candidate) => candidate.evidence === "strong")
          ? available.filter((candidate) => candidate.evidence === "strong")
          : available;
        if (choices[0]?.evidence !== evidence) continue;
        proposals.set(row, choices);
        for (const { transactionId } of choices) addToIndex(claims, transactionId, row);
      }
      for (const [row, choices] of proposals) {
        const { transactionId } = choices[0];
        if (choices.length === 1 && claims.get(transactionId).length === 1) {
          link(row, transactionId);
          used.add(transactionId);
        }
      }
    }

    for (const row of entries) {
      const { source } = row;
      row.candidates = row.candidates.filter(({ transactionId }) => !used.has(transactionId));
      if (!row.outcome) {
        row.outcome = row.candidates.length || pendingImport.decisions?.[source.id] ? "conflict" : "new";
      }
      if (row.outcome === "new") {
        const match = directory.match(source.merchantAlias, pendingImport.merchantDecisions?.[source.id]);
        row.merchantBlocker = match.blocker;
        row.merchantCandidates = match.candidates;
        const merchant = match.blocker ? null : match.merchant ?? directory.create(source);
        row.transactionId = source.id;
        records.set(source.id, newTransaction(source, merchant));
      }
      rows.push(row);
    }

    // Index the statement after pairing its rows so two entries in one statement never collapse into one.
    for (const { source, transactionId, excluded: skipped } of entries) {
      if (!skipped && transactionId && !owners.has(source.id)) indexSource(source, transactionId);
    }
  }

  return {
    rows, transactionHistory: [...records.values()], merchants: [...directory.byId.values()], sources,
    pendingStatements: pendingStatements.map(({ period, occurrences }) => ({
      period, occurrences: occurrences.filter(({ id }) => !excluded.has(id)),
    })),
  };
}
