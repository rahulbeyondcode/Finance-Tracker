const filterKeys = ["parser", "merchant", "tag", "enrichment", "familiarity", "missing", "sort"];
const dateKeys = ["dates", "from", "through"];

// Always lists values in the same order, so equal filters give equal text.
function pick(params, keys) {
  const picked = new URLSearchParams();
  for (const key of keys) {
    for (const value of params.getAll(key).filter(Boolean).sort()) picked.append(key, value);
  }
  return picked.toString();
}

const cleanSearch = (search) => search.trim().replace(/\s+/g, " ");

// `dates` is null when a filter works with whichever dates are on screen. Empty text means the current month.
export function readFilter(params, search, includeDates) {
  return { search: cleanSearch(search), params: pick(params, filterKeys), dates: includeDates ? pick(params, dateKeys) : null };
}

export const isEmptyFilter = ({ search, params, dates }) => !search && !params && !dates;

export function isFilterActive(filter, params, search) {
  const current = readFilter(params, search, filter.dates !== null);
  return !params.has("selection") && current.search.toLowerCase() === filter.search.toLowerCase() &&
    current.params === filter.params && current.dates === filter.dates;
}

export function applyFilter(filter, params) {
  return new URLSearchParams([
    ...new URLSearchParams(filter.dates ?? pick(params, dateKeys)),
    ...new URLSearchParams(filter.params),
  ]);
}

// Turning a filter off also drops its dates, but keeps dates that were chosen separately.
export function clearFilter(filter, params) {
  return applyFilter({ params: "", dates: filter.dates === null ? null : "" }, params);
}

export function replaceFilterMerchants(filters, fromIds, toId) {
  return filters.map((filter) => {
    const params = new URLSearchParams(filter.params);
    if (!fromIds.has(params.get("merchant"))) return filter;
    params.set("merchant", toId);
    return { ...filter, params: pick(params, filterKeys) };
  });
}
