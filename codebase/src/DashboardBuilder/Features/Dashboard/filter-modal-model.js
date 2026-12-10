// The filter modal's model (D200) — pure, DOM-free (tests/js/filter-modal-model.test.mjs).
//
// A field's filter, as the user sees it, is ONE thing with up to four parts (a categorical field: General list, Wildcard, Condition, Top — all applied together) or one active mode
// (a number or a date: Range of values, At least, At most or Special — the active tab applies). Under the hood each part is an ORDINARY filter object (`in`, `contains`, `condition`, `top`,
// `between`, `>=` …) in the sheet's filter list, so the planner, the workbook file and the server see nothing new and AND the parts as they always AND filters.
// This module reads such a group of ordinary filters into a DRAFT (what the modal edits, nothing live), and writes a draft back onto the same objects: an existing part is changed IN PLACE
// (the flyout card, the chart control and the share flag live on the object, so it must survive), a new part is pushed, a part turned off is taken out. Filters it does not own — a second
// `in` on the field, a text `between`, a date `relative`, a number `=` — are kept as they are and listed ("unowned") so nothing is dropped behind the user's back.
import { checkFilter, isRanking } from "./filter-rules.js";
import { LIMITS } from "../Core/validate.js";

const blank = (v) => v == null || !String(v).trim();

/** "categorical" (text, boolean, anything not a number or a date), "numeric" or "temporal". */
export const kindOf = (category) => (category === "numeric" ? "numeric" : category === "temporal" ? "temporal" : "categorical");

/** The modal's tabs for a field: [id, label]. A calculation ranks nothing (no Condition, no Top). Spec: General · Wildcard · Condition · Top / Range of values · At least · At most · Special. */
export function tabsFor(category, { calc = false } = {}) {
  if (kindOf(category) !== "categorical") return [["range", "Range of values"], ["atleast", "At least"], ["atmost", "At most"], ["special", "Special"]];
  return [["general", "General"], ["wildcard", "Wildcard"], ...(calc ? [] : [["condition", "Condition"], ["top", "Top"]])];
}

/** What identifies "the same field": its table and column, or a calculation's id. */
export const fieldKey = (f) => [f.db ?? "", f.table ?? "", f.column ?? "", typeof f.calc === "string" ? f.calc : ""].join("\u0001");

/** The filters of `list` that are on the same field as `f` (an excluded mark has its own card and is never part of a group). */
export const groupOf = (list, f) => list.filter((g) => g.op !== "notmark" && fieldKey(g) === fieldKey(f));

/** Every group of a list, in order of first appearance; an excluded mark is a group of one. */
export function groupsOf(list) {
  const out = [], seen = new Map();
  for (const f of list) {
    if (f.op === "notmark") { out.push([f]); continue; }
    const k = fieldKey(f);
    if (!seen.has(k)) { const g = []; seen.set(k, g); out.push(g); }
    seen.get(k).push(f);
  }
  return out;
}

const WILD = ["contains", "startsWith", "endsWith"];
const GENERAL_OPS = ["in", "notin", "=", "!="];
/** The values a General-part filter selects (its list, or its single typed value) and whether it excludes them. */
const generalValues = (f) => (f.op === "in" || f.op === "notin" ? (f.values ?? []).map(String) : blank(f.value) ? [] : [String(f.value)]);
const excludes = (f) => f.op === "notin" || f.op === "!=";
/** An empty `=` / `in` is what a new filter starts as: it restricts nothing. */
const isPlaceholder = (f) => ((f.op === "=" || f.op === "!=") && blank(f.value) && !f.param) || ((f.op === "in" || f.op === "notin") && !(f.values ?? []).length && !f.part);

/** The part a categorical filter is, or null (not one the modal owns). */
function categoricalSlot(f) {
  if (f.param || f.part) return null;
  if (GENERAL_OPS.includes(f.op)) return "general";
  if (WILD.includes(f.op)) return "wildcard";
  if (f.op === "condition") return "condition";
  if (f.op === "top") return "top";
  return null;
}
/** The mode a number / date filter is, or null. `>` / `<` / `=` / `in` … are not the modal's. */
function rangeSlot(f) {
  if (f.param || f.part) return null;
  if (f.op === "between") return "range";
  if (f.op === ">=") return "atleast";
  if (f.op === "<=") return "atmost";
  if (f.op === "isnull" || f.op === "notnull") return "special";
  return null;
}

/**
 * Sort a group into what the modal owns and what it leaves alone: `slots` (categorical: one filter per part; number / date: one `main`), `placeholders` (empty `=` / `in`, noise that
 * Apply removes), `unowned` (everything else, kept untouched). The first filter to claim a part owns it; a second claimant is unowned.
 */
export function classify(group, category) {
  const kind = kindOf(category), slots = {}, placeholders = [], unowned = [];
  for (const f of group) {
    if (kind === "categorical") {
      const s = categoricalSlot(f);
      if (s && !slots[s]) slots[s] = f; else unowned.push(f);
    } else {
      const s = rangeSlot(f);
      if (s && !slots.main) slots.main = f;
      else if (isPlaceholder(f)) placeholders.push(f);
      else unowned.push(f);
    }
  }
  if (kind !== "categorical" && !slots.main && placeholders.length) slots.main = placeholders.shift(); // an empty `=` is the field's empty main filter: it is rewritten in place, so its card and Show-filter control stay
  return { slots, placeholders, unowned };
}

const clone = (v) => JSON.parse(JSON.stringify(v ?? null));

/** The empty draft of a field: every part off. `tab` is the first tab. */
export function emptyDraft(category, { calc = false } = {}) {
  if (kindOf(category) === "categorical") return { kind: "categorical", tab: "general", general: { source: "list", exclude: false, values: [] }, wildcard: { op: "contains", value: "" }, condition: { cmp: ">", value: "", topBy: null }, top: { n: "", bottom: false, topBy: null }, calc };
  return { kind: kindOf(category), tab: "range", min: "", max: "", atleast: "", atmost: "", special: "all", calc };
}

/** Read a group into a draft: each part the group holds fills its tab; the draft opens on the first tab that is on. */
export function draftOf(group, category, { calc = false } = {}) {
  const d = emptyDraft(category, { calc }), { slots } = classify(group, category);
  if (d.kind === "categorical") {
    const g = slots.general, w = slots.wildcard, c = slots.condition, t = slots.top;
    if (g) { d.general.values = generalValues(g); d.general.exclude = excludes(g); }
    if (w) d.wildcard = { op: w.op, value: String(w.value ?? "") };
    if (c) d.condition = { cmp: c.cmp ?? ">", value: String(c.value ?? ""), topBy: clone(c.topBy) };
    if (t) d.top = { n: String(t.value ?? ""), bottom: Boolean(t.bottom), topBy: clone(t.topBy) };
    d.tab = (g && generalValues(g).length && "general") || (w && "wildcard") || (c && "condition") || (t && "top") || "general";
  } else {
    const m = slots.main, s = m && rangeSlot(m);
    if (s) {
      d.tab = s;
      if (s === "range") [d.min, d.max] = (m.values ?? ["", ""]).map((v) => String(v ?? ""));
      else if (s === "atleast") d.atleast = String(m.value ?? "");
      else if (s === "atmost") d.atmost = String(m.value ?? "");
      else d.special = m.op;
    }
  }
  return d;
}

/** Whether the part is switched on in the draft (a part with nothing typed is off). */
export const on = {
  general: (d) => d.general.source !== "all" && d.general.values.length > 0,
  wildcard: (d) => !blank(d.wildcard.value),
  condition: (d) => !blank(d.condition.value),
  top: (d) => !blank(d.top.n),
};

/** The ordinary filter fields each part writes, or null when the part is off. `ctx.topBy` is the measure a ranking part falls back to (the first shelf measure). */
export function wanted(d, ctx = {}) {
  if (d.kind === "categorical") {
    return {
      general: on.general(d) ? { op: d.general.exclude ? "notin" : "in", values: [...d.general.values] } : null,
      wildcard: on.wildcard(d) ? { op: d.wildcard.op, value: d.wildcard.value.trim() } : null,
      condition: !d.calc && on.condition(d) ? { op: "condition", cmp: d.condition.cmp, value: d.condition.value.trim(), topBy: clone(d.condition.topBy ?? ctx.topBy) } : null,
      top: !d.calc && on.top(d) ? { op: "top", value: String(d.top.n).trim(), ...(d.top.bottom ? { bottom: true } : {}), topBy: clone(d.top.topBy ?? ctx.topBy) } : null,
    };
  }
  const main = (() => {
    if (d.tab === "range") return blank(d.min) && blank(d.max) ? null : { op: "between", values: [d.min.trim(), d.max.trim()] };
    if (d.tab === "atleast") return blank(d.atleast) ? null : { op: ">=", value: d.atleast.trim() };
    if (d.tab === "atmost") return blank(d.atmost) ? null : { op: "<=", value: d.atmost.trim() };
    return d.special === "all" ? null : { op: d.special };
  })();
  return { main };
}

/** What stops the draft from being applied: `{ part: sentence }`, empty when it is fine. Each part is checked by the same `checkFilter` the planner uses, so the modal never accepts what a query would skip. */
export function problems(d, template, ctx = {}) {
  const out = {}, w = wanted(d, ctx);
  for (const [part, spec] of Object.entries(w)) {
    if (!spec) continue;
    if (d.kind === "categorical" && part === "general" && d.general.values.length > LIMITS.inValues) { out.general = `A list can hold at most ${LIMITS.inValues} values.`; continue; }
    if (isRanking(spec.op) && !spec.topBy) { out[part] = "Add a measure to the view to rank by."; continue; }
    const r = checkFilter({ db: template.db, table: template.table, column: template.column, category: template.category, ...spec });
    if (r.state === "invalid") out[part] = r.error;
  }
  if (d.kind === "categorical") {
    const bad = d.general.source === "custom" ? d.general.values.find((v) => String(v).length > LIMITS.filterValue) : undefined;
    if (bad !== undefined && !out.general) out.general = `A value must be at most ${LIMITS.filterValue} characters.`;
  }
  return out;
}

const OPERANDS = ["value", "values", "cmp", "topBy", "bottom", "part", "param"];

/**
 * Write the draft back onto `list` (the sheet's filter array, or the shared one): `group` is the field's current members in it, `base` the field's own keys (db, table, column, category, calc)
 * for a part that is new. An existing part is rewritten in place, a new one pushed, one turned off taken out; the unowned stay. If everything is off but the field had a filter, one empty
 * filter is kept (so the card does not vanish under a Reset); if the field had none, nothing is made. `removeUnowned` lists unowned filters the user chose to remove.
 * Returns what changed: `{ added, removed }`.
 */
export function applyDraft(list, group, draft, base, ctx = {}, removeUnowned = []) {
  const { slots, placeholders, unowned } = classify(group, base.category);
  const w = wanted(draft, ctx), added = [], removed = [];
  const take = (f) => { const i = list.indexOf(f); if (i >= 0) { list.splice(i, 1); removed.push(f); } };
  const names = draft.kind === "categorical" ? ["general", "wildcard", "condition", "top"] : ["main"];
  const rewrite = (f, spec) => { for (const k of OPERANDS) delete f[k]; Object.assign(f, spec); };
  const anyOn = names.some((n) => w[n]);
  for (const n of names) {
    const f = slots[n], spec = w[n];
    if (f && spec) rewrite(f, spec);
    else if (f && !spec) { if (!(n === names[0] && !anyOn && group.length)) take(f); }
    else if (!f && spec) { const fresh = { ...clone(base), ...spec }; list.push(fresh); added.push(fresh); }
  }
  for (const p of placeholders) take(p); // extra empty filters are noise
  for (const u of removeUnowned) if (unowned.includes(u)) take(u);
  // Everything off on a field that had a filter: keep one empty filter (its first part, or the first placeholder) so the card stays.
  if (!anyOn && group.length) {
    const keeper = slots[names[0]];
    if (keeper) { for (const k of OPERANDS) delete keeper[k]; Object.assign(keeper, emptyFilterSpec(base)); }
    else if (!group.some((g) => list.includes(g))) { const fresh = { ...clone(base), ...emptyFilterSpec(base) }; list.push(fresh); added.push(fresh); }
  }
  return { added, removed };
}

/** An empty filter's operator and operand: a text field starts as an empty `in` list, anything else as an empty `=`. */
export function emptyFilterSpec(base) {
  return base.category === "text" ? { op: "in", values: [] } : { op: "=", value: "" };
}

/** How many filters the draft would leave in `group`'s list (for the 8 / 4 limit): a dry run on copies. */
export function netChange(group, draft, base, ctx = {}, removeUnowned = []) {
  const copy = group.map(clone), pick = removeUnowned.map((u) => copy[group.indexOf(u)]).filter(Boolean);
  const scratch = [...copy], r = applyDraft(scratch, copy, draft, base, ctx, pick);
  return r.added.length - r.removed.length;
}

/** The custom value list as the user types it: one value per line, trimmed, blanks and repeats dropped. */
export function parseCustomList(text) {
  const seen = new Set(), out = [];
  for (const line of String(text ?? "").split(/\r?\n/)) { const v = line.trim(); if (v && !seen.has(v)) { seen.add(v); out.push(v); } }
  return out;
}
export const customListText = (values) => (values ?? []).join("\n");

const WILD_WORDS = { contains: "contains", startsWith: "starts with", endsWith: "ends with" };
export const WILDCARD_CHOICES = Object.entries(WILD_WORDS);

/** The Summary box of a categorical field, as [label, text] rows: Field, Selection, Wildcard, Condition, Limit (defaults All / All / None / None). `words.measure(topBy)` names a ranking measure. */
export function summaryRows(d, words) {
  const rows = [["Field", words.name], ["Selection", "All"], ["Wildcard", "All"], ["Condition", "None"], ["Limit", "None"]];
  const set = (k, v) => { rows.find((r) => r[0] === k)[1] = v; };
  const w = wanted(d, { topBy: words.defaultTopBy });
  if (w.general) {
    const v = w.general.values, one = v.length === 1 ? (v[0] === "" ? "—" : String(v[0])) : `${v.length} values`;
    set("Selection", w.general.op === "notin" ? `All except ${one}` : one);
  }
  if (w.wildcard) set("Wildcard", `${WILD_WORDS[w.wildcard.op]} "${w.wildcard.value}"`);
  if (w.condition) set("Condition", `${words.measure(w.condition.topBy)} ${words.cmp(w.condition.cmp)} ${w.condition.value}`.replace(/\s+/g, " ").trim());
  if (w.top) set("Limit", `${w.top.bottom ? "Bottom" : "Top"} ${w.top.value} by ${words.measure(w.top.topBy)}`.replace(/\s+/g, " ").trim());
  return rows;
}

/** One line for a filter the modal leaves alone ("is not null", "between 1 – 9"): `words.op(f)` and `words.operand(f)` come from the page's own labels. */
export const unownedLine = (f, words) => [words.op(f), words.operand(f)].filter(Boolean).join(" ") || f.op;
