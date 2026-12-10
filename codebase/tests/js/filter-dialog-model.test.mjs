import test from "node:test";
import assert from "node:assert/strict";
import { snapshot, changed, restore, reset, parseCustomList, customListText, summaryRows } from "../../src/DashboardBuilder/Features/Dashboard/filter-dialog-model.js";

const text = (extra = {}) => ({ db: "d", table: "t", column: "region", category: "text", op: "in", values: [], ...extra });
const words = { name: "region", operand: (f) => String(f.value ?? ""), measure: () => "sum(amount)", op: (f) => f.op };

test("snapshot is a deep copy and changed compares by value, not key order", () => {
  const f = text({ values: ["EU"] }), s = snapshot(f);
  f.values.push("US");
  assert.deepEqual(s.values, ["EU"]);
  assert.equal(changed(f, s), true);
  assert.equal(changed({ b: 1, a: [1] }, { a: [1], b: 1 }), false);
});

test("restore removes the keys a tab switch added and survives a second Cancel", () => {
  const f = text({ values: ["EU"] }), s = snapshot(f);
  Object.assign(f, { op: "top", value: "5", topBy: { column: "x" }, bottom: true }); delete f.values;
  restore(f, s);
  assert.deepEqual(f, text({ values: ["EU"] }));
  f.values.push("US"); restore(f, s);
  assert.deepEqual(f.values, ["EU"]);
});

test("reset empties a text filter to an empty list and keeps its field and control", () => {
  const f = text({ op: "condition", value: "3", cmp: ">", topBy: { column: "x" }, card: { mode: "multi-list" } });
  reset(f);
  assert.deepEqual(f, text({ card: { mode: "multi-list" } }));
});

test("reset gives a number or date an empty =", () => {
  const f = { column: "n", category: "numeric", op: "between", values: ["1", "2"] };
  assert.deepEqual(reset(f), { column: "n", category: "numeric", op: "=", value: "" });
});

test("custom list: one per line, trimmed, no blanks or repeats", () => {
  assert.deepEqual(parseCustomList(" EU \r\n\nUS\nEU\n  \nAsia, Pacific"), ["EU", "US", "Asia, Pacific"]);
  assert.deepEqual(parseCustomList(null), []);
  assert.equal(customListText(["a", "b"]), "a\nb");
});

test("summary: defaults say All / All / None / None", () => {
  assert.deepEqual(summaryRows(text(), words), [["Field", "region"], ["Selection", "All"], ["Wildcard", "All"], ["Condition", "None"], ["Limit", "None"]]);
});

test("summary: a list, an exclusion, a wildcard, a condition and a top-N each fill their own row", () => {
  const row = (f, k) => Object.fromEntries(summaryRows(f, words))[k];
  assert.equal(row(text({ values: ["EU"] }), "Selection"), "EU");
  assert.equal(row(text({ values: ["EU", "US"] }), "Selection"), "2 values");
  assert.equal(row(text({ op: "notin", values: ["EU"] }), "Selection"), "All except EU");
  assert.equal(row(text({ op: "contains", value: "ea" }), "Wildcard"), 'contains "ea"');
  assert.equal(row(text({ op: "condition", value: "5", cmp: ">" }), "Condition"), "sum(amount) 5");
  assert.equal(row(text({ op: "top", value: "3" }), "Limit"), "Top 3 by sum(amount)");
  assert.equal(row(text({ op: "top", value: "3", bottom: true }), "Limit"), "Bottom 3 by sum(amount)");
});

test("summary: a non-text field has a Field and one Filter row", () => {
  const rows = summaryRows({ category: "numeric", op: "between", values: ["1", "9"] }, { ...words, op: () => "between", operand: () => "1 – 9" });
  assert.deepEqual(rows, [["Field", "region"], ["Filter", "between 1 – 9"]]);
  assert.deepEqual(summaryRows({ category: "numeric", op: "=", value: "" }, { ...words, op: () => "", operand: () => "" })[1], ["Filter", "All"]);
});
