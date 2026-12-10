// The filter dialog's tabs, after Tableau's filter dialog — pure, DOM-free (tests/js/filter-tabs.test.mjs).
// A tab is a MODE of the one filter: it groups the operators that belong together and switching tabs switches the filter's operator (one operator per filter; Tableau stacks the tabs'
// conditions, we keep the filter model as it is, D196). Every operator `opsFor` allows has exactly one home tab, so a saved filter always opens on an editor.
//   Dimension: General · Wildcard · Condition · Top · Range · Special          (Tableau: General, Wildcard, Condition, Top)
//   Measure (a number): General · Range of Values · At Least · At Most · Special   (Tableau: Range of Values, At Least, At Most, Special)
//   Date: Relative dates · Range of dates · Individual dates · Date parts · Condition · Top · Special   (Tableau: Relative dates, Range of dates, Individual dates; Date parts is ours)
import { opsFor, FILTER_PARTS } from "./filter-rules.js";

/** The comparison symbols a by-field condition and a pill show. */
export const CMP_SYMBOLS = Object.freeze({ "=": "=", "!=": "≠", ">": ">", ">=": "≥", "<": "<", "<=": "≤" });
/** Words for an operator inside a tab that offers several (the At Least / At Most / Range of dates tabs). */
export const OP_WORDS = Object.freeze({
  "=": "equals", "!=": "is not", ">": "is greater than", ">=": "is at least", "<": "is less than", "<=": "is at most", between: "is between",
  in: "is one of", notin: "is none of", contains: "contains", startsWith: "starts with", endsWith: "ends with", isnull: "Null values", notnull: "Non-null values",
});
/** The same words for a date field: "from … to", "starting", "ending". */
export const DATE_OP_WORDS = Object.freeze({ between: "From and to", ">=": "Starting date", ">": "After", "<=": "Ending date", "<": "Before" });

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const two = (n) => String(n).padStart(2, "0");
/** The date parts the dialog offers, each with its label and the fixed values it lists (`year` has none: the years are typed). */
export const DATE_PARTS = Object.freeze([
  { id: "monthOfYear", label: "Month", values: MONTHS.map((l, i) => ({ v: String(i + 1), label: l })) },
  { id: "dayOfWeek", label: "Day of week", values: DAYS.map((l, i) => ({ v: String(i + 1), label: l })) },
  { id: "quarterOfYear", label: "Quarter", values: [1, 2, 3, 4].map((q) => ({ v: String(q), label: `Q${q}` })) },
  { id: "hourOfDay", label: "Hour of day", values: Array.from({ length: 24 }, (_, h) => ({ v: String(h), label: `${two(h)}:00` })) },
  { id: "year", label: "Year", values: null },
]);
/** A part's value in words ("3" of monthOfYear → "March"); an unknown value as it is. */
export function partWord(part, v) {
  const p = DATE_PARTS.find((x) => x.id === part);
  return p?.values?.find((x) => x.v === String(v))?.label ?? String(v);
}

const tab = (id, label, ops, start = ops[0]) => ({ id, label, ops, start });

/**
 * The tabs for a field of this category: [{ id, label, ops, start }], in order. `ops` are the operators the tab hosts (the tab shows a choice when there are several), `start` the one
 * a switch to the tab begins with. `parts` is the tab for an in / not in over a date part: it shares the operators of "Individual dates" and is told apart by `filter.part`.
 * The operators of all tabs are exactly `opsFor(category, { calc })`.
 */
export function tabsFor(category, { calc = false } = {}) {
  const ranks = calc ? [] : ["top", "condition"];
  const range = ["between", ">=", ">", "<=", "<"];
  const special = tab("special", "Special", ["isnull", "notnull"]);
  if (category === "numeric") return [
    tab("general", "General", ["=", "!=", "in", "notin"]), tab("range", "Range of Values", ["between"]),
    tab("atleast", "At Least", [">=", ">"]), tab("atmost", "At Most", ["<=", "<"]), special,
  ];
  if (category === "temporal") {
    const out = [
      ...(calc ? [] : [tab("relative", "Relative dates", ["relative"])]), tab("range", "Range of dates", range),
      tab("general", "Individual dates", ["=", "!=", "in", "notin"], "="),
    ];
    if (!calc) out.push(tab("parts", "Date parts", ["in", "notin"], "in"));
    if (!calc) out.push(tab("condition", "Condition", ["condition"]), tab("top", "Top", ["top"]));
    return [...out, special];
  }
  const out = [tab("general", "General", ["=", "!=", "in", "notin"], category === "text" ? "in" : "=")];
  if (category === "text") out.push(tab("wildcard", "Wildcard", ["contains", "startsWith", "endsWith"]));
  if (!calc) out.push(tab("condition", "Condition", ["condition"]), tab("top", "Top", ["top"]));
  out.push(tab("range", "Range", range), special);
  return out;
}

/** The tab a filter opens on: its operator's home (an in / not in with a date part opens on Date parts). `null` for an excluded mark, which has none. */
export function tabOf(f, tabs) {
  if (!f || f.op === "notmark") return null;
  if ((f.op === "in" || f.op === "notin") && f.part) return tabs.find((t) => t.id === "parts") ?? null;
  return tabs.find((t) => t.ops.includes(f.op) && t.id !== "parts") ?? null;
}

/**
 * What switching to `to` (a tab of `tabs`) does to a filter: the new operator (kept when the tab hosts it) and the fields that go with it. Never mutates. The values of the old mode mean
 * nothing in the new one, so a switch starts the new mode empty, except between operators of the same shape (a list ↔ a list, one value ↔ one value, between ↔ between).
 */
export function switchTab(f, to) {
  const op = to.ops.includes(f.op) ? f.op : to.start;
  const shape = (o, part) => (o === "in" || o === "notin" ? (part ? "parts" : "list") : o === "between" ? "range" : o === "isnull" || o === "notnull" || o === "relative" ? o : isRank(o) ? "rank" : "one");
  const was = shape(f.op, f.part), now = shape(op, to.id === "parts");
  const patch = { op };
  if (to.id === "parts") patch.part = f.part ?? "monthOfYear"; else patch.part = undefined;
  if (was !== now || op === "relative") {
    patch.value = now === "one" || now === "rank" ? "" : undefined;
    patch.values = now === "list" || now === "parts" ? [] : now === "range" ? ["", ""] : undefined;
  }
  if (now === "rank" && op === "condition") patch.cmp = f.cmp ?? ">"; else patch.cmp = undefined;
  if (now !== "rank") patch.topBy = undefined, patch.bottom = undefined;
  return patch;
}
const isRank = (o) => o === "top" || o === "condition";

/** `Object.assign` for `switchTab`'s patch: an `undefined` removes the key. */
export function applyPatch(f, patch) {
  for (const [k, v] of Object.entries(patch)) { if (v === undefined) delete f[k]; else f[k] = v; }
  return f;
}

/** True when every operator `opsFor` allows has a home tab and no tab hosts one it does not allow (the invariant the unit test pins). */
export function tabsCover(category, calc = false) {
  const ops = new Set(opsFor(category, { calc }));
  const hosted = new Set(tabsFor(category, { calc }).flatMap((t) => t.ops));
  return [...ops].every((o) => hosted.has(o)) && [...hosted].every((o) => ops.has(o));
}
export { FILTER_PARTS };
