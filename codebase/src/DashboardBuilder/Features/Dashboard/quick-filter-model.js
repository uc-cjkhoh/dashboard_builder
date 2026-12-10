// A filter's control on the chart — Tableau's quick filter ("Show Filter") — pure, DOM-free (tests/js/quick-filter-model.test.mjs, D198).
// A filter shown on the chart carries `card: { mode }`. The control and the dialog edit the SAME filter object (D195): the mode only says which control draws it, and choosing a mode writes the
// operator it needs (`modePatch`), so nothing the control can do leaves the filter in a shape the dialog cannot open. Modes use Tableau's names where it has one.
import { memberMode, memberValues } from "./filter-members.js";

export const QUICK_MODES = Object.freeze(["multi-list", "multi-dropdown", "single-list", "single-dropdown", "wildcard", "slider", "range"]);
export const QUICK_LABELS = Object.freeze({
  "multi-list": "Multiple Values (List)", "multi-dropdown": "Multiple Values (Dropdown)", "single-list": "Single Value (List)", "single-dropdown": "Single Value (Dropdown)",
  wildcard: "Wildcard Match", slider: "Range of Values (Slider)", range: "Range of Values",
});
const MEMBER = ["multi-list", "multi-dropdown", "single-list", "single-dropdown"];

/** Whether a filter can be drawn as a control: a plain filter (not an excluded mark), not bound to a parameter, and not a ranking (top-N, by-field) or a null test. */
export const canShow = (f) => Boolean(f) && f.op !== "notmark" && !f.param && f.op !== "top" && f.op !== "condition" && f.op !== "relative" && f.op !== "isnull" && f.op !== "notnull";

/** The modes a filter's field offers, in menu order. A calculation has no known range, so no slider; Wildcard is for text. */
export function modesFor(f) {
  const calc = typeof f?.calc === "string";
  if (f?.category === "numeric") return calc ? ["range", ...MEMBER] : ["slider", "range", ...MEMBER];
  if (f?.category === "text") return [...MEMBER, "wildcard", "range"];
  return ["range", ...MEMBER];
}
/** The mode a filter opens in when first shown: its own shape where it has one (a list stays a list, a range a range, a text match a wildcard), else the field's first. */
export function defaultMode(f) {
  const own = f.op === "between" ? (f.category === "numeric" && typeof f.calc !== "string" ? "slider" : "range") : f.op === "in" || f.op === "notin" ? "multi-list"
    : f.op === "contains" || f.op === "startsWith" || f.op === "endsWith" ? "wildcard" : f.op === "=" && memberMode(f) ? "single-list" : null;
  return own && modesFor(f).includes(own) ? own : modesFor(f)[0];
}
/** The mode a filter is drawn in on the chart, or null when it is not shown (or can't be). A mode its field does not offer falls back to the default. */
export function quickMode(f) {
  if (!canShow(f) || !f.card || typeof f.card !== "object") return null;
  return modesFor(f).includes(f.card.mode) ? f.card.mode : defaultMode(f);
}
/** What choosing `mode` writes onto the filter so its operator fits the control; `null` when it already fits (nothing to change). Never mutates. */
export function modePatch(f, mode) {
  if (MEMBER.includes(mode)) {
    const m = memberMode(f);
    if (mode.startsWith("multi")) return m ? null : { op: "in", values: [], value: undefined };
    if (f.op === "=" && m) return null;
    const one = m === "keep" && memberValues(f).length === 1 ? memberValues(f)[0] : "";
    return { op: "=", value: one, values: undefined };   // a single value is `=`; a blank one is a filter that restricts nothing
  }
  if (mode === "wildcard") return ["contains", "startsWith", "endsWith"].includes(f.op) ? null : { op: "contains", value: "", values: undefined };
  return f.op === "between" ? null : { op: "between", values: ["", ""], value: undefined }; // slider / range
}
/** The filter's operand for a quick control's change: a single value; "(All)" is the empty list. */
export const singlePatch = (value) => (value === "" || value == null ? { op: "in", values: [], value: undefined } : { op: "=", value: String(value), values: undefined });
/** A wildcard text: the filter's own text operator (contains by default); no text restricts nothing. */
export const wildcardPatch = (f, text) => {
  const t = String(text ?? "");
  return t.trim() === "" ? { op: "in", values: [], value: undefined } : { op: ["startsWith", "endsWith"].includes(f.op) ? f.op : "contains", value: t, values: undefined };
};
/** A range: both ends typed or dragged; a half range is kept as typed (the dialog marks it, the view ignores it until both are there). */
export const rangePatch = (lo, hi) => ({ op: "between", values: [String(lo ?? ""), String(hi ?? "")], value: undefined });

/** A signature of everything a control draws from, so a control that wrote the change itself keeps its DOM (focus, scroll, an open list) and any other edit redraws it. */
export const stateSig = (f, mode, name) => JSON.stringify([mode, name, f.op, f.value ?? null, f.values ?? null, f.category]);
