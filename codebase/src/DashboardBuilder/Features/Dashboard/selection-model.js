// The editor's click selection — pure, DOM-free (tests/js/selection-model.test.mjs). A click on a mark selects it; the mark can hold several dimension values
// (Region and Quarter on one axis). A Ctrl / Cmd / Shift click adds another mark (D192), so a selection is a list of marks. The docked selection bar names them and
// offers Keep only / Exclude for the marks as a whole. Choosing one does not keep the selection: it becomes ordinary saved filters (filter-members.js `selectionFilters`,
// D188) and the selection is cleared. The selection is therefore only ever a highlight with its bar: transient, held on the sheet, never restored from a workbook.
//   selection = { db, table, column, value, label, marks: [{ db, table, column, name, value, text, kind }], at: { x, y } | null, also?: [selection …] }
// `db / table / column / value` stay the FIRST mark's own (the dashboard's cross-filter and View data read them); `marks` holds every key of that mark, the
// primary first; `kind` ("text" | "number" | "boolean" | null) is how a value reads; `at` is where the click happened (no longer used for placement; never saved).
// `also` holds the other marks of a multi-mark selection, each a plain single-mark selection with the SAME key columns (`selectionList` reads both together).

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


// --- a selection of several marks (D192) ----------------------------------------------------------------------------------------------------------------------

/** Most marks one selection holds. Keep only folds them into member lists (the server takes 500 values per `in`); Exclude adds one filter per multi-key mark against the 8 own filters, and says so when it is over. */
export const SELECTION_MARKS_MAX = 24;

/** Every mark of a selection as a plain single-mark selection, the first leading; [] for none. */
export const selectionList = (sel) => (sel ? [sel, ...(Array.isArray(sel.also) ? sel.also : [])] : []);

const keyId = (m) => `${m.db}\u0000${m.table}\u0000${m.column}`;
const keyIds = (sel) => selectionMarks(sel).map(keyId).sort().join("|");
/** Marks can be selected together only when they hold the same key columns (a legend member holds one key and a bar two: they replace each other). */
const sharesKeys = (a, b) => keyIds(a) === keyIds(b);
const plain = (sel) => { const { also, ...rest } = sel; return rest; };
const fromList = (list) => (list.length ? (list.length === 1 ? list[0] : { ...list[0], also: list.slice(1) }) : null);

/**
 * What a Ctrl / Cmd / Shift click on `mark` (a plain single-mark selection) does to `sel`: adds the mark, or removes it when it is already in. A mark that holds other key columns than the
 * selection's (or a selection with no marks, such as a legend member) replaces it instead. Returns `{ selection, added }`, `selection` null when the last mark goes; `full: true` when the cap stopped an add.
 */
export function toggleMark(sel, mark) {
  const m = plain(mark), list = selectionList(sel).map(plain);
  if (!list.length || !sharesKeys(list[0], m) || !Array.isArray(list[0].marks) || !list[0].marks.length) return { selection: m, added: true };
  const at = list.findIndex((x) => sameMarks(x, m));
  if (at >= 0) { list.splice(at, 1); return { selection: fromList(list), added: false }; }
  if (list.length >= SELECTION_MARKS_MAX) return { selection: sel, added: false, full: true };
  return { selection: fromList([...list, m]), added: true };
}

/** Whether a plain click on `mark` leaves the selection as it is (it is the one mark selected) — the click that clears it. */
export const isOnlyMark = (sel, mark) => selectionList(sel).length === 1 && sameMarks(sel, mark);

/** The words for a selection, per key column: "region = EU, US · channel = app" (one mark: its own label, "region = EU, channel = app"). */
export function selectionLabel(sel) {
  const list = selectionList(sel);
  if (!sel) return "";
  if (list.length <= 1) { // one mark reads as several do: the short column names ("region = EU, channel = app"), never "orders.region"
    const ms = Array.isArray(sel.marks) && sel.marks.length ? sel.marks : null;
    return ms ? ms.map((k) => { const name = shortName(k, ms); return name ? `${name} = ${k.text}` : k.text; }).join(", ") : sel.label ?? "";
  }
  const first = selectionMarks(list[0]);
  return first.map((k, i) => {
    const texts = [...new Set(list.map((x) => { const ms = selectionMarks(x); return (ms.find((m) => keyId(m) === keyId(k)) ?? ms[i])?.text; }).filter((t) => t != null))];
    const name = shortName(k, first);
    return name ? `${name} = ${texts.join(", ")}` : texts.join(", ");
  }).join(" · ");
}

/** The bar's line: how many marks and which values. */
export function selectionSummary(sel) {
  const n = selectionList(sel).length;
  return { count: n, text: selectionLabel(sel), title: n === 1 ? "1 mark" : `${n} marks` };
}

/**
 * Whether Keep only is exact for the selected marks, as a sentence when it is not (null when it is). One mark, or marks in one key column, are a plain member list. Marks in several key columns
 * become one list per column, which keeps every COMBINATION of those values: it is exact only when the marks are all of those combinations (both regions in both channels), else it would keep
 * marks that were not selected (a filter can't say "EU and app, or US and web"). Exclude has no such limit: it is one filter per mark.
 */
export function keepProblem(sel) {
  const list = selectionList(sel);
  if (list.length <= 1) return null;
  const rows = list.map((x) => selectionMarks(x));
  const ids = rows[0].map(keyId);
  if (ids.length <= 1) return null;
  const cols = ids.map((id) => new Set(rows.map((r) => String(r.find((m) => keyId(m) === id)?.value))));
  const combos = new Set(rows.map((r) => ids.map((id) => String(r.find((m) => keyId(m) === id)?.value)).join("\u0001")));
  const grid = cols.reduce((n, c) => n * c.size, 1);
  if (combos.size === grid) return null;
  return `Keep only needs the marks to cover every combination of their values (${cols.map((c) => c.size).join(" × ")} = ${grid} marks here, ${combos.size} selected). Select the missing marks, or use Exclude.`;
}
