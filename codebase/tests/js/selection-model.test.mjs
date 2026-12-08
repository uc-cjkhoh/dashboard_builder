import { test } from "node:test";
import assert from "node:assert/strict";
import { SELECTION_KEYS_MAX, shortName, selectionMarks, makeSelection, excludable, sameMarks }
  from "../../src/DashboardBuilder/Features/Dashboard/selection-model.js";

const region = { db: "shop", table: "orders", column: "region", value: "East", kind: "text" };
const quarter = { db: "shop", table: "orders", column: "quarter", name: "Quarter", value: "Q2", text: "Q2", kind: "text" };
const two = () => makeSelection(region, "Region", "East", [quarter], { x: 10, y: 20 });

test("makeSelection: the primary leads, every other key of the mark follows", () => {
  const s = two();
  assert.deepEqual(s.marks.map((m) => [m.column, m.name, m.text, m.kind]), [["region", "Region", "East", "text"], ["quarter", "Quarter", "Q2", "text"]]);
  assert.equal(s.label, "Region = East, Quarter = Q2"); // every key of the mark
  assert.deepEqual([s.db, s.table, s.column, s.value, s.at], ["shop", "orders", "region", "East", { x: 10, y: 20 }]); // the primary's own fields stay for the dashboard and View data
});
test("makeSelection: the primary is not repeated if the other keys name it too", () => {
  assert.equal(makeSelection(region, "Region", "East", [{ ...region, name: "Region", text: "East" }, quarter]).marks.length, 2);
});
test("selectionMarks: a selection made without marks (a legend click) is its primary alone, worded by its label", () => {
  const m = selectionMarks({ db: "shop", table: "orders", column: "region", value: "East", label: "Region = East" });
  assert.deepEqual(m.map((x) => [x.name, x.text]), [[null, "Region = East"]]);
  assert.deepEqual(selectionMarks(null), []);
});
test("makeSelection: a selection is only a highlight: it carries no action and is never hidden", () => {
  const s = two();
  assert.equal("action" in s, false); assert.equal("hidden" in s, false);
});
test("excludable: a one-key mark always; several keys only when every key can be compared in a calculation (D189)", () => {
  assert.equal(excludable(makeSelection(region, "Region", "East")), true);
  assert.equal(excludable(makeSelection({ ...region, kind: null }, "Region", "East")), true);
  assert.equal(excludable(two()), true);
  assert.equal(excludable(makeSelection(region, "Region", "East", [{ ...quarter, kind: null }])), false); // a date, bin, float or legend key has no kind
  assert.equal(excludable({ label: "Malaysia", value: "Malaysia" }), true); // a legend selection has its primary alone
});
test("sameMarks: the same columns and values, whatever the click position", () => {
  assert.equal(sameMarks(two(), makeSelection(region, "Region", "East", [quarter], { x: 1, y: 2 })), true);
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
