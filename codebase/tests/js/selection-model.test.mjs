import { test } from "node:test";
import assert from "node:assert/strict";
import { SELECTION_KEYS_MAX, shortName, cardHidden, closeCard, reopenCard, selectionMarks, makeSelection, selectionActive, withAction, excludable, selectionFilterList, selectionPhrase, selectionPhrases, sameMarks }
  from "../../src/DashboardBuilder/Features/Dashboard/selection-model.js";

const keyOf = (db, table) => `${db}\u0000${table}`;
const region = { db: "shop", table: "orders", column: "region", value: "East", kind: "text" };
const quarter = { db: "shop", table: "orders", column: "quarter", name: "Quarter", value: "Q2", text: "Q2", kind: "text" };
const two = () => makeSelection(region, "Region", "East", [quarter], { x: 10, y: 20 });
const orders = [keyOf("shop", "orders")];

test("makeSelection: the primary leads, every other key of the mark follows, no action yet", () => {
  const s = two();
  assert.deepEqual(s.marks.map((m) => [m.column, m.name, m.text, m.kind]), [["region", "Region", "East", "text"], ["quarter", "Quarter", "Q2", "text"]]);
  assert.equal(s.label, "Region = East, Quarter = Q2"); // every key of the mark
  assert.deepEqual([s.db, s.table, s.column, s.value, s.action, s.at], ["shop", "orders", "region", "East", null, { x: 10, y: 20 }]); // the primary's own fields stay for the dashboard and View data
});
test("makeSelection: the primary is not repeated if the other keys name it too", () => {
  assert.equal(makeSelection(region, "Region", "East", [{ ...region, name: "Region", text: "East" }, quarter]).marks.length, 2);
});
test("selectionMarks: a selection made without marks (a legend click) is its primary alone, worded by its label", () => {
  const m = selectionMarks({ db: "shop", table: "orders", column: "region", value: "East", label: "Region = East", action: "keep" });
  assert.deepEqual(m.map((x) => [x.name, x.text]), [[null, "Region = East"]]);
  assert.deepEqual(selectionMarks(null), []);
});
test("withAction: one action for the whole mark; the same action again returns it to a highlight; the other action replaces it", () => {
  const keep = withAction(two(), "keep");
  assert.equal(keep.action, "keep");
  assert.equal(withAction(keep, "keep").action, null);
  assert.equal(withAction(keep, "exclude").action, "exclude");
  assert.equal(two().action, null); // a copy: the original is untouched
});
test("selectionActive: only Keep only / Exclude filter; a highlight does not", () => {
  assert.equal(selectionActive(two()), false);
  assert.equal(selectionActive(withAction(two(), "exclude")), true);
  assert.equal(selectionActive(null), false);
});
test("selectionFilterList, Keep only: one `=` per key, which the query ANDs together", () => {
  assert.deepEqual(selectionFilterList(withAction(two(), "keep"), orders, keyOf), [
    { db: "shop", table: "orders", column: "region", op: "=", value: "East", values: null },
    { db: "shop", table: "orders", column: "quarter", op: "=", value: "Q2", values: null },
  ]);
  assert.deepEqual(selectionFilterList(withAction(two(), "keep"), [keyOf("shop", "customers")], keyOf), []); // its tables are not in the query: nothing is sent
  assert.deepEqual(selectionFilterList(two(), orders, keyOf), []); // a highlight is not a filter
  assert.deepEqual(selectionFilterList(null, [], keyOf), []);
});
test("selectionFilterList, Exclude: one key is a plain `!=`", () => {
  const one = withAction(makeSelection(region, "Region", "East"), "exclude");
  assert.deepEqual(selectionFilterList(one, orders, keyOf), [{ db: "shop", table: "orders", column: "region", op: "!=", value: "East", values: null }]);
});
test("selectionFilterList, Exclude: several keys are ONE NOT (a AND b) filter, so rows matching only part of the mark stay", () => {
  const out = selectionFilterList(withAction(two(), "exclude"), orders, keyOf);
  assert.equal(out.length, 1); // never one `!=` per key (that would also drop every other quarter of East)
  const [f] = out;
  assert.deepEqual([f.db, f.table, f.op, f.value, f.column], ["", "", "=", "true", "Exclude selected mark"]);
  assert.equal(f.calc.k, "not");
  assert.equal(f.calc.arg.k, "logic"); assert.equal(f.calc.arg.op, "and");
  const [a, b] = [f.calc.arg.l, f.calc.arg.r];
  for (const [t, col, v] of [[a, "region", "East"], [b, "quarter", "Q2"]]) { // each key: not NULL, and equal to its value (a NULL stays in, never turning the whole into NULL)
    assert.equal(t.k, "logic"); assert.equal(t.l.k, "not"); assert.equal(t.l.arg.k, "isnull");
    assert.deepEqual(t.r, { k: "cmp", op: "=", l: { k: "field", db: "shop", table: "orders", column: col }, r: { k: "str", v } });
  }
});
test("selectionFilterList, Exclude: a number is compared as text, a boolean as itself or its negation", () => {
  const s = withAction(makeSelection({ ...region, column: "qty", value: 3, kind: "number" }, "Qty", "3", [{ ...quarter, column: "paid", value: "false", kind: "boolean" }]), "exclude");
  const [f] = selectionFilterList(s, orders, keyOf);
  assert.deepEqual(f.calc.arg.l.r.l, { k: "fn", fn: "text", args: [{ k: "field", db: "shop", table: "orders", column: "qty" }] });
  assert.equal(f.calc.arg.l.r.r.v, "3");
  assert.deepEqual(f.calc.arg.r.r, { k: "not", arg: { k: "field", db: "shop", table: "orders", column: "paid" } });
});
test("selectionFilterList, Exclude: sends nothing rather than something broader (a key a calculation can't compare, a table off the query, aggregating before the join)", () => {
  const odd = withAction(makeSelection(region, "Region", "East", [{ ...quarter, kind: null }]), "exclude");
  assert.equal(excludable(odd), false);
  assert.deepEqual(selectionFilterList(odd, orders, keyOf), []);
  assert.deepEqual(selectionFilterList(withAction(two(), "exclude"), [keyOf("shop", "customers")], keyOf), []);
  assert.deepEqual(selectionFilterList(withAction(two(), "exclude"), orders, keyOf, true), []);
  assert.equal(excludable(makeSelection({ ...region, kind: null }, "Region", "East")), true); // one key is a plain `!=`: always possible
});
test("phrases: one phrase for the whole mark, its values joined with and", () => {
  assert.equal(selectionPhrase(withAction(two(), "keep")), "Keep only Region = East and Quarter = Q2");
  assert.deepEqual(selectionPhrases(withAction(two(), "exclude")), ["Exclude Region = East and Quarter = Q2"]);
  assert.deepEqual(selectionPhrases({ label: "Malaysia", action: "exclude" }), ["Exclude Malaysia"]);
  assert.deepEqual(selectionPhrases(two()), []);
  assert.equal(selectionPhrase(null), null);
});
test("sameMarks: the same columns and values, whatever the action or the click position", () => {
  assert.equal(sameMarks(two(), withAction(two(), "keep")), true);
  assert.equal(sameMarks(two(), makeSelection(region, "Region", "East", [{ ...quarter, value: "Q3", text: "Q3" }])), false); // the same Region on another Quarter is another mark
  assert.equal(sameMarks(two(), makeSelection(region, "Region", "East")), false);
});
test("a mark holds at most SELECTION_KEYS_MAX keys, so its filters stay within the server's 20", () => {
  const many = Array.from({ length: 9 }, (_, i) => ({ db: "shop", table: "orders", column: `c${i}`, name: `C${i}`, value: i, text: String(i) }));
  assert.equal(makeSelection(region, "Region", "East", many).marks.length, SELECTION_KEYS_MAX);
  assert.equal(makeSelection(region, "Region", "East", many).marks[0].column, "region"); // the primary is never the one cut
});

test("shortName: the bare column, the full name when two keys would read the same, none for a nameless key", () => {
  const a = { table: "orders", name: "orders.region" }, b = { table: "orders", name: "orders.channel" }, c = { table: "customers", name: "customers.region" };
  assert.equal(shortName(a, [a, b]), "region");
  assert.equal(shortName(a, [a, c]), "orders.region");
  assert.equal(shortName(c, [a, c]), "customers.region");
  assert.equal(shortName({ table: "orders", name: null }, []), null);
  assert.equal(shortName({ table: "t", name: "Revenue (calc)" }, []), "Revenue (calc)"); // a caption without the table prefix stays whole
});

test("the card closes once Keep only / Exclude is chosen; closing it never drops the filter; a plain highlight is cleared", () => {
  const keep = withAction(two(), "keep");
  assert.equal(cardHidden(keep), true);
  assert.equal(cardHidden(withAction(keep, "keep")), false); // the action taken off: a plain highlight, its card open
  assert.equal(cardHidden(two()), false);
  assert.equal(cardHidden(makeSelection(region, "Region", "East", [], null, "exclude")), true); // a tooltip command selects with its action: no card
  assert.equal(closeCard(two()), null);
  const closed = closeCard({ ...keep, hidden: false });
  assert.equal(closed.action, "keep"); assert.equal(closed.hidden, true);
  assert.equal(reopenCard(keep, { x: 5, y: 6 }).hidden, false);
  assert.deepEqual(reopenCard(keep, { x: 5, y: 6 }).at, { x: 5, y: 6 });
  assert.equal(reopenCard(keep, { x: 5, y: 6 }).action, "keep"); // reopening keeps the filter
});
