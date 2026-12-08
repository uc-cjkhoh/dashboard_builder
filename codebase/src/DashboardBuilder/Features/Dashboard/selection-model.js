// The editor's click selection — pure, DOM-free (tests/js/selection-model.test.mjs). A click on a mark selects it; the mark can hold several dimension values
// (Region and Quarter on one axis), and the selection card lists every one, then offers ONE Keep only / Exclude for the mark as a whole. Choosing one does not keep
// the selection: it becomes ordinary saved filters (filter-members.js `selectionFilters`, D188) and the selection is cleared, so the card goes and nothing reopens it.
// The selection is therefore only ever a highlight with its card: transient, held on the sheet, never restored from a workbook.
//   selection = { db, table, column, value, label, marks: [{ db, table, column, name, value, text, kind }], at: { x, y } | null }
// `db / table / column / value` stay the primary mark's own (the dashboard's cross-filter and View data read them); `marks` holds every key of the mark, the
// primary first; `kind` ("text" | "number" | "boolean" | null) is how a value reads; `at` is where the click happened (the card sits there; never saved).

/** Most keys of one mark a selection holds: the server allows 20 filters per query (8 own + 4 shared + 1 date range + these; a drill path never rides with a selection), so six keeps it within. */
export const SELECTION_KEYS_MAX = 6;

/** The marks of a selection: its own list, or (one made without `marks`) the primary alone, worded by the selection's `label`. */
export function selectionMarks(sel) {
  if (!sel) return [];
  if (Array.isArray(sel.marks) && sel.marks.length) return sel.marks;
  return [{ db: sel.db, table: sel.table, column: sel.column, name: null, value: sel.value, text: sel.label ?? String(sel.value), kind: sel.kind ?? null }];
}

/** A key's short name for the card and the Filters pill: the bare column ("region"), or "table.column" when two keys of the mark would otherwise read the same. A nameless key has none. */
export function shortName(m, marks) {
  if (!m.name) return null;
  const bare = (k) => (k.name && k.table && k.name.startsWith(`${k.table}.`) ? k.name.slice(k.table.length + 1) : k.name);
  const s = bare(m);
  return marks.filter((k) => k.name && bare(k) === s).length > 1 ? m.name : s;
}

/** The selection a click makes: `primary` { db, table, column, value, kind } beside `others` [{ db, table, column, name, value, text, kind }] (any order; the primary leads); `at` the click's { x, y }. */
export function makeSelection(primary, name, text, others = [], at = null) {
  const same = (m) => m.db === primary.db && m.table === primary.table && m.column === primary.column;
  const key = (m, n, t) => ({ db: m.db, table: m.table, column: m.column, name: n, value: m.value, text: t, kind: m.kind ?? null });
  const marks = [key(primary, name, text), ...others.filter((m) => !same(m)).slice(0, SELECTION_KEYS_MAX - 1).map((m) => key(m, m.name, m.text))];
  return { db: primary.db, table: primary.table, column: primary.column, value: primary.value, label: marks.map((m) => `${m.name} = ${m.text}`).join(", "), marks, at }; // the label names every key of the mark (the status bar, View data's title)
}

/** Whether Exclude can be offered for the mark: one key is a plain `not in` list; several keys are one combined `NOT (a AND b)` (an "exclude this mark" filter, D189), which needs every key to be comparable in a calculation. */
export const excludable = (sel) => { const marks = selectionMarks(sel); return marks.length === 1 || marks.every((m) => m.kind); };

/** Whether two selections are the same mark: the same columns holding the same values (the click position does not count). */
export function sameMarks(a, b) {
  const x = selectionMarks(a), y = selectionMarks(b);
  return x.length === y.length && x.every((m, i) => m.table === y[i].table && m.column === y[i].column && String(m.value) === String(y[i].value));
}
