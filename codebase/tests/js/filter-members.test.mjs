import test from "node:test";
import assert from "node:assert/strict";
import { memberMode, memberValues, isTicked, withTicked, tickPatch, selectionLists, selectionToFilters }
  from "../../src/DashboardBuilder/Features/Dashboard/filter-members.js";
import { makeSelection, withAction } from "../../src/DashboardBuilder/Features/Dashboard/selection-model.js";

const F = (op, extra = {}) => ({ db: "d", table: "orders", column: "region", category: "text", op, ...extra });
const key = (column, value, kind = "text") => ({ db: "d", table: "orders", column, value, kind });
const sel = (action, ...keys) => withAction(makeSelection(keys[0], keys[0].column, String(keys[0].value), keys.slice(1).map((k) => ({ ...k, name: k.column, text: String(k.value) }))), action);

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

test("Keep ticks its own values; Exclude ticks every member except its own", () => {
  const members = ["EU", "US", "APAC"];
  assert.deepEqual(members.filter((m) => isTicked("keep", ["EU"], m)), ["EU"]);
  assert.deepEqual(members.filter((m) => isTicked("exclude", ["EU"], m)), ["US", "APAC"]);
  assert.deepEqual(members.filter((m) => isTicked("exclude", [], m)), members);           // nothing excluded: all ticked
  assert.deepEqual(members.filter((m) => isTicked("keep", [], m)), []);                    // nothing kept: none ticked
});

test("withTicked: Keep adds / removes the member; Exclude removes / adds it; the input is never changed", () => {
  const keep = ["EU"], exc = ["EU"];
  assert.deepEqual(withTicked("keep", keep, "US", true), ["EU", "US"]);
  assert.deepEqual(withTicked("keep", keep, "EU", false), []);
  assert.deepEqual(withTicked("keep", keep, "EU", true), ["EU"]);                          // already there: no duplicate
  assert.deepEqual(withTicked("exclude", exc, "US", false), ["EU", "US"]);                 // unticking US excludes it
  assert.deepEqual(withTicked("exclude", exc, "EU", true), []);                            // ticking EU brings it back
  assert.deepEqual(withTicked("exclude", exc, "EU", false), ["EU"]);
  assert.deepEqual([keep, exc], [["EU"], ["EU"]]);
});

test("tickPatch: Keep writes `in`, Exclude writes `notin`, both over the list", () => {
  assert.deepEqual(tickPatch("keep", ["EU"]), { op: "in", values: ["EU"] });
  assert.deepEqual(tickPatch("exclude", ["EU", "US"]), { op: "notin", values: ["EU", "US"] });
});

test("selectionLists: Keep is one list per key; a single-key Exclude is one list; a several-key Exclude and a plain highlight are none", () => {
  const keep = selectionLists(sel("keep", key("region", "EU"), key("channel", "app")));
  assert.deepEqual(keep.map((l) => [l.mark.column, l.mode, l.values]), [["region", "keep", ["EU"]], ["channel", "keep", ["app"]]]);
  const exc = selectionLists(sel("exclude", key("region", "EU")));
  assert.deepEqual(exc.map((l) => [l.mark.column, l.mode, l.values]), [["region", "exclude", ["EU"]]]);
  assert.equal(selectionLists(sel("exclude", key("region", "EU"), key("channel", "app"))), null);
  assert.equal(selectionLists(sel(null, key("region", "EU"))), null);
  assert.equal(selectionLists(null), null);
});

test("selectionLists: only plain text and whole-number keys read as lists; a true/false, date, fractional or unknown key keeps its text line", () => {
  assert.ok(selectionLists(sel("keep", key("qty", "3", "number"))));
  for (const kind of ["boolean", null, undefined]) assert.equal(selectionLists(sel("keep", { ...key("active", "true"), kind })), null, String(kind));
  assert.equal(selectionLists(sel("keep", key("region", "EU"), key("active", "true", "boolean"))), null);  // one such key keeps the whole mark as text
});

test("selectionToFilters: every key becomes a list filter, the ticked one carrying the new values", () => {
  const lists = selectionLists(sel("keep", key("region", "EU"), key("channel", "app")));
  const cat = (db, table, column) => (column === "region" ? "text" : "other");
  assert.deepEqual(selectionToFilters(lists, 0, ["EU", "US"], cat), [
    { db: "d", table: "orders", column: "region", category: "text", op: "in", values: ["EU", "US"] },
    { db: "d", table: "orders", column: "channel", category: "other", op: "in", values: ["app"] },
  ]);
  const exc = selectionLists(sel("exclude", key("region", "EU")));
  assert.deepEqual(selectionToFilters(exc, 0, ["EU", "US"], cat), [{ db: "d", table: "orders", column: "region", category: "text", op: "notin", values: ["EU", "US"] }]);
});
