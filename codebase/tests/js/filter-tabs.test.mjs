import { test } from "node:test";
import assert from "node:assert/strict";
import { partWord, DATE_PARTS } from "../../src/DashboardBuilder/Features/Dashboard/filter-tabs.js";
import { opsFor, checkFilter, serverFilter, statFilters, isRanking, OP_LABELS } from "../../src/DashboardBuilder/Features/Dashboard/filter-rules.js";
import { conflicts } from "../../src/DashboardBuilder/Features/Dashboard/filter-hints.js";
import { filterSummary } from "../../src/DashboardBuilder/Features/Dashboard/pill-options.js";
import { cleanFilters } from "../../src/DashboardBuilder/Features/Workbook/workbook-model.js";

const CATS = ["text", "numeric", "temporal", "boolean", "other"];
const base = { db: "d", table: "t", column: "c" };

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
