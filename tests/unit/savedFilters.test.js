import assert from "node:assert/strict";
import test from "node:test";
import { applyFilter, clearFilter, isFilterActive, readFilter, replaceFilterMerchants } from "../../src/savedFilters.js";

const page = (text) => new URLSearchParams(text);

test("saves only filter choices, in a stable order", () => {
  const filter = readFilter(page("tag=b&sort=highest&selection=x&result=new&tag=a&dates=all"), "  fresh   market ", false);
  assert.deepEqual(filter, { search: "fresh market", params: "tag=a&tag=b&sort=highest", dates: null });
  assert.equal(isFilterActive(filter, page("sort=highest&tag=a&tag=b"), "Fresh Market"), true);
  assert.equal(isFilterActive(filter, page("sort=highest&tag=a"), "Fresh Market"), false);
});

test("keeps the dates on screen unless the filter saved its own", () => {
  const current = page("from=2026-09-01&through=2026-09-30&parser=p");
  const base = { search: "", params: "tag=main" };
  assert.equal(applyFilter({ ...base, dates: null }, current).toString(), "from=2026-09-01&through=2026-09-30&tag=main");
  assert.equal(applyFilter({ ...base, dates: "" }, current).toString(), "tag=main");
  assert.equal(applyFilter({ ...base, dates: "dates=all" }, current).toString(), "dates=all&tag=main");
  assert.equal(clearFilter({ ...base, dates: null }, current).toString(), "from=2026-09-01&through=2026-09-30");
  assert.equal(clearFilter({ ...base, dates: "dates=all" }, page("dates=all&tag=main")).toString(), "");
});

test("moves filters to the merchant that others were merged into", () => {
  const filters = [{ id: "1", params: "merchant=old&sort=lowest" }, { id: "2", params: "tag=old" }];
  const updated = replaceFilterMerchants(filters, new Set(["old", "new"]), "new");
  assert.deepEqual(updated, [{ id: "1", params: "merchant=new&sort=lowest" }, filters[1]]);
});
