// Which members of a dimension a filter selects, as the checklist card in the Filters flyout shows them (D187, D190) — pure, DOM-free (tests/js/filter-members.test.mjs).
// As in Tableau's filter card a checked member is a SELECTED one in both modes: Include (`in`, or a single `=`) shows only the selected members; Exclude (`notin`, or a single `!=`) removes them,
// and the card draws them struck through. A tick adds the member to the filter's own list, an untick takes it out; Include stays `in`, Exclude stays `notin`. With nothing selected the filter
// restricts nothing: the card's "(All)" row is the one that is checked.
import { selectionMarks, excludable, selectionList, keepProblem } from "./selection-model.js";
import { checkFilter } from "./filter-rules.js";
import { markExcludeFilter, sameMarkExclude } from "./mark-exclude.js";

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

/** Whether the member `val` is ticked: it is one of the filter's own values, in either mode. */
export const isTicked = (mode, values, val) => values.includes(val);

/** The values after ticking (`on`) or unticking one member. Never mutates. */
export function withTicked(mode, values, val, on) {
  const set = new Set(values);
  if (on) set.add(val); else set.delete(val);
  return [...set];
}

/** Whether the card's "(All)" row is checked: nothing is selected, so the filter restricts nothing (an empty Include list shows every row; an empty Exclude list removes none). */
export const isAll = (values) => values.length === 0;

/** Whether the member (its label or its raw value) matches the card's search text: a case-insensitive "contains"; no text matches everything. */
export function matchesSearch(label, raw, query) {
  const q = String(query ?? "").trim().toLowerCase();
  return !q || String(label ?? "").toLowerCase().includes(q) || String(raw ?? "").toLowerCase().includes(q);
}

/** What a tick writes onto the filter: Keep → `in`, Exclude → `notin`, the list as `values` (a single `=` / `!=` becomes a list, and its `value` goes). */
export function tickPatch(mode, values) {
  return { op: mode === "exclude" ? "notin" : "in", values };
}

const sameField = (f, m) => f.db === m.db && f.table === m.table && f.column === m.column && typeof f.calc !== "string";

/**
 * What choosing Keep only / Exclude on a selected mark does to the sheet's own filters (D188): the mark becomes ordinary saved filters and the selection goes.
 * `own` is the sheet's filters, `max` how many it may hold. Returns `{ ok: true, filters }` (the sheet's new filter list; the same objects where one is kept) or `{ ok: false, error }`
 * (nothing changes). Per key: a text or whole-number key is a member list (`in` for Keep only, `not in` for Exclude), folded into the field's existing list of the same mode (Exclude adds the value
 * to it; Keep only replaces it with this value) so one field never shows two cards; any other key (true / false, a date or bin, a fractional number) is a plain `=` / `!=` and must pass `checkFilter`.
 * Exclude on several keys is ONE "exclude this mark" filter (`notmark`, mark-exclude.js): `NOT (a AND b)` over every key, so a row that matches only part of the mark stays (D184); it needs every key comparable (`excludable`)
 * and no key empty, and excluding the same mark twice adds nothing.
 */
export function selectionFilters(sel, action, own, categoryOf, max = Infinity) {
  if (action !== "keep" && action !== "exclude") return { ok: false, error: "Nothing to apply." };
  if (selectionList(sel).length > 1) return multiFilters(sel, action, own, categoryOf, max);
  const all = selectionMarks(sel), marks = all.filter((m) => m.value != null);
  if (!marks.length) return { ok: false, error: "That mark has no value to filter by." };
  if (action === "exclude" && all.length > 1 && marks.length !== all.length) return { ok: false, error: "A mark with an empty value can't be excluded as a whole." }; // dropping the empty key would exclude more than the mark
  if (action === "exclude" && !excludable(sel)) return { ok: false, error: "Exclude needs each value of the mark to be text, a whole number or true / false." };
  if (action === "exclude" && marks.length > 1) {
    const f = markExcludeFilter(marks, categoryOf(marks[0].db, marks[0].table, marks[0].column));
    const check = checkFilter(f);
    if (check.state !== "ok") return { ok: false, error: check.error };
    if (own.some((x) => sameMarkExclude(x, f))) return { ok: true, filters: own.slice() }; // already excluded
    if (own.length + 1 > max) return { ok: false, error: `A view can have at most ${max} filters.` };
    return { ok: true, filters: [...own, f] };
  }
  const out = own.slice(), added = [];
  for (const m of marks) {
    const v = String(m.value), mode = action, category = categoryOf(m.db, m.table, m.column);
    if (m.kind === "text" || m.kind === "number") {
      const at = out.findIndex((f) => sameField(f, m) && memberMode(f) === mode);
      if (at >= 0) { const f = out[at]; out[at] = { ...f, ...tickPatch(mode, mode === "keep" ? [v] : withTicked("exclude", memberValues(f), v, true)) }; delete out[at].value; }
      else added.push({ db: m.db, table: m.table, column: m.column, category, ...tickPatch(mode, [v]) });
    } else {
      const f = { db: m.db, table: m.table, column: m.column, category, op: mode === "keep" ? "=" : "!=", value: v };
      if (checkFilter(f).state !== "ok") return { ok: false, error: `${m.name ?? "That value"} = ${m.text} can't be used as a filter.` };
      added.push(f);
    }
  }
  if (out.length + added.length > max) return { ok: false, error: `A view can have at most ${max} filters.` };
  return { ok: true, filters: [...out, ...added] };
}


/**
 * Keep only / Exclude on a selection of SEVERAL marks (D192). Exclude is exact for any set: each mark is excluded the way a single one is (a member list for one key, one `notmark` filter for
 * several), folded in turn, so the first mark that can't be excluded stops all of them and nothing changes. Keep only writes one member list per key column holding every selected value; it
 * is exact only when the marks are every combination of those values (`keepProblem`), otherwise it is refused with that sentence.
 */
function multiFilters(sel, action, own, categoryOf, max) {
  const list = selectionList(sel).map(({ also, ...one }) => one);
  if (action === "exclude") {
    let cur = own;
    for (const one of list) {
      const r = selectionFilters(one, "exclude", cur, categoryOf, max);
      if (!r.ok) return r;
      cur = r.filters;
    }
    return { ok: true, filters: cur };
  }
  const problem = keepProblem(sel);
  if (problem) return { ok: false, error: problem };
  const rows = list.map(selectionMarks);
  const out = own.slice(), added = [];
  for (const m of rows[0]) {
    const same = (k) => k.db === m.db && k.table === m.table && k.column === m.column;
    const held = rows.map((r) => r.find(same));
    if (held.some((k) => !k || k.value == null)) return { ok: false, error: "A mark with an empty value can't be kept." };
    const values = [...new Set(held.map((k) => String(k.value)))], category = categoryOf(m.db, m.table, m.column);
    if (m.kind === "text" || m.kind === "number") {
      const at = out.findIndex((f) => sameField(f, m) && memberMode(f) === "keep");
      if (at >= 0) { out[at] = { ...out[at], ...tickPatch("keep", values) }; delete out[at].value; }
      else added.push({ db: m.db, table: m.table, column: m.column, category, ...tickPatch("keep", values) });
    } else if (values.length > 1) {
      return { ok: false, error: `${m.name ?? "That field"} can't keep several values at once.` };
    } else {
      const f = { db: m.db, table: m.table, column: m.column, category, op: "=", value: values[0] };
      if (checkFilter(f).state !== "ok") return { ok: false, error: `${m.name ?? "That value"} = ${held[0].text} can't be used as a filter.` };
      added.push(f);
    }
  }
  if (out.length + added.length > max) return { ok: false, error: `A view can have at most ${max} filters.` };
  return { ok: true, filters: [...out, ...added] };
}
