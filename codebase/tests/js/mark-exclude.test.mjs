import test from "node:test";
import assert from "node:assert/strict";
import { markExcludeTree, markExcludeWire, markExcludeProblem, markExcludeFilter, sameMarkExclude, markExcludeWords, MARK_KEYS_MAX }
  from "../../src/DashboardBuilder/Features/Dashboard/mark-exclude.js";
import { checkFilter, serverFilter } from "../../src/DashboardBuilder/Features/Dashboard/filter-rules.js";
import { sanitizeSheet } from "../../src/DashboardBuilder/Features/Workbook/workbook-model.js";
import { cleanFilters } from "../../src/DashboardBuilder/Features/Workbook/workbook-model.js";
import { filterSummary } from "../../src/DashboardBuilder/Features/Dashboard/pill-options.js";
import { isMissingPill, pruneMissing } from "../../src/DashboardBuilder/Features/Dashboard/missing-columns.js";

const k = (column, value, kind = "text") => ({ db: "shop", table: "orders", column, name: `orders.${column}`, value: String(value), text: String(value), kind });
const two = () => [k("region", "East"), k("quarter", "Q2")];

test("markExcludeWire: ONE NOT (a AND b) calculation filter, never a != per key, so rows matching only part of the mark stay", () => {
  const f = markExcludeWire(two());
  assert.deepEqual([f.db, f.table, f.op, f.value, f.column, f.values], ["", "", "=", "true", "Exclude selected mark", null]);
  assert.equal(f.calc.k, "not"); assert.equal(f.calc.arg.k, "logic"); assert.equal(f.calc.arg.op, "and");
  for (const [t, col, v] of [[f.calc.arg.l, "region", "East"], [f.calc.arg.r, "quarter", "Q2"]]) { // each key: not NULL, and equal to its value (a NULL stays in, never turning the whole into NULL)
    assert.equal(t.l.k, "not"); assert.equal(t.l.arg.k, "isnull");
    assert.deepEqual(t.r, { k: "cmp", op: "=", l: { k: "field", db: "shop", table: "orders", column: col }, r: { k: "str", v } });
  }
});
test("markExcludeTree: a number is compared as text, a boolean as itself or its negation, many keys stay shallow", () => {
  const f = markExcludeTree([k("qty", 3, "number"), k("paid", "false", "boolean"), k("on", "true", "boolean")]);
  const flat = JSON.stringify(f);
  assert.ok(flat.includes('"fn":"text"')); assert.ok(flat.includes('"k":"not","arg":{"k":"field","db":"shop","table":"orders","column":"paid"}'));
  assert.ok(flat.includes('"k":"field","db":"shop","table":"orders","column":"on"}}'));
});
test("markExcludeProblem: 2 to 6 well-formed keys of text, a number or true / false", () => {
  assert.equal(markExcludeProblem(two()), null);
  assert.ok(markExcludeProblem([k("region", "East")]));             // one key is a plain `not in`, never this
  assert.ok(markExcludeProblem(Array.from({ length: MARK_KEYS_MAX + 1 }, (_, i) => k(`c${i}`, i))));
  assert.ok(markExcludeProblem([k("region", "East"), { ...k("quarter", "Q2"), kind: null }]));
  assert.ok(markExcludeProblem([k("region", "East"), { ...k("quarter", "Q2"), value: 5 }]));
  assert.ok(markExcludeProblem([k("region", "East"), { ...k("quarter", "Q2"), table: "" }]));
  assert.ok(markExcludeProblem([k("region", "East"), k("quarter", "x".repeat(1001))]));
  assert.ok(markExcludeProblem(null));
});
test("markExcludeFilter / checkFilter / serverFilter: the saved filter is the primary key's, valid, and sent as the calculation", () => {
  const f = markExcludeFilter(two(), "text");
  assert.deepEqual([f.op, f.db, f.table, f.column, f.category, f.marks.length], ["notmark", "shop", "orders", "region", "text", 2]);
  assert.equal(checkFilter(f).state, "ok");
  assert.equal(checkFilter({ ...f, marks: [f.marks[0]] }).state, "invalid");
  assert.deepEqual(serverFilter(f), markExcludeWire(f.marks));
});
test("sameMarkExclude: the same keys holding the same values, in any order", () => {
  const a = markExcludeFilter(two(), "text"), b = markExcludeFilter([...two()].reverse(), "text");
  assert.equal(sameMarkExclude(a, b), true);
  assert.equal(sameMarkExclude(a, markExcludeFilter([k("region", "East"), k("quarter", "Q3")], "text")), false);
  assert.equal(sameMarkExclude(a, { op: "notin", values: [] }), false);
});
test("filterSummary / markExcludeWords: every key of the mark as one phrase", () => {
  assert.equal(markExcludeWords(two()), "orders.region = East and orders.quarter = Q2");
  assert.equal(filterSummary(markExcludeFilter(two(), "text")), "orders.region = East and orders.quarter = Q2");
});
test("cleanFilters: an excluded mark survives a save / import round trip; a malformed or shared one is removed with an issue", () => {
  const good = markExcludeFilter(two(), "text");
  const issues = [];
  const out = cleanFilters([JSON.parse(JSON.stringify({ ...good, junk: 1 })), { ...good, marks: [good.marks[0]] }], "w", issues, 8);
  assert.equal(out.length, 1); assert.equal(out[0].op, "notmark"); assert.equal(out[0].marks.length, 2);
  assert.deepEqual(Object.keys(out[0].marks[0]).sort(), ["column", "db", "kind", "name", "table", "text", "value"]);
  assert.ok(issues.some((m) => /excluded mark was removed/.test(m)), issues.join("|"));
  const shared = [];
  assert.equal(cleanFilters([good], "w", shared, 4, { calc: false }).length, 0); // never shared
  assert.ok(shared.length);
  const sheet = sanitizeSheet({ filters: [good] }, "w", []);
  assert.equal(sheet.filters.length, 1); assert.equal(sheet.filters[0].op, "notmark");
});
test("a saved sheet that still carries showFilterCards imports without an issue and drops the key (D189)", () => {
  const issues = [];
  const sheet = sanitizeSheet({ showFilterCards: false, filters: [] }, "w", issues);
  assert.equal("showFilterCards" in sheet, false);
  assert.deepEqual(issues, []);
});
test("missing columns: a dropped column on any key of an excluded mark marks and prunes the filter", () => {
  const entities = new Map([["e", { db: "shop", table: "orders", columns: [{ name: "region" }] }]]);
  const f = markExcludeFilter(two(), "text");
  assert.equal(isMissingPill(f, entities), true);   // quarter is gone
  const { sheet, missing } = pruneMissing({ filters: [f], columns: [], rows: [], color: [] }, entities);
  assert.equal(sheet.filters.length, 0); assert.deepEqual(missing.map((m) => m.column), ["quarter"]);
  assert.equal(isMissingPill(f, new Map([["e", { db: "shop", table: "orders", columns: [{ name: "region" }, { name: "quarter" }] }]])), false);
});
