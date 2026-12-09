import { test } from "node:test";
import assert from "node:assert/strict";
import { SELECTION_KEYS_MAX, SELECTION_MARKS_MAX, shortName, selectionMarks, makeSelection, excludable, sameMarks, selectionList, toggleMark, isOnlyMark, selectionLabel, selectionSummary, keepProblem }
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

// --- several marks (D192) ---------------------------------------------------------------------------------------------------------------------------------------
const bar = (r, q) => makeSelection({ ...region, value: r }, "Region", r, [{ ...quarter, value: q, text: q }]);
const one = (r) => makeSelection({ ...region, value: r }, "Region", r);

test("toggleMark: a mark is added after the first, and removed when it is already in; the last one removing leaves no selection", () => {
  let r = toggleMark(one("EU"), one("US"));
  assert.equal(r.added, true);
  assert.deepEqual(selectionList(r.selection).map((x) => x.value), ["EU", "US"]);
  r = toggleMark(r.selection, one("APAC"));
  assert.deepEqual(selectionList(r.selection).map((x) => x.value), ["EU", "US", "APAC"]);
  r = toggleMark(r.selection, one("EU")); // the first one goes: the next leads, its own fields become the primary
  assert.equal(r.added, false);
  assert.deepEqual([r.selection.value, ...selectionList(r.selection).map((x) => x.value)], ["US", "US", "APAC"]);
  r = toggleMark(toggleMark(r.selection, one("US")).selection, one("APAC"));
  assert.equal(r.selection, null);
});
test("toggleMark: a list entry never nests another list, and the click position is not part of the list's identity", () => {
  const r = toggleMark(toggleMark(one("EU"), one("US")).selection, one("APAC"));
  assert.ok(selectionList(r.selection).slice(1).every((x) => !("also" in x)));
  assert.equal(toggleMark(r.selection, { ...one("US"), at: { x: 1, y: 2 } }).selection.also.length, 1);
});
test("toggleMark: a mark with other key columns (or a selection with no marks, a legend member) replaces the selection instead of joining it", () => {
  assert.deepEqual(selectionList(toggleMark(one("EU"), bar("US", "Q1")).selection).map((x) => x.marks.length), [2]);
  const legend = { db: "shop", table: "orders", column: "region", value: "EU", label: "Region = EU" };
  assert.equal(selectionList(toggleMark(legend, one("US")).selection).length, 1);
  assert.equal(toggleMark(null, one("US")).selection.value, "US");
});
test("toggleMark: the cap stops an add and says so", () => {
  let sel = one("v0");
  for (let i = 1; i < SELECTION_MARKS_MAX; i++) sel = toggleMark(sel, one("v" + i)).selection;
  assert.equal(selectionList(sel).length, SELECTION_MARKS_MAX);
  const r = toggleMark(sel, one("extra"));
  assert.equal(r.full, true);
  assert.equal(r.selection, sel);
});
test("isOnlyMark: only a single selected mark is the one a plain click clears", () => {
  assert.equal(isOnlyMark(one("EU"), one("EU")), true);
  assert.equal(isOnlyMark(toggleMark(one("EU"), one("US")).selection, one("EU")), false);
});
test("selectionLabel / selectionSummary: one mark keeps its own label; several are worded per key column", () => {
  assert.equal(selectionLabel(bar("EU", "Q1")), "Region = EU, Quarter = Q1");
  const many = toggleMark(toggleMark(bar("EU", "Q1"), bar("US", "Q1")).selection, bar("US", "Q2")).selection;
  assert.equal(selectionLabel(many), "Region = EU, US · Quarter = Q1, Q2");
  assert.deepEqual(selectionSummary(many), { count: 3, text: "Region = EU, US · Quarter = Q1, Q2", title: "3 marks" });
  assert.equal(selectionSummary(one("EU")).title, "1 mark");
  assert.equal(selectionLabel(null), "");
});
test("keepProblem: marks in one key column are always exact; several columns only when the marks are every combination", () => {
  assert.equal(keepProblem(one("EU")), null);
  assert.equal(keepProblem(toggleMark(one("EU"), one("US")).selection), null);
  const grid = [bar("EU", "Q1"), bar("EU", "Q2"), bar("US", "Q1"), bar("US", "Q2")].reduce((sel, m) => (sel ? toggleMark(sel, m).selection : m), null);
  assert.equal(keepProblem(grid), null);
  const diag = toggleMark(bar("EU", "Q1"), bar("US", "Q2")).selection; // EU/Q1 and US/Q2 would also keep EU/Q2 and US/Q1
  assert.match(keepProblem(diag), /every combination.*2 × 2 = 4 marks here, 2 selected/);
});
test("selectionLabel: one mark reads with the short column names, as several marks do (never \"orders.region\")", () => {
  const m = (c, v) => ({ db: "shop", table: "orders", column: c, name: "orders." + c, value: v, text: v, kind: "text" });
  const sel = makeSelection({ db: "shop", table: "orders", column: "region", value: "EU", kind: "text" }, "orders.region", "EU", [m("channel", "app")]);
  assert.equal(sel.label, "orders.region = EU, orders.channel = app"); // the stored label keeps the full names
  assert.equal(selectionLabel(sel), "region = EU, channel = app");
  assert.equal(selectionLabel(toggleMark(sel, makeSelection({ db: "shop", table: "orders", column: "region", value: "US", kind: "text" }, "orders.region", "US", [m("channel", "app")])).selection), "region = EU, US · channel = app");
  assert.equal(selectionLabel({ db: "d", table: "t", column: "c", value: 1, label: "c = 1" }), "c = 1"); // a legend member has no marks: its own label
});
