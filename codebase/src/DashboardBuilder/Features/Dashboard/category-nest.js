// The nested category axis: with two or more category dimensions each outer value is written once, centred
// over the run of categories it covers, instead of being repeated in every joined label ("East / Q1").
// Pure: unit-tested in tests/js/category-nest.test.mjs. The drawing (chart.js) reads this plan.
// Design and rules: docs/development/backlog/category-axis-nesting.md.

export const NEST = {
  maxRows: 3,       // header rows drawn: the inner row plus at most two outer rows (more dimensions merge, outermost first)
  minFitShare: 0.5, // nest only when at least this share of the outer labels fit their span in full
  charPx: 7.5,      // rough glyph width at --fs-body (14px)
  padPx: 4,         // room a label keeps clear of its span's edges
};

const text = (v) => (v == null ? "—" : String(v));
const textPx = (s, measure) => Math.ceil(measure ? measure(s) : s.length * NEST.charPx) + NEST.padPx; // `measure(text)` = the real width in px, when the page can measure

/** Past NEST.maxRows levels the outermost ones join into one level ("a / b"), so at most maxRows remain. */
export function mergeLevels(tuples, maxRows = NEST.maxRows) {
  const depth = tuples.reduce((d, t) => Math.max(d, t.length), 0);
  if (depth <= maxRows) return tuples;
  const join = depth - maxRows + 1; // how many outermost levels become one
  return tuples.map((t) => [t.slice(0, join).map(text).join(" / "), ...t.slice(join)]);
}

/**
 * The spans of one outer level: a run of adjacent categories sharing every key from the outermost down to
 * this level. Returns [{ label, start, count }]; a null key is labelled "—".
 */
export function outerSpans(tuples, level) {
  const spans = [];
  let prev = null;
  tuples.forEach((t, i) => {
    const prefix = t.slice(0, level + 1).map(text);
    const same = prev && prefix.every((p, j) => p === prev[j]);
    if (same) spans[spans.length - 1].count++;
    else spans.push({ label: prefix[level], start: i, count: 1 });
    prev = prefix;
  });
  return spans;
}

/**
 * How a category axis draws its labels. `slotPx` is the width one category takes along the axis.
 * `opts.measure(text)` measures a label in px (else a per-character estimate), `opts.maxRows`, `opts.minFitShare` override the NEST defaults.
 * - Not nested: { nest: false, labels } — one joined label per category, on the single-row fitting ladder.
 * - Nested: { nest: true, inner, rows } — `inner` the innermost label per category, `rows` the outer rows
 *   (outermost first), each a list of spans. Nested only when there are two or more levels and at least
 *   NEST.minFitShare of the outer labels fit their span in full; otherwise the axis keeps joined labels.
 */
export function nestPlan(tuples, slotPx, opts = {}) {
  const joined = () => ({ nest: false, labels: tuples.map((t) => t.map(text).join(" / ")) });
  if (!tuples.length || tuples.reduce((d, t) => Math.max(d, t.length), 0) < 2) return joined();
  const merged = mergeLevels(tuples, opts.maxRows ?? NEST.maxRows);
  const depth = merged.reduce((d, t) => Math.max(d, t.length), 0);
  const rows = Array.from({ length: depth - 1 }, (_, level) => outerSpans(merged, level));
  const spans = rows.flat();
  const fits = spans.filter((s) => textPx(s.label, opts.measure) <= s.count * slotPx).length;
  if (fits < spans.length * (opts.minFitShare ?? NEST.minFitShare)) return joined();
  const names = Array.isArray(opts.names) && opts.names.length === tuples[0].length ? mergeLevels([opts.names], opts.maxRows ?? NEST.maxRows)[0].map(text) : null; // the field behind each header row, outermost first (the same levels join the same way)
  return { nest: true, inner: merged.map((t) => text(t[depth - 1])), rows, ...(names ? { names } : {}) };
}

/**
 * The formatted key tuple behind each category, formatted exactly as the joined label is, or null when the tuples
 * cannot form header rows (fewer than two keys, or rows with different numbers of keys, as an "Other" row may have).
 * `keyRows` is one array of raw keys per category; `fmt(key, level)` formats one.
 */
export function categoryTuples(keyRows, fmt) {
  const depth = keyRows[0]?.length ?? 0;
  if (depth < 2 || !keyRows.every((k) => k.length === depth)) return null;
  return keyRows.map((keys) => keys.map((k, i) => (k == null ? "—" : fmt(k, i))));
}
