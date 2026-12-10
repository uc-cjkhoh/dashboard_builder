// The filter dialog's transaction and its Summary box (D199) — pure, DOM-free (tests/js/filter-dialog-model.test.mjs).
// The dialog edits the live filter object (every editor, the card, the flyout and the render all key on its identity), so OK / Cancel / Apply / Reset are done with a snapshot of it:
// Apply takes a new snapshot, Cancel puts the snapshot back in place, Reset empties the filter to "restricts nothing".
import { memberMode } from "./filter-members.js";

/** A deep copy of the filter's own state (plain JSON: strings, numbers, arrays and small objects). */
export const snapshot = (f) => JSON.parse(JSON.stringify(f));

/** Whether the filter differs from a snapshot (key order does not count). */
export function changed(f, snap) {
  const norm = (v) => (Array.isArray(v) ? v.map(norm) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, norm(v[k])])) : v);
  return JSON.stringify(norm(f)) !== JSON.stringify(norm(snap));
}

/** Put a snapshot back onto the same object: the keys a tab switch added go, the rest are assigned (a copy, so the snapshot survives a second Cancel). */
export function restore(f, snap) {
  for (const k of Object.keys(f)) if (!(k in snap)) delete f[k];
  Object.assign(f, JSON.parse(JSON.stringify(snap)));
  return f;
}

// What a filter carries besides its field: the operator's own operands go on Reset; the field, the control (`card`), a calculation's id stay.
const OPERANDS = ["value", "values", "cmp", "topBy", "bottom", "part", "param"];

/** Reset the filter in place to "restricts nothing": a text field is an empty `in` list (every row), any other an empty `=` (a blank value restricts nothing). */
export function reset(f) {
  for (const k of OPERANDS) delete f[k];
  if (f.category === "text" && typeof f.calc !== "string") { f.op = "in"; f.values = []; }
  else { f.op = "="; f.value = ""; }
  return f;
}

/** The typed "Custom value list": one value per line, trimmed, blanks and repeats dropped, in the order typed. */
export function parseCustomList(text) {
  const seen = new Set(), out = [];
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const v = line.trim();
    if (v && !seen.has(v)) { seen.add(v); out.push(v); }
  }
  return out;
}

/** A custom list as the textarea shows it. */
export const customListText = (values) => (values ?? []).join("\n");

const WILDCARD = { contains: "contains", startsWith: "starts with", endsWith: "ends with" };

/**
 * The Summary box under the tabs: Field / Selection / Wildcard / Condition / Limit for a text field, Field / Filter for any other.
 * Under D196 one filter has one operator, so at most one row of the four is not at its default ("All" or "None").
 * `words` supplies what the model cannot know: `name` (the field), `operand(f)` (the short operand text), `measure(f)` (the ranking measure's label) and `op(f)` (the operator's words).
 */
export function summaryRows(f, words) {
  const field = ["Field", words.name];
  const mode = memberMode(f);
  const values = f.values ?? [];
  if (f.category !== "text") return [field, ["Filter", f.op === "notmark" ? words.operand(f) : filterWords(f, words)]];
  const rows = { Selection: "All", Wildcard: "All", Condition: "None", Limit: "None" };
  if (mode) {
    const list = mode === "keep" ? (f.op === "=" ? [f.value] : values) : (f.op === "!=" ? [f.value] : values);
    if (list.length) rows.Selection = `${mode === "exclude" ? "All except " : ""}${list.length === 1 ? String(list[0] === "" ? "—" : list[0]) : `${list.length} values`}`;
  } else if (WILDCARD[f.op]) rows.Wildcard = `${WILDCARD[f.op]} "${f.value ?? ""}"`;
  else if (f.op === "condition") rows.Condition = `${words.measure(f)} ${words.operand(f)}`.trim();
  else if (f.op === "top") rows.Limit = `${f.bottom ? "Bottom" : "Top"} ${f.value ?? ""} by ${words.measure(f)}`.trim();
  else rows.Selection = filterWords(f, words); // a range, Null / Non-null: said in the Selection row
  return [field, ...Object.entries(rows)];
}

function filterWords(f, words) {
  const op = words.op(f), operand = words.operand(f);
  return [op, operand].filter(Boolean).join(" ") || "All";
}
