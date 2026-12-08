// Which members of a dimension a filter lets through, as the checklist in the Filters flyout shows them (D187) — pure, DOM-free (tests/js/filter-members.test.mjs).
// A checklist reads "ticked = in the view": a value-list filter (`in`, or a single `=`) is KEEP mode and ticks its own values; an Exclude (`notin`, or a single `!=`) is EXCLUDE
// mode and ticks every member except its own values. Ticking and unticking edits the same filter: Keep stays `in` over the ticked values, Exclude stays `notin` over the unticked.
import { selectionMarks, selectionActive, excludable } from "./selection-model.js";

const blank = (v) => v == null || String(v).trim() === "";

/** The mode a filter reads in: "keep" (`in`, `=`), "exclude" (`notin`, `!=`), or null (a range, a text match, a top-N … has no member list). */
export function memberMode(f) {
  if (!f) return null;
  if (f.op === "in") return "keep";
  if (f.op === "notin") return "exclude";
  if (f.op === "=" || f.op === "!=") return f.category === "text" && !f.param && typeof f.calc !== "string" && !blank(f.value) ? (f.op === "=" ? "keep" : "exclude") : null; // a typed value on a plain text field; a blank one, a parameter or a calculation keeps its own editor
  return null;
}

/** The filter's own values as strings: its list, or its single value. */
export const memberValues = (f) => (f.op === "=" || f.op === "!=" ? (blank(f.value) ? [] : [String(f.value)]) : (f.values ?? []).map(String));

/** Whether the member `val` is ticked: in Keep mode it is one of the values, in Exclude mode it is not. */
export function isTicked(mode, values, val) {
  return mode === "exclude" ? !values.includes(val) : values.includes(val);
}

/** The values after ticking (`on`) or unticking one member: Keep adds / removes it; Exclude removes / adds it (an unticked member is an excluded one). Never mutates. */
export function withTicked(mode, values, val, on) {
  const set = new Set(values);
  if ((mode === "exclude") === on) set.delete(val); else set.add(val);
  return [...set];
}

/** What a tick writes onto the filter: Keep → `in`, Exclude → `notin`, the list as `values` (a single `=` / `!=` becomes a list, and its `value` goes). */
export function tickPatch(mode, values) {
  return { op: mode === "exclude" ? "notin" : "in", values };
}

/** The list a Keep / Exclude selection reads as, one entry per key of the mark — or null when it can't be a list (a plain highlight; a several-key Exclude, which is one combined condition; a key that is not plain text or a whole number) and stays a line of text. */
export function selectionLists(sel) {
  if (!selectionActive(sel)) return null;
  const marks = selectionMarks(sel);
  if (!marks.length || marks.some((m) => m.value == null || (m.kind !== "text" && m.kind !== "number"))) return null; // a true/false key, a date or bin, a fractional number or a key with no known kind keeps its text line: the members the server lists for them (`True`, a day, a bucket) are not the raw value the click carried
  if (sel.action === "exclude" && (marks.length !== 1 || !excludable(sel))) return null;
  const mode = sel.action;
  return marks.map((m) => ({ mark: m, mode, values: [String(m.value)] }));
}

/** The saved filters a selection becomes when one of its boxes is ticked: every key as a plain list filter, with `lists[at]` carrying the changed values. `categoryOf(db, table, column)` names each field's category. */
export function selectionToFilters(lists, at, values, categoryOf) {
  return lists.map((l, i) => ({
    db: l.mark.db, table: l.mark.table, column: l.mark.column, category: categoryOf(l.mark.db, l.mark.table, l.mark.column),
    ...tickPatch(l.mode, i === at ? values : l.values),
  }));
}
