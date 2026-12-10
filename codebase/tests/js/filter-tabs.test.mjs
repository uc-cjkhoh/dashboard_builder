import { test } from "node:test";
import assert from "node:assert/strict";
import { tabsFor, tabOf, switchTab, applyPatch, tabsCover, partWord, DATE_PARTS } from "../../src/DashboardBuilder/Features/Dashboard/filter-tabs.js";
import { opsFor, checkFilter, serverFilter, statFilters, isRanking, OP_LABELS } from "../../src/DashboardBuilder/Features/Dashboard/filter-rules.js";
import { conflicts } from "../../src/DashboardBuilder/Features/Dashboard/filter-hints.js";
import { filterSummary } from "../../src/DashboardBuilder/Features/Dashboard/pill-options.js";
import { cleanFilters } from "../../src/DashboardBuilder/Features/Workbook/workbook-model.js";

const CATS = ["text", "numeric", "temporal", "boolean", "other"];
const base = { db: "d", table: "t", column: "c" };

test("every operator the field allows has a home tab, and a tab hosts nothing the field refuses", () => {
  for (const c of CATS) for (const calc of [false, true]) assert.ok(tabsCover(c, calc), `${c} calc=${calc}`);
});
test("tab ids are unique per category and every tab has a start operator it hosts", () => {
  for (const c of CATS) for (const calc of [false, true]) {
    const tabs = tabsFor(c, { calc });
    assert.equal(new Set(tabs.map((t) => t.id)).size, tabs.length, c);
    for (const t of tabs) assert.ok(t.ops.includes(t.start), `${c}/${t.id}`);
  }
});
test("Tableau's tabs: dimension General / Wildcard / Condition / Top; measure Range of Values / At Least / At Most / Special; date Relative dates / Range of dates / Individual dates", () => {
  const labels = (c, o) => tabsFor(c, o).map((t) => t.label);
  assert.deepEqual(labels("text").slice(0, 4), ["General", "Wildcard", "Condition", "Top"]);
  assert.deepEqual(labels("numeric"), ["General", "Range of Values", "At Least", "At Most", "Special"]);
  assert.deepEqual(labels("temporal").slice(0, 3), ["Relative dates", "Range of dates", "Individual dates"]);
});
test("a calculation has no Top, Condition, Relative dates or Date parts tab", () => {
  const ids = (c) => tabsFor(c, { calc: true }).map((t) => t.id);
  for (const c of CATS) for (const id of ["top", "condition", "relative", "parts"]) assert.ok(!ids(c).includes(id), `${c}/${id}`);
});
test("a filter opens on its operator's home tab; an in / not in over a date part opens on Date parts", () => {
  const tabs = tabsFor("temporal");
  assert.equal(tabOf({ ...base, op: "relative" }, tabs).id, "relative");
  assert.equal(tabOf({ ...base, op: "between" }, tabs).id, "range");
  assert.equal(tabOf({ ...base, op: "in" }, tabs).id, "general");
  assert.equal(tabOf({ ...base, op: "in", part: "monthOfYear", values: ["1"] }, tabs).id, "parts");
  assert.equal(tabOf({ ...base, op: "isnull" }, tabs).id, "special");
  assert.equal(tabOf({ ...base, op: "notmark", marks: [] }, tabs), null);
});
test("every op of every category opens on some tab", () => {
  for (const c of CATS) { const tabs = tabsFor(c); for (const op of opsFor(c)) assert.ok(tabOf({ ...base, op }, tabs), `${c}/${op}`); }
});
test("switching tabs: the operator is kept when the tab hosts it, else the tab's start; the old mode's values go", () => {
  const tabs = tabsFor("numeric"), by = (id) => tabs.find((t) => t.id === id);
  const f = { ...base, category: "numeric", op: "in", values: ["1", "2"] };
  assert.equal(switchTab(f, by("general")).op, "in");                       // same tab: nothing changes
  assert.deepEqual(switchTab(f, by("general")).values, undefined);          // …and nothing is reset (patch carries no values)
  const range = switchTab(f, by("range"));
  assert.deepEqual([range.op, range.values], ["between", ["", ""]]);
  const least = switchTab({ ...base, op: "between", values: ["1", "2"] }, by("atleast"));
  assert.deepEqual([least.op, least.value, least.values], [">=", "", undefined]);
  const keep = switchTab({ ...base, op: ">", value: "5" }, by("atleast")); // > is hosted by At Least and keeps its value
  assert.deepEqual([keep.op, keep.value], [">", undefined]);
  const sp = switchTab({ ...base, op: "=", value: "9" }, by("special"));
  assert.deepEqual([sp.op, sp.value, sp.values], ["isnull", undefined, undefined]);
});
test("switching to Date parts starts a month list; leaving it drops the part and its numbers", () => {
  const tabs = tabsFor("temporal"), by = (id) => tabs.find((t) => t.id === id);
  const f = applyPatch({ ...base, category: "temporal", op: "in", values: ["2024-01-01"] }, switchTab({ ...base, op: "in", values: ["2024-01-01"] }, by("parts")));
  assert.deepEqual([f.op, f.part, f.values], ["in", "monthOfYear", []]);
  const back = applyPatch({ ...f }, switchTab(f, by("general")));
  assert.deepEqual([back.op, back.part, back.values], ["in", undefined, []]);
});
test("switching to Condition keeps a comparison and drops it again on leaving; Top and Condition share topBy", () => {
  const tabs = tabsFor("text"), by = (id) => tabs.find((t) => t.id === id);
  const c = applyPatch({ ...base, op: "in", values: ["a"] }, switchTab({ ...base, op: "in", values: ["a"] }, by("condition")));
  assert.deepEqual([c.op, c.cmp, c.value, c.values], ["condition", ">", "", undefined]);
  c.topBy = { db: "d", table: "t", column: "x", agg: "sum" };
  const t = applyPatch({ ...c }, switchTab(c, by("top")));
  assert.deepEqual([t.op, t.cmp, t.value, t.topBy], ["top", undefined, "", c.topBy]); // rank → rank keeps the measure
  const g = applyPatch({ ...t }, switchTab(t, by("general")));
  assert.equal(g.topBy, undefined);
});

test("null tests are ok with no value; they are labelled", () => {
  for (const op of ["isnull", "notnull"]) { assert.equal(checkFilter({ ...base, category: "numeric", op }).state, "ok"); assert.ok(OP_LABELS[op]); }
});
test("a null test goes to the server with no value", () => {
  assert.deepEqual(serverFilter({ ...base, category: "text", op: "isnull", value: "stale", values: ["x"] }), { db: "d", table: "t", column: "c", op: "isnull", value: "", values: null });
});
test("a by-field condition needs a number, a comparison and a measure", () => {
  const f = { ...base, category: "text", op: "condition", cmp: ">", value: "10", topBy: { db: "d", table: "t", column: "x", agg: "sum" } };
  assert.equal(checkFilter(f).state, "ok");
  assert.equal(checkFilter({ ...f, value: "" }).state, "empty");
  assert.equal(checkFilter({ ...f, value: "abc" }).state, "invalid");
  assert.equal(checkFilter({ ...f, cmp: "between" }).state, "invalid");
  assert.equal(checkFilter({ ...f, topBy: null }).state, "invalid");
  assert.equal(checkFilter({ ...f, cmp: undefined }).state, "ok"); // default >
});
test("a by-field condition goes to the server with cmp, a number and its measure", () => {
  const f = { ...base, category: "text", op: "condition", cmp: "<=", value: " 7 ", topBy: { db: "d", table: "t", column: "x", agg: "avg" } };
  assert.deepEqual(serverFilter(f), { db: "d", table: "t", column: "c", op: "condition", value: "7", values: null, topBy: { db: "d", table: "t", column: "x", agg: "avg" }, cmp: "<=" });
  assert.equal(serverFilter(f, { wireTopBy: () => null }), null);
  assert.deepEqual(serverFilter({ ...f, cmp: undefined }).cmp, ">");
});
test("a date part: whole numbers of the part's range, on a date field only", () => {
  const f = { ...base, category: "temporal", op: "in", part: "monthOfYear", values: ["1", "12"] };
  assert.equal(checkFilter(f).state, "ok");
  assert.equal(checkFilter({ ...f, values: ["13"] }).state, "invalid");
  assert.equal(checkFilter({ ...f, values: ["0"] }).state, "invalid");
  assert.equal(checkFilter({ ...f, values: ["1.5"] }).state, "invalid");
  assert.equal(checkFilter({ ...f, part: "dayOfWeek", values: ["7"] }).state, "ok");
  assert.equal(checkFilter({ ...f, part: "hourOfDay", values: ["0", "23"] }).state, "ok");
  assert.equal(checkFilter({ ...f, part: "bogus" }).state, "invalid");
  assert.equal(checkFilter({ ...f, category: "text" }).state, "invalid");
  assert.equal(serverFilter(f).part, "monthOfYear");
  assert.equal(serverFilter({ ...f, part: undefined }).part, undefined);
});
test("a histogram / box plot read ignores ranking and date-part filters, and counts them", () => {
  const ok = { ...base, category: "text", op: "in", values: ["a"] };
  const part = { ...base, category: "temporal", op: "in", part: "monthOfYear", values: ["1"] };
  const cond = { ...base, category: "text", op: "condition", cmp: ">", value: "1", topBy: { db: "d", table: "t", column: "x", agg: "sum" } };
  const r = statFilters([ok, part, cond, { ...base, category: "text", op: "isnull" }], "d", "t");
  assert.equal(r.apply.length, 2); assert.equal(r.ignored, 2);
});
test("isRanking: top and condition", () => { assert.ok(isRanking("top") && isRanking("condition") && !isRanking("in")); });
test("a pill reads a condition and a part in words", () => {
  assert.equal(filterSummary({ op: "condition", cmp: ">=", value: "5" }), "≥ 5");
  assert.equal(filterSummary({ op: "condition", cmp: ">", value: "" }), "");
  assert.equal(filterSummary({ op: "in", part: "monthOfYear", values: ["3", "4", "5"] }), "March +2");
  assert.equal(filterSummary({ op: "isnull" }), "");
  assert.equal(partWord("dayOfWeek", "1"), "Monday");
  assert.equal(partWord("quarterOfYear", "2"), "Q2");
  assert.equal(partWord("year", "2024"), "2024");
  assert.deepEqual(DATE_PARTS.map((p) => p.id), ["monthOfYear", "dayOfWeek", "quarterOfYear", "hourOfDay", "year"]);
});
test("conflicts: is null clashes with is not null and with a value; is not null clashes only with is null", () => {
  const f = (op, extra = {}) => ({ ...base, category: "text", op, ...extra });
  const clash = (a, b) => conflicts([a, b]).length === 1;
  assert.ok(clash(f("isnull"), f("notnull")));
  assert.ok(clash(f("isnull"), f("in", { values: ["a"] })));
  assert.ok(clash(f("=", { value: "a" }), f("isnull")));
  assert.ok(!clash(f("isnull"), f("notin", { values: ["a"] })));
  assert.ok(!clash(f("notnull"), f("in", { values: ["a"] })));
  assert.ok(!clash(f("isnull"), f("isnull")));
});
test("a saved workbook: new filters survive, malformed parts and comparisons are cleaned", () => {
  const issues = [];
  const topBy = { db: "d", table: "t", column: "x", agg: "sum" };
  const out = cleanFilters([
    { ...base, category: "text", op: "isnull", value: "junk" },
    { ...base, category: "text", op: "condition", cmp: "<", value: "3", topBy },
    { ...base, category: "text", op: "condition", cmp: "bogus", value: "3", topBy },
    { ...base, category: "temporal", op: "in", part: "monthOfYear", values: ["1"] },
    { ...base, category: "temporal", op: "in", part: "month", values: ["1"] },
    { ...base, category: "text", op: "in", part: "monthOfYear", values: ["a"] },
    { ...base, category: "text", op: "condition", value: "3" },                // no measure: skipped
    { ...base, category: "text", op: "in", values: ["a"], cmp: ">" },
    { db: "", table: "", column: "Calc", calc: "calc1", category: "text", op: "condition", value: "3", topBy },
  ], "w", issues, 20);
  assert.deepEqual(out.map((f) => [f.op, f.cmp, f.part, f.value, f.values]), [
    ["isnull", undefined, undefined, undefined, undefined], ["condition", "<", undefined, "3", undefined], ["condition", ">", undefined, "3", undefined],
    ["in", undefined, "monthOfYear", undefined, ["1"]], ["in", undefined, undefined, undefined, []], ["in", undefined, undefined, undefined, []], ["in", undefined, undefined, undefined, ["a"]],
  ]);
  assert.ok(issues.length >= 4);
});
