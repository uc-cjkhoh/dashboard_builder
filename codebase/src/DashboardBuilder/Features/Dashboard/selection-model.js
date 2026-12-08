// The editor's click selection — pure, DOM-free (tests/js/selection-model.test.mjs). A click on a mark selects it; the mark can hold several dimension values
// (Region and Quarter on one axis), and the selection card lists every one with its own Keep only / Exclude (D180). The selection is transient: held on the
// sheet, never restored from a workbook.
//   selection = { db, table, column, value, label, action, marks: [{ db, table, column, name, value, text, action }], at: { x, y } | null }
// `db / table / column / value` stay the primary mark's own (the dashboard's cross-filter and View data read them); `marks` holds every key of the mark, the
// primary first, each with its own `action` ("keep" | "exclude" | null: a plain highlight); `at` is where the click happened (the card sits there; never saved).

/** Most keys of one mark a selection holds: the server allows 20 filters per query (8 own + 4 shared + 1 date range + these; a drill path never rides with a selection), so six keeps it within. */
export const SELECTION_KEYS_MAX = 6;

/** The marks of a selection: its own list, or (one made without `marks`) the primary alone, worded by the selection's `label`. */
export function selectionMarks(sel) {
  if (!sel) return [];
  if (Array.isArray(sel.marks) && sel.marks.length) return sel.marks;
  return [{ db: sel.db, table: sel.table, column: sel.column, name: null, value: sel.value, text: sel.label ?? String(sel.value), action: sel.action ?? null }];
}

/** The selection a click makes: `primary` { db, table, column, value } beside `others` [{ db, table, column, name, value, text }] (any order; the primary leads); `at` the click's { x, y }. */
export function makeSelection(primary, name, text, others = [], at = null, action = null) {
  const same = (m) => m.db === primary.db && m.table === primary.table && m.column === primary.column;
  const head = { db: primary.db, table: primary.table, column: primary.column, name, value: primary.value, text, action };
  const rest = others.filter((m) => !same(m)).slice(0, SELECTION_KEYS_MAX - 1).map((m) => ({ db: m.db, table: m.table, column: m.column, name: m.name, value: m.value, text: m.text, action }));
  const marks = [head, ...rest];
  return { db: primary.db, table: primary.table, column: primary.column, value: primary.value, label: marks.map((m) => `${m.name} = ${m.text}`).join(", "), action, marks, at }; // the label names every key of the mark (the status bar, View data's title)
}

/** Whether the selection filters anything: some mark is on Keep only or Exclude. */
export const selectionActive = (sel) => selectionMarks(sel).some((m) => m.action === "keep" || m.action === "exclude");

/** The selection with mark `i` set to `action`; the same action again returns it to a plain highlight. Returns a copy (the primary's own `action` follows). */
export function withMarkAction(sel, i, action) {
  const marks = selectionMarks(sel).map((m, j) => (j === i ? { ...m, action: m.action === action ? null : action } : m));
  return { ...sel, marks, action: marks[0]?.action ?? null };
}

/** Every mark set to `action` at once (the card's header buttons) — or, where all are already on it, all back to a highlight. */
export function withAllActions(sel, action) {
  const cur = selectionMarks(sel), allOn = cur.every((m) => m.action === action);
  const marks = cur.map((m) => ({ ...m, action: allOn ? null : action }));
  return { ...sel, marks, action: marks[0]?.action ?? null };
}

/** The bound filters the selection becomes, one per mark on an action whose table the query already reads (`involved` = "db\0table" keys; `keyOf(db, table)` makes one). */
export function selectionFilterList(sel, involved, keyOf) {
  return selectionMarks(sel)
    .filter((m) => (m.action === "keep" || m.action === "exclude") && m.value != null && involved.includes(keyOf(m.db, m.table)))
    .map((m) => ({ db: m.db, table: m.table, column: m.column, op: m.action === "keep" ? "=" : "!=", value: String(m.value), values: null }));
}

/** The words for a mark set to an action: "Keep only Region = East" / "Exclude Quarter = Q2"; null for a plain highlight. */
export const markPhrase = (m) => {
  const what = m.name ? `${m.name} = ${m.text}` : m.text; // a selection made without marks (a legend click) carries its words in `label`
  return m.action === "keep" ? `Keep only ${what}` : m.action === "exclude" ? `Exclude ${what}` : null;
};

/** One phrase per mark on an action (the Filters tile lists them as filters that come from the selected mark). */
export const selectionPhrases = (sel) => selectionMarks(sel).map(markPhrase).filter(Boolean);

/** Whether two selections are the same mark: the same columns holding the same values (the action and the click position do not count). */
export function sameMarks(a, b) {
  const x = selectionMarks(a), y = selectionMarks(b);
  return x.length === y.length && x.every((m, i) => m.table === y[i].table && m.column === y[i].column && String(m.value) === String(y[i].value));
}
