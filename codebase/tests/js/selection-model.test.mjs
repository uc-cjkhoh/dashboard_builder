import { test } from "node:test";
import assert from "node:assert/strict";
import { SELECTION_KEYS_MAX, selectionMarks, makeSelection, selectionActive, withMarkAction, withAllActions, selectionFilterList, markPhrase, selectionPhrases, sameMarks }
  from "../../src/DashboardBuilder/Features/Dashboard/selection-model.js";

const keyOf = (db, table) => `${db}\u0000${table}`;
const region = { db: "shop", table: "orders", column: "region", value: "East" };
const quarter = { db: "shop", table: "orders", column: "quarter", name: "Quarter", value: "Q2", text: "Q2" };
const two = () => makeSelection(region, "Region", "East", [quarter], { x: 10, y: 20 });

test("makeSelection: the primary leads, every other key of the mark follows, no action yet", () => {
  const s = two();
  assert.deepEqual(s.marks.map((m) => [m.column, m.name, m.text, m.action]), [["region", "Region", "East", null], ["quarter", "Quarter", "Q2", null]]);
  assert.equal(s.label, "Region = East, Quarter = Q2"); // every key of the mark
  assert.deepEqual([s.db, s.table, s.column, s.value, s.action, s.at], ["shop", "orders", "region", "East", null, { x: 10, y: 20 }]); // the primary's own fields stay for the dashboard and View data
});
test("makeSelection: the primary is not repeated if the other keys name it too", () => {
  assert.equal(makeSelection(region, "Region", "East", [{ ...region, name: "Region", text: "East" }, quarter]).marks.length, 2);
});
test("selectionMarks: a selection made without marks (a legend click) is its primary alone, worded by its label", () => {
  const m = selectionMarks({ db: "shop", table: "orders", column: "region", value: "East", label: "Region = East", action: "keep" });
  assert.deepEqual(m.map((x) => [x.name, x.text, x.action]), [[null, "Region = East", "keep"]]);
  assert.deepEqual(selectionMarks(null), []);
});
test("withMarkAction: one key on Keep only, the same action again clears it, another key is left alone", () => {
  let s = withMarkAction(two(), 1, "keep");
  assert.deepEqual(s.marks.map((m) => m.action), [null, "keep"]);
  assert.equal(s.action, null); // the primary's own action follows mark 0
  s = withMarkAction(s, 0, "exclude");
  assert.deepEqual([s.marks[0].action, s.action], ["exclude", "exclude"]);
  assert.deepEqual(withMarkAction(s, 1, "keep").marks.map((m) => m.action), ["exclude", null]);
});
test("withAllActions: every key at once; where all are already on it, all back to a highlight", () => {
  const all = withAllActions(two(), "exclude");
  assert.deepEqual(all.marks.map((m) => m.action), ["exclude", "exclude"]);
  assert.deepEqual(withAllActions(all, "exclude").marks.map((m) => m.action), [null, null]);
  assert.deepEqual(withAllActions(withMarkAction(two(), 0, "keep"), "exclude").marks.map((m) => m.action), ["exclude", "exclude"]);
});
test("selectionActive: only Keep only / Exclude filter; a highlight does not", () => {
  assert.equal(selectionActive(two()), false);
  assert.equal(selectionActive(withMarkAction(two(), 1, "exclude")), true);
  assert.equal(selectionActive(null), false);
});
test("selectionFilterList: a bound filter per key on an action (= keep, != exclude), only on tables the query reads", () => {
  const s = withMarkAction(withMarkAction(two(), 0, "keep"), 1, "exclude");
  assert.deepEqual(selectionFilterList(s, [keyOf("shop", "orders")], keyOf), [
    { db: "shop", table: "orders", column: "region", op: "=", value: "East", values: null },
    { db: "shop", table: "orders", column: "quarter", op: "!=", value: "Q2", values: null },
  ]);
  assert.deepEqual(selectionFilterList(s, [keyOf("shop", "customers")], keyOf), []); // its table is not in the query: nothing is sent
  assert.deepEqual(selectionFilterList(two(), [keyOf("shop", "orders")], keyOf), []); // a highlight is not a filter
  assert.deepEqual(selectionFilterList(null, [], keyOf), []);
});
test("phrases: the words for the Filters tile, one per key on an action", () => {
  const s = withMarkAction(withMarkAction(two(), 0, "keep"), 1, "exclude");
  assert.deepEqual(selectionPhrases(s), ["Keep only Region = East", "Exclude Quarter = Q2"]);
  assert.equal(markPhrase({ name: null, text: "Malaysia", action: "exclude" }), "Exclude Malaysia");
  assert.equal(markPhrase({ name: "Region", text: "East", action: null }), null);
});
test("sameMarks: the same columns and values, whatever the action or the click position", () => {
  assert.equal(sameMarks(two(), withMarkAction(two(), 0, "keep")), true);
  assert.equal(sameMarks(two(), makeSelection(region, "Region", "East", [{ ...quarter, value: "Q3", text: "Q3" }])), false); // the same Region on another Quarter is another mark
  assert.equal(sameMarks(two(), makeSelection(region, "Region", "East")), false);
});
test("a mark holds at most SELECTION_KEYS_MAX keys, so its filters stay within the server's 20", () => {
  const many = Array.from({ length: 9 }, (_, i) => ({ db: "shop", table: "orders", column: `c${i}`, name: `C${i}`, value: i, text: String(i) }));
  assert.equal(makeSelection(region, "Region", "East", many).marks.length, SELECTION_KEYS_MAX);
  assert.equal(makeSelection(region, "Region", "East", many).marks[0].column, "region"); // the primary is never the one cut
});
