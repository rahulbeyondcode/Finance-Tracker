import { getMerchantKey } from "./transactionData.js";

export function uniqueAliases(values) {
  const aliases = new Map();
  for (const value of values) {
    const alias = value.trim();
    const key = getMerchantKey(alias);
    if (key && !aliases.has(key)) aliases.set(key, alias);
  }
  return [...aliases.values()];
}

export function merchantName(merchant) {
  return merchant.nickname || merchant.name;
}

// A choice for the searchable merchant picker, found by nickname, original name or alias.
export function merchantOption({ id, name, nickname, aliases }) {
  return {
    id,
    title: nickname ? `${nickname} (${name})` : name,
    searchText: [nickname, name, ...aliases].join(" "),
  };
}

export function merchantDraft(merchant) {
  return {
    nickname: merchant.nickname,
    defaultTitle: merchant.defaultTitle,
    defaultDescription: merchant.defaultDescription,
    aliases: merchant.aliases,
    fields: merchant.fields,
    categoryId: merchant.categoryId,
    tagIds: merchant.tagIds,
    newLabels: { categories: [], tags: [] },
  };
}

export function merchantDefaults(merchant) {
  return {
    title: merchant?.defaultTitle ?? "",
    description: merchant?.defaultDescription ?? "",
    categoryId: merchant?.categoryId ?? "",
    tagIds: merchant?.tagIds ?? [],
  };
}

function editDistance(left, right) {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= right.length; j += 1) {
      current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + Number(left[i - 1] !== right[j - 1]));
    }
    previous = current;
  }
  return previous[right.length];
}

export function similarMerchantKeys(left, right) {
  const shorter = Math.min(left.length, right.length);
  const limit = shorter >= 10 ? 2 : 1;
  return shorter >= 5 && Math.abs(left.length - right.length) <= limit && editDistance(left, right) <= limit;
}

export function createMerchantDirectory(merchants) {
  const byId = new Map(merchants.map((merchant) => [merchant.id, merchant]));
  const exact = new Map();
  const fuzzyAliases = [];

  function index(merchant, allowFuzzy) {
    for (const alias of uniqueAliases([merchant.name, ...merchant.aliases])) {
      const key = getMerchantKey(alias);
      const ids = exact.get(key) ?? [];
      exact.set(key, [...ids, merchant.id]);
      if (allowFuzzy) fuzzyAliases.push({ key, id: merchant.id });
    }
  }

  for (const merchant of merchants) index(merchant, true);

  function match(alias, decision) {
    const key = getMerchantKey(alias);
    const candidates = exact.get(key) ?? [];
    if (candidates.length > 1) {
      return candidates.includes(decision)
        ? { merchant: byId.get(decision) }
        : { blocker: "alias-conflict", candidates };
    }
    if (candidates.length === 1) return { merchant: byId.get(candidates[0]) };
    if (decision !== "new" && byId.has(decision)) return { merchant: byId.get(decision) };
    if (!decision && key.length >= 5) {
      const near = new Set();
      for (const { key: known, id } of fuzzyAliases) {
        if (similarMerchantKeys(key, known)) near.add(id);
      }
      if (near.size) return { blocker: "fuzzy", candidates: [...near] };
    }
    return {};
  }

  function create(source) {
    const merchant = {
      id: `merchant:${source.id}`,
      name: source.merchantAlias,
      nickname: "",
      aliases: [],
      defaultTitle: "",
      defaultDescription: "",
      categoryId: "",
      tagIds: [],
      fields: [],
    };
    byId.set(merchant.id, merchant);
    index(merchant, false);
    return merchant;
  }

  function exactMerchantId(alias) {
    const ids = exact.get(getMerchantKey(alias));
    return ids?.length === 1 ? ids[0] : undefined;
  }

  return { match, create, byId, exactMerchantId };
}
