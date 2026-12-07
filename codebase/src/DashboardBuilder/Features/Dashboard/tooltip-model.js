// Tooltip text template — pure, DOM-free (unit-tested under tests/js/).
// A sheet's `tooltipText` is user text with <Field> placeholders: "Sales for <customers.name>: <sum(amount)>".
// The chart tooltip is HTML, so every part (literal text AND substituted values) is escaped here; nothing
// the user typed ever reaches the tooltip as markup.
import { LIMITS } from "../Core/validate.js";
import { lineStyleCss, lineIsBlock, charPropsAt } from "./tooltip-style.js";

const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

/** Split a template into literal and field parts, each with its offsets in the text: [{ text, from, to } | { field, from, to }] and the distinct field names.
 *  A `<` with no closing `>` (or a nested `<`) is plain text. */
function scanTooltip(text) {
  const parts = [];
  const fields = [];
  const s = String(text ?? "");
  const lit = (t, from) => { if (!t) return; const last = parts[parts.length - 1]; if (last && "text" in last) { last.text += t; last.to = from + t.length; } else parts.push({ text: t, from, to: from + t.length }); };
  let i = 0;
  while (i < s.length) {
    const open = s.indexOf("<", i);
    if (open < 0) { lit(s.slice(i), i); break; }
    const close = s.indexOf(">", open + 1);
    const inner = close < 0 ? null : s.slice(open + 1, close);
    if (inner == null || inner.includes("<") || !inner.trim()) { lit(s.slice(i, open + 1), i); i = open + 1; continue; }
    lit(s.slice(i, open), i);
    const name = inner.trim();
    parts.push({ field: name, from: open, to: close + 1 });
    if (!fields.includes(name)) fields.push(name);
    i = close + 1;
  }
  return { parts, fields };
}

/** Split a template into literal and field parts: { parts: [{ text } | { field }], fields: [name…] }.
 *  A `<` with no closing `>` (or a nested `<`) is plain text. */
export function parseTooltip(text) {
  const { parts, fields } = scanTooltip(text);
  return { parts: parts.map(({ from: _f, to: _t, ...p }) => p), fields };
}

/** Validate user text: blank → null (the automatic tooltip); otherwise trimmed text ≤ LIMITS.tooltipText. */
export function checkTooltipText(raw) {
  if (raw == null) return { ok: true, value: null };
  if (typeof raw !== "string") return { ok: false, error: "Tooltip text must be text." };
  const v = raw.trim();
  if (!v) return { ok: true, value: null };
  if (v.length > LIMITS.tooltipText) return { ok: false, error: `Tooltip text must be at most ${LIMITS.tooltipText} characters.` };
  return { ok: true, value: v };
}

/** A name → value lookup over a plain object (own properties only). */
export const lookupFrom = (obj) => (name) => (Object.prototype.hasOwnProperty.call(obj, name) ? obj[name] : undefined);

/** Render a template to safe HTML. `lookup(name)` returns the formatted value or undefined; an unknown
 *  field shows as its literal (escaped) <name>. Newlines become <br>. `style` (optional, tooltip-style.js) styles
 *  each line, and the runs of a line style its characters (a field is styled by the run its `<` lies in); the chart tooltip and the editor's preview both render through here. */
export function tooltipHtml(text, lookup, style = null) {
  const lines = [{ base: 0, atoms: [] }]; // atoms: { s, e (offsets in the line), raw } for literal text, { s, e, html } for a field
  for (const p of scanTooltip(text).parts) {
    const L = () => lines.at(-1);
    if ("text" in p) {
      let at = 0;
      const chunk = (to) => { if (to > at) L().atoms.push({ s: p.from + at - L().base, e: p.from + to - L().base, raw: p.text.slice(at, to) }); };
      for (const m of p.text.matchAll(/\r?\n/g)) { chunk(m.index); at = m.index + m[0].length; lines.push({ base: p.from + at, atoms: [] }); }
      chunk(p.text.length);
    } else {
      const v = lookup(p.field);
      L().atoms.push({ s: p.from - L().base, e: p.to - L().base, html: v === undefined || v === null ? esc(`<${p.field}>`) : `<b>${esc(v)}</b>` });
    }
  }
  // An aligned line is a block (text-align needs a box); a block already ends its line, so a <br> goes only between two inline lines.
  let out = "", prevBlock = true;
  lines.forEach((L, i) => {
    const entry = style?.[i], runs = entry?.runs?.length ? entry.runs : null;
    const wrap = (html, at) => { const css = runs && html ? lineStyleCss(charPropsAt(entry, at)) : ""; return css ? `<span style="${css}">${html}</span>` : html; };
    let h = "";
    for (const a of L.atoms) {
      if (a.raw === undefined) { h += wrap(a.html, a.s); continue; }
      const cuts = runs ? [...new Set(runs.flatMap((r) => [r.from, r.to]))].filter((x) => x > a.s && x < a.e).sort((x, y) => x - y) : [];
      let from = a.s;
      for (const c of [...cuts, a.e]) { h += wrap(esc(a.raw.slice(from - a.s, c - a.s)), from); from = c; }
    }
    const css = runs ? lineStyleCss({ align: entry.align }) : lineStyleCss(entry), block = lineIsBlock(entry);
    if (i && !block && !prevBlock) out += "<br>";
    out += block ? `<div style="${css}">${h || "&#8203;"}</div>` : css && !runs ? `<span style="${css}">${h}</span>` : h;
    prevBlock = block;
  });
  return out;
}

/** The fields an editor can offer, with a sample (first mark) value (measures also their raw value, for per-field formats): group-by / mark fields
 *  ({ name, values }) first, then the measures (`measureNames` with the first row's `measureSamples`). */
export function tooltipCatalog(dimFields, measureNames, measureSamples, measureRaw = []) {
  const seen = new Set();
  const out = [];
  for (const f of dimFields ?? []) if (!seen.has(f.name)) { seen.add(f.name); out.push({ name: f.name, sample: String(f.values?.[0] ?? ""), kind: "dim" }); }
  (measureNames ?? []).forEach((n, i) => { if (!seen.has(n)) { seen.add(n); out.push({ name: n, sample: String(measureSamples?.[i] ?? ""), kind: "measure", ...(measureRaw[i] !== undefined ? { raw: measureRaw[i] } : {}) }); } });
  return out;
}
