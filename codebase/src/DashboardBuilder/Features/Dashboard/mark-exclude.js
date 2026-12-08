// The "exclude this mark" filter (D184, D189) — pure, DOM-free (tests/js/mark-exclude.test.mjs). A mark that holds several dimension values (Region = East and Quarter = Q2) is excluded as ONE
// condition, `NOT (Region = East AND Quarter = Q2)`, because two `!=` would also drop every other quarter of East. A saved filter on one field can't say that, so the sheet keeps it as
//   { db, table, column, category, op: "notmark", marks: [{ db, table, column, name, value, text, kind }] }   (the primary key's own db / table / column; 2 to MARK_KEYS_MAX keys)
// and the plan turns it into the one calculation filter below, the way a filter on a calculated field travels (the server compiles the tree against the catalog; nothing is evaluated here).

/** Most keys one excluded mark holds (the selection's own cap). */
export const MARK_KEYS_MAX = 6;

/** A value-bearing key's kind: how a calculation can compare it. */
export const MARK_KINDS = new Set(["text", "number", "boolean"]);

const field = (m) => ({ k: "field", db: m.db, table: m.table, column: m.column });
const balanced = (op, nodes) => (nodes.length === 1 ? nodes[0] : { k: "logic", op, l: balanced(op, nodes.slice(0, nodes.length >> 1)), r: balanced(op, nodes.slice(nodes.length >> 1)) }); // balanced keeps the tree shallow
// "This key holds this value", never NULL: a NULL column is simply not it (so `NOT` of the whole is still true or false, and the rows that hold a NULL stay).
const holds = (m) => {
  const v = String(m.value);
  const is = m.kind === "boolean" ? (/^(true|1)$/i.test(v) ? field(m) : { k: "not", arg: field(m) })
    : { k: "cmp", op: "=", l: m.kind === "number" ? { k: "fn", fn: "text", args: [field(m)] } : field(m), r: { k: "str", v } };
  return { k: "logic", op: "and", l: { k: "not", arg: { k: "isnull", arg: field(m) } }, r: is };
};

/** The calculation tree of `NOT (k1 = v1 AND k2 = v2 …)` over the keys of a mark. */
export const markExcludeTree = (marks) => ({ k: "not", arg: balanced("and", marks.map(holds)) });

/** The one server filter an "exclude this mark" sends: a calculation filter (`db` / `table` empty, the tree on `calc`), true for every row but the mark's. */
export const markExcludeWire = (marks) => ({ db: "", table: "", column: "Exclude selected mark", op: "=", value: "true", values: null, calc: markExcludeTree(marks) });

/** Whether `marks` is a well-formed list of keys for an "exclude this mark" filter, and `maxValue` the longest value allowed. Returns an error sentence or null. */
export function markExcludeProblem(marks, maxValue = 1000) {
  if (!Array.isArray(marks) || marks.length < 2 || marks.length > MARK_KEYS_MAX) return `An excluded mark holds 2 to ${MARK_KEYS_MAX} values.`;
  for (const m of marks) {
    if (!m || typeof m !== "object" || ![m.db, m.table, m.column].every((x) => typeof x === "string" && x)) return "An excluded mark names a value with no field.";
    if (typeof m.value !== "string" || m.value.length > maxValue) return "An excluded mark's value must be text of at most " + maxValue + " characters.";
    if (!MARK_KINDS.has(m.kind)) return `${m.column} can't be compared in an excluded mark.`;
  }
  return null;
}

/** The "exclude this mark" filter for a selection's keys (every key with a value; each a string `value`). */
export function markExcludeFilter(marks, category) {
  const [p] = marks;
  return { db: p.db, table: p.table, column: p.column, category, op: "notmark", marks: marks.map((m) => ({ db: m.db, table: m.table, column: m.column, name: m.name ?? null, value: String(m.value), text: m.text ?? String(m.value), kind: m.kind })) };
}

/** Whether two "exclude this mark" filters are the same exclusion (the same keys holding the same values, in any order). */
export function sameMarkExclude(a, b) {
  if (a?.op !== "notmark" || b?.op !== "notmark" || a.marks.length !== b.marks.length) return false;
  const id = (m) => `${m.db}\u0000${m.table}\u0000${m.column}\u0000${m.value}`;
  const ids = new Set(a.marks.map(id));
  return b.marks.every((m) => ids.has(id(m)));
}

/** The words for an excluded mark: "orders.region = EU and orders.channel = app". */
export const markExcludeWords = (marks) => marks.map((m) => `${m.name ?? m.column} = ${m.text ?? m.value}`).join(" and ");
