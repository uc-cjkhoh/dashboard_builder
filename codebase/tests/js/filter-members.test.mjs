import test from "node:test";
import assert from "node:assert/strict";
import { memberMode, memberValues, isTicked, isAll, withTicked, matchesSearch, tickPatch, selectionFilters }
  from "../../src/DashboardBuilder/Features/Dashboard/filter-members.js";
import { makeSelection, toggleMark } from "../../src/DashboardBuilder/Features/Dashboard/selection-model.js";

const F = (op, extra = {}) => ({ db: "d", table: "orders", column: "region", category: "text", op, ...extra });
const key = (column, value, kind = "text") => ({ db: "d", table: "orders", column, value, kind });
const sel = (...keys) => makeSelection(keys[0], keys[0].column, String(keys[0].value), keys.slice(1).map((k) => ({ ...k, name: k.column, text: String(k.value) })));
const cat = (db, table, column) => ({ region: "text", channel: "text", qty: "numeric", active: "boolean", day: "temporal" }[column] ?? "text");

test("memberMode: lists and single values on a text field read as Keep / Exclude; everything else has no member list", () => {
  assert.equal(memberMode(F("in", { values: ["EU"] })), "keep");
  assert.equal(memberMode(F("in", { values: [] })), "keep");
  assert.equal(memberMode(F("notin", { values: ["EU"] })), "exclude");
  assert.equal(memberMode(F("=", { value: "EU" })), "keep");
  assert.equal(memberMode(F("!=", { value: "EU" })), "exclude");
  assert.equal(memberMode(F("=", { value: "" })), null);                       // a blank text `=` keeps its text box
  assert.equal(memberMode(F("=", { value: "5", category: "numeric" })), null);  // a number's `=` keeps its number box
  for (const op of ["contains", "between", "top", ">"]) assert.equal(memberMode(F(op, { value: "x", values: ["a", "b"] })), null);
  assert.equal(memberMode(F("=", { value: "a", param: "p1" })), null);                  // a parameter-bound or calculated `=` keeps its own editor
  assert.equal(memberMode(F("!=", { value: "a", calc: "calc1" })), null);
  assert.equal(memberMode(F("in", { values: ["a"], calc: "calc1" })), "keep");           // a calculated field's `in` list was a checklist before and stays one
});

test("memberValues: the list, or the one value as a string", () => {
  assert.deepEqual(memberValues(F("in", { values: ["EU", "US"] })), ["EU", "US"]);
  assert.deepEqual(memberValues(F("!=", { value: "EU" })), ["EU"]);
  assert.deepEqual(memberValues(F("=", { value: "" })), []);
  assert.deepEqual(memberValues(F("in")), []);
});

test("a ticked member is a SELECTED one in both modes (D190): Include shows it, Exclude removes it", () => {
  const members = ["EU", "US", "APAC"];
  for (const mode of ["keep", "exclude"]) {
    assert.deepEqual(members.filter((m) => isTicked(mode, ["EU"], m)), ["EU"], mode);
    assert.deepEqual(members.filter((m) => isTicked(mode, [], m)), [], mode + ": nothing selected");
  }
});

test("withTicked: a tick adds the member, an untick takes it out, in either mode; the input is never changed", () => {
  const vals = ["EU"];
  for (const mode of ["keep", "exclude"]) {
    assert.deepEqual(withTicked(mode, vals, "US", true), ["EU", "US"], mode);
    assert.deepEqual(withTicked(mode, vals, "EU", false), [], mode);
    assert.deepEqual(withTicked(mode, vals, "EU", true), ["EU"], mode + ": already there, no duplicate");
  }
  assert.deepEqual(vals, ["EU"]);
});

test("isAll: the (All) row is checked while nothing is selected, so the filter restricts nothing", () => {
  assert.equal(isAll([]), true);
  assert.equal(isAll(["EU"]), false);
  assert.equal(isAll(memberValues(F("in"))), true);                    // a new, empty list
  assert.equal(isAll(memberValues(F("=", { value: "" }))), true);
});

test("matchesSearch: a case-insensitive contains on the shown label or the raw value; no text matches all", () => {
  assert.equal(matchesSearch("Asia Pacific", "APAC", ""), true);
  assert.equal(matchesSearch("Asia Pacific", "APAC", "  "), true);
  assert.equal(matchesSearch("Asia Pacific", "APAC", "pac"), true);
  assert.equal(matchesSearch("Asia Pacific", "APAC", "apac"), true);     // the raw value matches too
  assert.equal(matchesSearch("Asia Pacific", "APAC", "eu"), false);
  assert.equal(matchesSearch("—", "", "x"), false);
  assert.equal(matchesSearch(null, null, "x"), false);
});

test("tickPatch: Keep writes `in`, Exclude writes `notin`, both over the list", () => {
  assert.deepEqual(tickPatch("keep", ["EU"]), { op: "in", values: ["EU"] });
  assert.deepEqual(tickPatch("exclude", ["EU", "US"]), { op: "notin", values: ["EU", "US"] });
});

test("selectionFilters, Keep only: a text key is an `in` list, one filter per key, appended to the sheet's own", () => {
  const own = [F("in", { column: "status", values: ["open"] })];
  const r = selectionFilters(sel(key("region", "EU"), key("channel", "app")), "keep", own, cat, 8);
  assert.equal(r.ok, true);
  assert.deepEqual(r.filters, [...own,
    { db: "d", table: "orders", column: "region", category: "text", op: "in", values: ["EU"] },
    { db: "d", table: "orders", column: "channel", category: "text", op: "in", values: ["app"] }]);
  assert.equal(own.length, 1); // never mutates the sheet's list
});
test("selectionFilters, Exclude: a one-key mark is a `not in` list; several keys are ONE `notmark` filter (NOT (a AND b), D189)", () => {
  assert.deepEqual(selectionFilters(sel(key("region", "EU")), "exclude", [], cat, 8).filters, [{ db: "d", table: "orders", column: "region", category: "text", op: "notin", values: ["EU"] }]);
  const r = selectionFilters(sel(key("region", "EU"), key("channel", "app")), "exclude", [F("in", { column: "status", values: ["open"] })], cat, 8);
  assert.equal(r.ok, true); assert.equal(r.filters.length, 2);
  const [, m] = r.filters;
  assert.deepEqual([m.op, m.column, m.category, m.marks.map((x) => [x.column, x.value, x.kind])], ["notmark", "region", "text", [["region", "EU", "text"], ["channel", "app", "text"]]]); // never one `not in` per key: that would also drop every other channel of EU
  const again = selectionFilters(sel(key("region", "EU"), key("channel", "app")), "exclude", r.filters, cat, 8);
  assert.equal(again.filters.length, 2, "excluding the same mark twice adds nothing");
  assert.equal(selectionFilters(sel(key("region", "EU"), key("channel", "app")), "exclude", Array.from({ length: 8 }, (_, i) => F("in", { column: `c${i}`, values: ["x"] })), cat, 8).ok, false, "over the filter limit");
  assert.equal(selectionFilters(sel(key("region", "EU"), { ...key("day", "x"), kind: null }), "exclude", [], cat, 8).ok, false, "a key with no kind can't be compared");
  assert.equal(selectionFilters(sel(key("region", "EU"), key("channel", null)), "exclude", [], cat, 8).ok, false, "an empty key can't be excluded as a whole");
});
test("selectionFilters: Exclude folds into the field's own `not in` (one card per field); Keep only replaces the field's own `in`", () => {
  const out = selectionFilters(sel(key("region", "US")), "exclude", [F("notin", { values: ["EU"] })], cat, 8);
  assert.deepEqual(out.filters.map((f) => [f.op, f.values]), [["notin", ["EU", "US"]]]);
  const keep = selectionFilters(sel(key("region", "US")), "keep", [F("in", { values: ["EU", "AP"] })], cat, 8);
  assert.deepEqual(keep.filters.map((f) => [f.op, f.values]), [["in", ["US"]]]);
  const single = selectionFilters(sel(key("region", "US")), "exclude", [F("!=", { value: "EU" })], cat, 8); // a single `!=` reads as Exclude too, and becomes the list
  assert.deepEqual(single.filters.map((f) => [f.op, f.values, f.value]), [["notin", ["EU", "US"], undefined]]);
  const other = selectionFilters(sel(key("region", "US")), "exclude", [F("in", { values: ["EU"] })], cat, 8); // the other mode is its own filter
  assert.equal(other.filters.length, 2);
});
test("selectionFilters: a whole-number key is a list; a true/false or date key is a plain `=` / `!=` that must pass checkFilter", () => {
  assert.deepEqual(selectionFilters(sel(key("qty", "3", "number")), "keep", [], cat, 8).filters, [{ db: "d", table: "orders", column: "qty", category: "numeric", op: "in", values: ["3"] }]);
  assert.deepEqual(selectionFilters(sel(key("active", "true", "boolean")), "exclude", [], cat, 8).filters, [{ db: "d", table: "orders", column: "active", category: "boolean", op: "!=", value: "true" }]);
  assert.equal(selectionFilters(sel(key("day", "2024-01-05", null)), "keep", [], cat, 8).filters[0].op, "=");
  const bad = selectionFilters(sel(key("day", "Jan 2024", null)), "keep", [], cat, 8); // a bucket label no date filter can hold
  assert.equal(bad.ok, false);
});
test("selectionFilters: nothing is half-applied over the filter limit, and a plain highlight or a valueless mark is refused", () => {
  const full = Array.from({ length: 7 }, (_, i) => F("in", { column: `c${i}`, values: ["x"] }));
  assert.equal(selectionFilters(sel(key("region", "EU"), key("channel", "app")), "keep", full, cat, 8).ok, false);
  assert.equal(selectionFilters(sel(key("region", "EU")), "keep", full, cat, 8).ok, true);
  assert.equal(selectionFilters(sel(key("region", "EU")), null, [], cat, 8).ok, false);
  assert.equal(selectionFilters(sel(key("region", null)), "keep", [], cat, 8).ok, false);
});

// --- a selection of several marks (D192) ---------------------------------------------------------------------------------------------------------------------
const several = (...sels) => sels.reduce((acc, m) => (acc ? toggleMark(acc, m).selection : m), null);
test("selectionFilters, several marks, Keep only on one key: one `in` list holding every selected value", () => {
  const r = selectionFilters(several(sel(key("region", "EU")), sel(key("region", "US")), sel(key("region", "APAC"))), "keep", [], cat, 8);
  assert.equal(r.ok, true);
  assert.deepEqual(r.filters.map((f) => [f.column, f.op, f.values]), [["region", "in", ["EU", "US", "APAC"]]]);
});
test("selectionFilters, several marks, Keep only: replaces the field's own Keep list, and leaves other filters alone", () => {
  const own = [F("in", { values: ["old"] }), F("gt", { column: "amount", value: "5" })];
  const r = selectionFilters(several(sel(key("region", "EU")), sel(key("region", "US"))), "keep", own, cat, 8);
  assert.deepEqual(r.filters.map((f) => [f.column, f.op, f.values ?? f.value]), [["region", "in", ["EU", "US"]], ["amount", "gt", "5"]]);
});
test("selectionFilters, several marks in two key columns, Keep only: exact only for every combination, else refused with the reason and nothing changes", () => {
  const m = (r, c) => sel(key("region", r), key("channel", c));
  const grid = several(m("EU", "app"), m("EU", "web"), m("US", "app"), m("US", "web"));
  const ok = selectionFilters(grid, "keep", [], cat, 8);
  assert.deepEqual(ok.filters.map((f) => [f.column, f.values]), [["region", ["EU", "US"]], ["channel", ["app", "web"]]]);
  const own = [F("in", { values: ["x"] })];
  const bad = selectionFilters(several(m("EU", "app"), m("US", "web")), "keep", own, cat, 8);
  assert.equal(bad.ok, false);
  assert.match(bad.error, /every combination/);
});
test("selectionFilters, several marks, Exclude: one key folds into one `not in` list; marks of several keys are one `notmark` each", () => {
  const one = selectionFilters(several(sel(key("region", "EU")), sel(key("region", "US"))), "exclude", [], cat, 8);
  assert.deepEqual(one.filters.map((f) => [f.column, f.op, f.values]), [["region", "notin", ["EU", "US"]]]);
  const m = (r, c) => sel(key("region", r), key("channel", c));
  const two = selectionFilters(several(m("EU", "app"), m("US", "web")), "exclude", [], cat, 8);
  assert.deepEqual(two.filters.map((f) => f.op), ["notmark", "notmark"]);
  assert.deepEqual(two.filters.map((f) => f.marks.map((k) => k.value)), [["EU", "app"], ["US", "web"]]);
});
test("selectionFilters, several marks, Exclude: over the filter budget it refuses and the sheet's filters are untouched", () => {
  const m = (r, c) => sel(key("region", r), key("channel", c));
  const own = Array.from({ length: 7 }, (_, i) => F("gt", { column: "c" + i, value: "1" }));
  const r = selectionFilters(several(m("EU", "app"), m("US", "web")), "exclude", own, cat, 8);
  assert.equal(r.ok, false);
  assert.match(r.error, /at most 8 filters/);
});
test("selectionFilters, several marks: a mark that can't be excluded stops them all", () => {
  const r = selectionFilters(several(sel(key("region", "EU")), sel(key("region", "US", null))), "exclude", [], cat, 8);
  assert.equal(r.ok, true); // a single key of an unknown kind still excludes as a `not in` list; the refusal is for several keys (below)
  const m = (r2, c, kind) => sel(key("region", r2), key("channel", c, kind));
  assert.equal(selectionFilters(several(m("EU", "app"), m("US", "web", null)), "exclude", [], cat, 8).ok, false);
});

test("Keep only / Exclude on a field that has other parts (a wildcard, a top-N) change only its list: the other parts stay (D200)", () => {
  const wild = F("contains", { value: "ea" }), top = F("top", { value: "3", topBy: { db: "d", table: "orders", column: "qty", agg: "sum" } }), list = F("in", { values: ["US"] });
  const keep = selectionFilters(sel(key("region", "EU")), "keep", [list, wild, top], cat, 8);
  assert.ok(keep.ok);
  assert.deepEqual(keep.filters.map((f) => f.op), ["in", "contains", "top"]);
  assert.deepEqual(keep.filters[0].values, ["EU"]); assert.equal(keep.filters[1], wild); assert.equal(keep.filters[2], top);
  const out = selectionFilters(sel(key("region", "EU")), "exclude", [list, wild, top], cat, 8);
  assert.ok(out.ok);
  assert.deepEqual(out.filters.map((f) => f.op), ["in", "contains", "top", "notin"]); // the Exclude list is a part of its own beside the Include list
});
