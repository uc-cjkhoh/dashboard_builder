// The editor's click selection — pure, DOM-free (tests/js/selection-model.test.mjs). A click on a mark selects it; the mark can hold several dimension values
// (Region and Quarter on one axis), and the selection card lists every one, then offers ONE Keep only / Exclude for the mark as a whole (D184). The selection is
// transient: held on the sheet, never restored from a workbook.
//   selection = { db, table, column, value, label, action, marks: [{ db, table, column, name, value, text, kind }], at: { x, y } | null }
// `db / table / column / value` stay the primary mark's own (the dashboard's cross-filter and View data read them); `marks` holds every key of the mark, the
// primary first; `kind` ("text" | "number" | "boolean" | null) is how a calculation can compare the key's value (null: it can't, so a combined Exclude is not offered);
// `action` ("keep" | "exclude" | null: a plain highlight) belongs to the mark as a whole; `at` is where the click happened (the card sits there; never saved).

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
export function makeSelection(primary, name, text, others = [], at = null, action = null) {
  const same = (m) => m.db === primary.db && m.table === primary.table && m.column === primary.column;
  const key = (m, n, t) => ({ db: m.db, table: m.table, column: m.column, name: n, value: m.value, text: t, kind: m.kind ?? null });
  const marks = [key(primary, name, text), ...others.filter((m) => !same(m)).slice(0, SELECTION_KEYS_MAX - 1).map((m) => key(m, m.name, m.text))];
  return { db: primary.db, table: primary.table, column: primary.column, value: primary.value, label: marks.map((m) => `${m.name} = ${m.text}`).join(", "), action, hidden: action === "keep" || action === "exclude", marks, at }; // the label names every key of the mark (the status bar, View data's title)
}

/** Whether the selection filters anything: it is on Keep only or Exclude. */
export const selectionActive = (sel) => sel?.action === "keep" || sel?.action === "exclude";

/** The selection set to `action`; the same action again returns it to a plain highlight. Returns a copy. */
export const withAction = (sel, action) => { const next = sel.action === action ? null : action; return { ...sel, action: next, hidden: next !== null }; };

/** Whether the selection's card is closed: choosing Keep only / Exclude applies the action and closes the card (the Filters pill still shows and removes it); a plain highlight keeps its card open. */
/** What closing the card (✕, Esc) leaves: a plain highlight is cleared (null); a mark with Keep only / Exclude keeps its filter and only loses the card. */
export const closeCard = (sel) => (selectionActive(sel) ? { ...sel, hidden: true } : null);

/** The selection with its card open again (a click on a mark whose filter is applied), placed at `at`. */
export const reopenCard = (sel, at) => ({ ...sel, hidden: false, at: at ?? sel.at ?? null });

export const cardHidden = (sel) => !!sel?.hidden && selectionActive(sel);

/** Whether Exclude can be sent for the mark: one key is a plain `!=`; several are one combined condition, which needs every key to be comparable in a calculation. */
export const excludable = (sel) => { const marks = selectionMarks(sel); return marks.length === 1 || marks.every((m) => m.kind); };

const field = (m) => ({ k: "field", db: m.db, table: m.table, column: m.column });
const balanced = (op, nodes) => (nodes.length === 1 ? nodes[0] : { k: "logic", op, l: balanced(op, nodes.slice(0, nodes.length >> 1)), r: balanced(op, nodes.slice(nodes.length >> 1)) }); // balanced keeps the tree shallow
// "This key holds this value", never NULL: a NULL column is simply not it (so `NOT` of the whole is still true or false, and the rows that hold a NULL stay).
const holds = (m) => {
  const v = String(m.value);
  const is = m.kind === "boolean" ? (/^(true|1)$/i.test(v) ? field(m) : { k: "not", arg: field(m) })
    : { k: "cmp", op: "=", l: m.kind === "number" ? { k: "fn", fn: "text", args: [field(m)] } : field(m), r: { k: "str", v } };
  return { k: "logic", op: "and", l: { k: "not", arg: { k: "isnull", arg: field(m) } }, r: is };
};

/**
 * The bound filters the selection becomes (`involved` = "db\0table" keys the query reads; `keyOf(db, table)` makes one). Keep only: one `=` per key, which the query ANDs
 * (`Region = East AND Quarter = Q2`). Exclude: the same condition negated as ONE filter (`NOT (Region = East AND Quarter = Q2)`), so a row that matches only part of the mark
 * stays — two `!=` would also drop every other quarter of East. Several keys are a calculation filter (`aggregated`: the relationship totals before the join, which takes none). A mark that can't be
 * excluded as a whole (`excludable`, a key off the query's tables, `aggregated`) sends nothing rather than something broader.
 */
export function selectionFilterList(sel, involved, keyOf, aggregated = false) {
  if (!selectionActive(sel)) return [];
  const marks = selectionMarks(sel).filter((m) => m.value != null);
  const inQuery = marks.filter((m) => involved.includes(keyOf(m.db, m.table)));
  if (sel.action === "keep") return inQuery.map((m) => ({ db: m.db, table: m.table, column: m.column, op: "=", value: String(m.value), values: null }));
  if (!marks.length || inQuery.length !== marks.length || !excludable(sel)) return [];
  if (marks.length === 1) return [{ db: marks[0].db, table: marks[0].table, column: marks[0].column, op: "!=", value: String(marks[0].value), values: null }];
  if (aggregated) return [];
  return [{ db: "", table: "", column: "Exclude selected mark", op: "=", value: "true", values: null, calc: { k: "not", arg: balanced("and", marks.map(holds)) } }];
}

/** The words for the selection's action: "Keep only Region = East and Quarter = Q2" / "Exclude Region = East and Quarter = Q2"; null for a plain highlight. */
export function selectionPhrase(sel) {
  if (!selectionActive(sel)) return null;
  const what = selectionMarks(sel).map((m) => (m.name ? `${m.name} = ${m.text}` : m.text)).join(" and "); // a selection made without marks (a legend click) carries its words in `label`
  return `${sel.action === "keep" ? "Keep only" : "Exclude"} ${what}`;
}

/** The Filters tile lists the selection's action as one filter (an empty list for a plain highlight). */
export const selectionPhrases = (sel) => [selectionPhrase(sel)].filter(Boolean);

/** Whether two selections are the same mark: the same columns holding the same values (the action and the click position do not count). */
export function sameMarks(a, b) {
  const x = selectionMarks(a), y = selectionMarks(b);
  return x.length === y.length && x.every((m, i) => m.table === y[i].table && m.column === y[i].column && String(m.value) === String(y[i].value));
}
