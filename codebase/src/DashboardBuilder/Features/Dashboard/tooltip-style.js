// Tooltip line styles + editor line model (the Tooltip flyout's editor) — pure, DOM-free (unit-tested under tests/js/).
// A sheet's `tooltipStyle` is null or an array aligned to the lines of `tooltipText` (split on "\n"):
// [{ font?: <TIP_FONTS key>, size?: 14|16|24, bold?: true, italic?: true, underline?: true, align?: "left"|"center"|"right", color?: <TIP_COLOURS key> | "#rrggbb",
//    runs?: [{ from, to, font?, size?, bold?, italic?, underline?, color? }] }].
// The character keys on the line style the whole line; a run restyles the characters from..to (offsets in that line's template text, sorted, never overlapping) and overlays the line's
// own keys, so a file without runs means exactly what it did before. `align` is a block style: it lives on the line only, never in a run.
// Sizes come from the type scale, fonts and the palette colours are design-token keys. The one user value that reaches a style attribute is a custom colour, and only as a
// strict lowercase #rrggbb (HEX_COLOUR): six hex digits, nothing else can be written, as with member colours (it is data, not a CSS literal, and does not follow the theme).
import { LIMITS } from "../Core/validate.js";
import { FONT_CHOICES, MS_FONT_CHOICES } from "./font-model.js";

export const TIP_SIZES = [14, 16, 24];
/** A custom colour as stored: # and six hex digits, lowercase. The only free value a tooltip style can hold, so it is tested again where it is written into CSS. */
export const HEX_COLOUR = /^#[0-9a-f]{6}$/;
const isColour = (v) => typeof v === "string" && (has(TIP_COLOURS, v) || HEX_COLOUR.test(v));
/** Palette key → the CSS token it resolves to (the tooltip is DOM, so var() follows the theme). */
export const TIP_COLOURS = { ink: "--ink", muted: "--ink-3", accent: "--accent-ink", ok: "--ok-ink", warn: "--warn-ink", dim: "--dim-ink", meas: "--meas-ink", enc: "--enc-ink" };
/** [key, label] — the families a line can wear: the worksheet's own three and the Microsoft Typography fonts (the Label flyout's list); the default (the app's font) is "no key". */
export const TIP_FONTS = Object.freeze([...FONT_CHOICES, ...MS_FONT_CHOICES].filter((c) => c[0] !== "default"));
const FONT_KEYS = new Set(TIP_FONTS.map((c) => c[0]));
export const TIP_ALIGNS = ["left", "center", "right"];
export const TIP_COLOUR_LABELS = { ink: "Text", muted: "Muted", accent: "Accent", ok: "Green", warn: "Amber", dim: "Blue", meas: "Teal", enc: "Violet" };

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/** The keys that style characters (a run can hold them); `align` styles the whole line only. */
const CHARS = ["font", "size", "bold", "italic", "underline", "color"];
const charsOf = (o) => Object.fromEntries(CHARS.filter((k) => o[k] != null).map((k) => [k, o[k]]));
const sameProps = (a, z) => CHARS.every((k) => a[k] === z[k]);

/** Copy the character keys of `e` into `s` -> an error text, or "" when they are all valid. */
function readChars(e, s) {
  if (e.size != null) { if (!TIP_SIZES.includes(e.size)) return `Tooltip font size must be one of ${TIP_SIZES.join(", ")}.`; s.size = e.size; }
  if (e.font != null) { if (typeof e.font !== "string" || !FONT_KEYS.has(e.font)) return "Tooltip font must be one of the listed fonts."; s.font = e.font; }
  for (const k of ["bold", "italic", "underline"]) if (e[k] != null) { if (typeof e[k] !== "boolean") return `Tooltip ${k} must be on or off.`; if (e[k]) s[k] = true; }
  if (e.color != null) {
    const c = typeof e.color === "string" && /^#[0-9a-f]{6}$/i.test(e.color) ? e.color.toLowerCase() : e.color; // a file's #A1B2C3 is kept as #a1b2c3
    if (!isColour(c)) return "Tooltip colour must be a palette colour or #rrggbb.";
    s.color = c;
  }
  return "";
}

/** Validate a stored style -> { ok, value } (value null when nothing is styled; defaults and trailing blanks are trimmed). `text` (the template, optional): when given, a run
 *  must lie inside its line (out of range is refused, never clamped). */
export function checkTooltipStyle(raw, text) {
  if (raw == null) return { ok: true, value: null };
  if (!Array.isArray(raw)) return { ok: false, error: "Tooltip style must be a list." };
  if (raw.length > LIMITS.tooltipLines) return { ok: false, error: `Tooltip style covers at most ${LIMITS.tooltipLines} lines.` };
  const lens = text == null ? null : String(text).split("\n").map((t) => t.length);
  const out = [];
  for (const [i, e] of raw.entries()) {
    if (e == null) { out.push({}); continue; }
    if (typeof e !== "object" || Array.isArray(e)) return { ok: false, error: "Each tooltip line style must be an object." };
    const s = {};
    const bad = readChars(e, s);
    if (bad) return { ok: false, error: bad };
    if (e.align != null) { if (!TIP_ALIGNS.includes(e.align)) return { ok: false, error: `Tooltip alignment must be one of ${TIP_ALIGNS.join(", ")}.` }; if (e.align !== "left") s.align = e.align; } // left is the default: never stored
    if (e.runs != null) {
      if (!Array.isArray(e.runs)) return { ok: false, error: "Tooltip runs must be a list." };
      if (e.runs.length > LIMITS.tooltipRuns) return { ok: false, error: `A tooltip line has at most ${LIMITS.tooltipRuns} styled runs.` };
      const ps = [];
      for (const r of e.runs) {
        if (r == null || typeof r !== "object" || Array.isArray(r)) return { ok: false, error: "Each tooltip run must be an object." };
        if (!Number.isInteger(r.from) || !Number.isInteger(r.to) || r.from < 0 || r.to <= r.from) return { ok: false, error: "A tooltip run must cover at least one character." };
        if (lens && r.to > (lens[i] ?? 0)) return { ok: false, error: "A tooltip run runs past the end of its line." };
        const props = {};
        const why = readChars(r, props);
        if (why) return { ok: false, error: why };
        ps.push({ from: r.from, to: r.to, props });
      }
      ps.sort((a, z) => a.from - z.from);
      for (let k = 1; k < ps.length; k++) if (ps[k].from < ps[k - 1].to) return { ok: false, error: "Tooltip runs must not overlap." };
      const m = mergePieces(ps);
      if (m.length) s.runs = m.map((p) => ({ from: p.from, to: p.to, ...p.props }));
    }
    out.push(s);
  }
  while (out.length && !Object.keys(out[out.length - 1]).length) out.pop();
  return { ok: true, value: out.length ? out : null };
}

/** Whether a line is drawn as its own block (an aligned line needs a box to align in: `text-align` does nothing on an inline span). */
export const lineIsBlock = (s) => Boolean(s) && typeof s === "object" && (s.align === "center" || s.align === "right");

/** The inline style for one line ("" when unstyled). Only whitelisted values reach the string. */
export function lineStyleCss(s) {
  if (!s || typeof s !== "object") return "";
  const css = [];
  if (typeof s.font === "string" && FONT_KEYS.has(s.font)) css.push(`font-family:var(--font-${s.font})`); // design-lint-ignore: one --font-<key> token per whitelisted TIP_FONTS key, all defined in core.css (tests/js/label-appearance.test.mjs checks each)
  if (s.align === "center" || s.align === "right") css.push(`text-align:${s.align}`);
  if (TIP_SIZES.includes(s.size)) css.push(`font-size:${s.size}px`);
  if (s.bold === true) css.push("font-weight:700");
  if (s.italic === true) css.push("font-style:italic");
  if (s.underline === true) css.push("text-decoration:underline");
  if (typeof s.color === "string" && has(TIP_COLOURS, s.color)) css.push(`color:var(${TIP_COLOURS[s.color]})`);
  else if (typeof s.color === "string" && HEX_COLOUR.test(s.color)) css.push(`color:${s.color}`); // design-lint-ignore: a user's custom colour, validated to a strict #rrggbb (HEX_COLOUR); data like a member colour, not a literal in the source
  return css.join(";");
}

// ---- the editor's line list: [{ text, size?, bold?, italic?, color? }] ------------------------------------------
export function toLines(text, style) {
  return String(text ?? "").split("\n").map((t, i) => ({ text: t, ...(style?.[i] ?? {}) }));
}
/** → { text, style } for the sheet: leading / trailing blank lines are dropped together with their styles, so the style
 *  stays aligned with the (already trimmed) text; nothing but blanks → { text: "", style: null }. */
export function fromLines(lines) {
  const blank = (l) => !l.text.trim();
  let a = 0, z = lines.length;
  while (a < z && blank(lines[a])) a++;
  while (z > a && blank(lines[z - 1])) z--;
  const kept = lines.slice(a, z);
  if (!kept.length) return { text: "", style: null };
  // the sheet's text is trimmed as a whole, so the first line loses its leading and the last its trailing blanks here, and the runs move with the text
  kept[0] = retext(kept[0], kept[0].text.trimStart());
  kept[kept.length - 1] = retext(kept.at(-1), kept.at(-1).text.trimEnd());
  const text = kept.map((l) => l.text).join("\n");
  const style = checkTooltipStyle(kept.map(({ text: _t, ...s }) => s), text);
  return { text, style: style.ok ? style.value : null };
}
/** A style after the template text was edited outside the modal: kept only when the line count is unchanged (it re-aligns
 *  by index), otherwise cleared (null). */
export function styleAfterTextEdit(oldText, newText, style) {
  if (!style) return null;
  const o = String(oldText ?? "").split("\n"), nw = String(newText ?? "").split("\n");
  if (o.length !== nw.length) return null;
  // a line whose text changed keeps its style but not its runs: their offsets no longer mean anything
  return style.some((e, i) => e?.runs && o[i] !== nw[i]) ? style.map((e, i) => { if (!(e?.runs && o[i] !== nw[i])) return e; const { runs: _r, ...rest } = e; return rest; }) : style;
}
export function moveLine(lines, i, d) {
  const j = i + d;
  if (i < 0 || i >= lines.length || j < 0 || j >= lines.length) return lines;
  const out = lines.slice();
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}
export const addLine = (lines, at = lines.length) => (lines.length >= LIMITS.tooltipLines ? lines : [...lines.slice(0, at), { text: "" }, ...lines.slice(at)]);
export const removeLine = (lines, i) => (lines.length <= 1 ? lines : lines.filter((_, k) => k !== i));
const total = (lines) => lines.map((l) => l.text).join("\n").length;
/** Put `<name>` into line i between caret positions a..z (unchanged when it would pass the length limit). */
export function insertField(lines, i, name, a, z) {
  const t = lines[i].text, ins = `<${name}>`;
  const next = `${t.slice(0, a)}${ins}${t.slice(z)}`;
  if (total(lines) - t.length + next.length > LIMITS.tooltipText) return lines;
  return lines.map((l, k) => (k === i ? retext(l, next) : l)); // the line's runs follow the inserted text
}

// ---- the editor surface: one text, a style per line ---------------------------------------------------------------
// A position is { line, off } (a character offset inside the line); a range runs from `a` to `z`, in either order.
const STYLE_FIELDS = ["font", "size", "bold", "italic", "underline", "align", "color"];
const styleOf = (l) => Object.fromEntries(STYLE_FIELDS.filter((k) => l[k] != null).map((k) => [k, l[k]]));
const before = (a, z) => a.line < z.line || (a.line === z.line && a.off <= z.off);
/** The range with its start first. */
export const orderRange = (a, z) => (before(a, z) ? { a, z } : { a: z, z: a });
// A line's characters as pieces { from, to, props } that cover it end to end, each with its absolute character style (the line's own keys overlaid by the run it lies in).
// Editing works on pieces and `build` turns them back into a line, so a run never has to be patched in place.
function pieces(l) {
  const len = l.text.length, base = charsOf(l), out = [];
  let at = 0;
  for (const r of l.runs ?? []) {
    if (r.from > at) out.push({ from: at, to: r.from, props: base });
    out.push({ from: r.from, to: r.to, props: { ...base, ...charsOf(r) } });
    at = r.to;
  }
  if (at < len) out.push({ from: at, to: len, props: base });
  return out;
}
/** Sorted, non-overlapping pieces without the empty ones, adjacent equal ones merged (the input is not changed). */
function mergePieces(ps) {
  const out = [];
  for (const p of ps) {
    if (p.to <= p.from || !CHARS.some((k) => p.props[k] != null)) continue;
    const last = out.at(-1);
    if (last && last.to === p.from && sameProps(last.props, p.props)) last.to = p.to; else out.push({ from: p.from, to: p.to, props: { ...p.props } });
  }
  return out;
}
/** A line (its text and alignment from `l`) wearing the absolute pieces `ps`: one piece over the whole text becomes the line's own style, several become runs. */
function build(l, ps) {
  const out = { text: l.text };
  if (l.align != null) out.align = l.align;
  const m = mergePieces(ps);
  if (!m.length) return out;
  if (m.length === 1 && m[0].from === 0 && m[0].to === l.text.length) return { ...out, ...m[0].props };
  return { ...out, runs: m.map((p) => ({ from: p.from, to: p.to, ...p.props })) };
}
const applyKeys = (o, keys) => { const next = { ...o }; for (const [k, v] of Object.entries(keys)) { if (v === undefined) delete next[k]; else next[k] = v; } return next; };
const cut = (ps, at) => ps.flatMap((p) => (p.from < at && at < p.to ? [{ ...p, to: at }, { ...p, from: at }] : [p]));
const clip = (ps, lo, hi) => ps.filter((p) => p.to > lo && p.from < hi).map((p) => ({ from: Math.max(p.from, lo) - lo, to: Math.min(p.to, hi) - lo, props: p.props }));
/** The character style at offset `i` of a line (the nearest character when `i` is past the end; an empty line has its own keys). */
export function charPropsAt(l, i) {
  const at = Math.max(0, Math.min(i, (l.text?.length ?? Infinity) - 1)); // a rendered style entry has no text: its runs say where it ends
  return { ...charsOf(l), ...charsOf((l.runs ?? []).find((r) => r.from <= at && at < r.to) ?? {}) };
}

/**
 * Type `text` (it may hold line breaks) over the range a..z -> { lines, caret }. The first line of the range keeps its style and every line the text adds wears it too
 * (typing goes on in the format you were in: the typed text takes the style of the character before the caret); the lines the range ran over are gone, and what followed the
 * range joins the last inserted line, keeping its own runs. The input is not changed.
 */
export function replaceRange(lines, from, to, text) {
  const { a, z } = orderRange(from, to);
  const hl = lines[a.line], tl = lines[z.line];
  const head = hl.text.slice(0, a.off), tail = tl.text.slice(z.off);
  const parts = String(text ?? "").split(/\r\n|\r|\n/);
  const last = parts.length - 1;
  let made;
  if (!hl.runs && !tl.runs) {
    const style = styleOf(hl);
    made = parts.map((p, i) => ({ ...style, text: (i === 0 ? head : "") + p + (i === last ? tail : "") }));
  } else {
    const inherit = charPropsAt(hl, Math.max(0, a.off - 1)), headPs = clip(pieces(hl), 0, a.off), tailPs = clip(pieces(tl), z.off, tl.text.length);
    made = parts.map((p, i) => {
      const t = (i === 0 ? head : "") + p + (i === last ? tail : ""), at = i === 0 ? head.length : 0, base = { text: t, ...(hl.align != null ? { align: hl.align } : {}) };
      if (!t) return { ...base, ...inherit }; // an empty line has no characters to carry the style, so it keeps it as its own
      const ps = [...(i === 0 ? headPs : []), { from: at, to: at + p.length, props: inherit }, ...(i === last ? tailPs.map((q) => ({ ...q, from: q.from + at + p.length, to: q.to + at + p.length })) : [])];
      return build(base, ps);
    });
  }
  return { lines: [...lines.slice(0, a.line), ...made, ...lines.slice(z.line + 1)], caret: { line: a.line + last, off: (last === 0 ? head.length : 0) + parts[last].length } };
}
/** A line with its text replaced (an input method edited it in the browser): the common start and end are kept, the runs follow the changed middle. */
export function retext(l, text) {
  const old = l.text;
  if (old === text) return l;
  if (/[\r\n]/.test(text)) { const { runs: _r, ...rest } = l; return { ...rest, text }; }
  const max = Math.min(old.length, text.length);
  let p = 0, s = 0;
  while (p < max && old[p] === text[p]) p++;
  while (s < max - p && old[old.length - 1 - s] === text[text.length - 1 - s]) s++;
  return replaceRange([l], { line: 0, off: p }, { line: 0, off: old.length - s }, text.slice(p, text.length - s)).lines[0];
}

/** `patch` ({ key: value | undefined }) applied to lines `from`..`to` (inclusive, any order); undefined removes the key. A character key set on a whole line also leaves every run of that line,
 *  so the line is that way throughout. The input is not changed. */
export function patchLines(lines, from, to, patch) {
  const lo = Math.min(from, to), hi = Math.max(from, to);
  return lines.map((l, i) => (i < lo || i > hi ? l : patchWhole(l, patch)));
}
function patchWhole(l, patch) {
  const next = applyKeys(l, patch);
  if (!next.runs) return next;
  const keys = Object.keys(patch).filter((k) => CHARS.includes(k));
  const m = mergePieces(next.runs.map((r) => ({ from: r.from, to: r.to, props: charsOf(applyKeys(r, Object.fromEntries(keys.map((k) => [k, undefined])))) })));
  if (m.length) next.runs = m.map((p) => ({ from: p.from, to: p.to, ...p.props })); else delete next.runs;
  return next;
}
const TOKEN = /<[^<>]*>/g;
/** from..to widened so that no `<field>` token of the line is cut in two (a field is one thing: styled whole or not at all). */
export function snapRange(text, from, to) {
  for (const m of String(text).matchAll(TOKEN)) {
    if (!m[0].slice(1, -1).trim()) continue;
    const s = m.index, e = s + m[0].length;
    if (s < from && from < e) from = s;
    if (s < to && to < e) to = e;
  }
  return [from, to];
}
/**
 * The toolbar's patch applied to the selection `start`..`end` (positions, any order). A line key (`align`) always goes to every line the selection touches. A character key goes to the
 * highlighted characters only (a `<field>` token is never cut); with nothing highlighted (a caret) it goes to the whole line, as before. The input is not changed.
 */
export function patchRange(lines, start, end, patch) {
  const lineKeys = {}, charKeys = {};
  for (const [k, v] of Object.entries(patch)) (CHARS.includes(k) ? charKeys : lineKeys)[k] = v;
  const { a, z } = orderRange(start, end);
  const caret = a.line === z.line && a.off === z.off, any = Object.keys(charKeys).length > 0;
  return lines.map((l, i) => {
    if (i < a.line || i > z.line) return l;
    const withLine = applyKeys(l, lineKeys);
    if (!any) return withLine;
    const len = l.text.length;
    if (caret) return patchWhole(withLine, charKeys);
    if (!len) return i > a.line && i < z.line ? applyKeys(withLine, charKeys) : withLine; // an empty line inside the highlight takes the style for what is typed there
    const [lo, hi] = snapRange(l.text, i === a.line ? a.off : 0, i === z.line ? z.off : len);
    if (hi <= lo) return withLine;
    if (lo === 0 && hi === len) return patchWhole(withLine, charKeys);
    const ps = cut(cut(pieces(withLine), lo), hi).map((p) => (p.from >= lo && p.to <= hi ? { ...p, props: applyKeys(p.props, charKeys) } : p));
    return build(withLine, ps);
  });
}
/** The character style the selection shares: a key is there only when every highlighted character has that value (a caret reads the character before it). What the toolbar shows. */
export function selectionProps(lines, start, end) {
  const { a, z } = orderRange(start, end);
  const sets = [];
  if (a.line === z.line && a.off === z.off) sets.push(charPropsAt(lines[a.line], a.off - 1));
  else {
    for (let i = a.line; i <= z.line; i++) {
      const l = lines[i], len = l.text.length;
      if (!len) continue;
      const lo = i === a.line ? a.off : 0, hi = i === z.line ? z.off : len;
      for (const p of pieces(l)) if (p.from < hi && p.to > lo) sets.push(p.props);
    }
    if (!sets.length) sets.push(charsOf(lines[a.line]));
  }
  return Object.fromEntries(CHARS.filter((k) => sets[0][k] != null && sets.every((s) => s[k] === sets[0][k])).map((k) => [k, sets[0][k]]));
}
/** Where Ctrl+Backspace stops: the start of the word before `off` (spaces first, then the word). */
export function wordStart(text, off) {
  let i = off;
  while (i > 0 && /\s/.test(text[i - 1])) i--;
  while (i > 0 && !/\s/.test(text[i - 1])) i--;
  return i;
}
/** Where Ctrl+Delete stops: the end of the word after `off` (the word first, then the spaces). */
export function wordEnd(text, off) {
  let i = off;
  while (i < text.length && !/\s/.test(text[i])) i++;
  while (i < text.length && /\s/.test(text[i])) i++;
  return i;
}
