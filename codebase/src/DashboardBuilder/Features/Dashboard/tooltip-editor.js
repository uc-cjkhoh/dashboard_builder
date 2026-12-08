// The Tooltip tile's editor, laid out like Tableau's Edit Tooltip inside the Marks flyout (`div.ws-flyedit`): a formatting toolbar (font, size, Bold / Italic / Underline, colour,
// alignment, Insert ▾, clear), one text editor, the always-visible preview, the behaviour checkboxes (Show tooltips with its mode, command buttons), the field formats and the
// Tooltip card's fields, and Reset.
// The editor is one contenteditable surface with a block per line, and the browser never edits it: every change (typing, Enter, paste, delete, cut, undo) arrives as a
// `beforeinput`, is applied to the model (tooltip-style.js `replaceRange`: text plus one style per line) and the surface is drawn again from the model, so there is no HTML
// to read back or to sanitise. The toolbar formats the highlighted characters when there is a highlight (a style run inside the line), and the whole line the caret is in when there is
// none; alignment is always a whole-line style.
// It commits live, like every flyout: the text group (text, styles, field formats) a moment after typing stops, on leaving the editor, and on close (`flush`); the behaviour
// checkboxes, a field format and a card-field removal at once. An invalid draft is never committed (the error line says why; closing with one reverts it, with a toast).
// A commit re-renders the worksheet, which rebuilds the flyout: this editor is built once per sheet and its nodes are kept in place (dashboards.js `tooltipFly`), so the caret,
// the selection, an open Insert menu, the undo steps and a composition survive; `sync()` re-reads what the sheet owns (behaviour, card fields, the drawn fields).
// DOM only — the rules are in tooltip-style.js, tooltip-model.js and tooltip-behaviour-model.js.
import { confirmDestructive } from "../Core/ui.js";
import { icon } from "../Core/icons.js";
import { LIMITS } from "../Core/validate.js";
import { tooltipHtml, parseTooltip } from "./tooltip-model.js";
import { TIP_NUMBER_FORMATS, TIP_DATE_FORMATS, checkTooltipFormats, pruneFormats, looksDate, sampleLookup } from "./tooltip-formats.js";
import { MAX_DECIMALS } from "../Core/sheet-schema.js";
import { luminance } from "./contrast.js";
import { isHex6, normHex } from "../Core/palette-model.js";
import { TIP_SIZES, TIP_COLOURS, TIP_COLOUR_LABELS, HEX_COLOUR, TIP_FONTS, lineStyleCss, toLines, fromLines, moveLine, replaceRange, retext, patchRange, selectionProps, orderRange, wordStart, wordEnd } from "./tooltip-style.js";
import { tooltipControlSpecs, withTooltipSetting } from "./tooltip-behaviour-model.js";

let seq = 0;
const el = (tag, cls, t) => { const e = document.createElement(tag); if (cls) e.className = cls; if (t !== undefined) e.textContent = t; return e; };
const STYLE_KEYS = ["font", "size", "bold", "italic", "underline", "align", "color"];
const SHOWN_LABEL = { showTooltips: "Show tooltips", tooltipButtons: "Include command buttons" }; // the spec's own labels are the Format panel's; here the checkboxes read like Tableau's
const HISTORY = 100;       // undo steps kept
const COMMIT_DELAY = 400;  // ms of quiet after an edit before the text group is committed

/** `state()` is read each time it is needed, never captured: { text, style, formats, format, fields, behaviour, markFields } — the sheet's tooltipText / tooltipStyle / tooltipFormats and
 *  Format config; `fields`: [{ name, sample, kind }] the drawn chart offers; `behaviour`: { type, gate, note } for tooltipControlSpecs (null: no behaviour controls);
 *  `markFields`: the names of the fields held on the Tooltip card (each can be removed).
 *  `commit(patch)` receives one group at a time: { text, style, formats } (the validated text group; "" / null = the automatic tooltip), { format } (the whole next Format),
 *  or { dropMarkFields: [index] } (an index into `markFields`). `section(label, nodes, heading)` builds one `.ws-flyedit__group`; only Preview shows its title (a bordered box with no label would read as a second text field), every other section is named by its own controls.
 *  Returns { root, sync, focus, flush, destroy }. */
export function createTooltipEditor({ state, commit, section }) {
  const n = ++seq;
  const st0 = state();
  let lines = toLines(st0.text ?? "", st0.style ?? null);
  let formats = st0.formats ? structuredClone(st0.formats) : {}; // draft per-field formats { name: { number?, decimals?, date? } }
  const end = { line: lines.length - 1, off: lines.at(-1).text.length };
  let sel = { start: end, end };                                  // the selection, as { line, off } positions in the model: what the toolbar formats and Insert writes over
  const past = [], future = [];                                   // undo / redo: [{ lines, sel }]
  const fields = () => state().fields ?? [];
  const curFormat = () => state().format ?? {};
  let composing = false, timer = 0, bad = "", fmtKey = null;

  const root = el("div", "ws-flyedit ws-tipedit");

  // --- toolbar ---------------------------------------------------------------------------------------------------------------
  const bar = el("div", "ws-tipedit__bar"); bar.setAttribute("role", "toolbar"); bar.setAttribute("aria-label", "Format the selected text");
  const select = (label, options, onChange) => {
    const s = el("select", "input ws-tipedit__sel"); s.setAttribute("aria-label", label);
    for (const [v, t] of options) s.append(new Option(t, v));
    s.addEventListener("change", () => onChange(s.value)); return s;
  };
  const toggle = (label, glyph, onClick) => {
    const b = el("button", "btn btn--ghost ws-tipedit__tog"); b.type = "button"; b.title = label; b.setAttribute("aria-label", label); b.setAttribute("aria-pressed", "false");
    if (typeof glyph === "string") b.textContent = glyph; else b.append(glyph);
    b.addEventListener("click", onClick); return b;
  };
  const font = select("Font", [["", "Default font"], ...TIP_FONTS], (v) => patch({ font: v || undefined }));
  const size = select("Font size", [["", "Auto"], ...TIP_SIZES.map((s) => [String(s), `${s}px`])], (v) => patch({ size: v ? Number(v) : undefined }));
  const flag = (key, label, glyph, cls) => { const b = toggle(label, glyph, () => toggleFlag(key)); b.classList.add(cls); return b; };
  const bold = flag("bold", "Bold", "B", "ws-tipedit__tog--b"), italic = flag("italic", "Italic", "I", "ws-tipedit__tog--i"), underline = flag("underline", "Underline", "U", "ws-tipedit__tog--u");
  font.classList.add("ws-tipedit__s6"); size.classList.add("ws-tipedit__s2"); // the toolbar is a grid of 11 square-button columns: each control spans whole columns (the rule is in dashboard.css)
  const styleGroup = el("div", "ws-tipedit__group"); styleGroup.setAttribute("role", "group"); styleGroup.setAttribute("aria-label", "Text style"); styleGroup.append(bold, italic, underline);
  // Colour: a square paint-bucket icon button, its icon underlined in the colour in use; it opens the palette: Auto, the eight palette colours, and a custom colour (the browser's picker or a #rrggbb field).
  const colourWrap = el("div", "ws-tipedit__colourwrap ws-tipedit__s1");
  const colour = el("button", "btn btn--ghost ws-tipedit__tog ws-tipedit__colourbtn"); colour.type = "button"; colour.setAttribute("aria-label", "Colour"); colour.setAttribute("aria-haspopup", "dialog"); colour.setAttribute("aria-expanded", "false");
  const colourDot = el("span", "ws-tipedit__dot");
  colourDot.setAttribute("aria-hidden", "true"); colour.append(icon("paint-bucket", { size: 16 }), colourDot);
  const palette = el("div", "menu__list menu__list--start ws-tipedit__palette"); palette.setAttribute("role", "dialog"); palette.setAttribute("aria-label", "Text colour"); palette.hidden = true;
  colourWrap.append(colour, palette);
  const paintDot = (node, c) => { node.style.backgroundColor = c && HEX_COLOUR.test(c) ? c : c ? `var(${TIP_COLOURS[c]})` : ""; }; // a palette key or a validated #rrggbb: nothing else is written
  const paintColour = (c) => { // the control shows the colour of the highlight (none = Auto colour; a mix shows Auto) as a bar under the bucket, and names it in its title: never colour alone
    colour.dataset.color = c ?? ""; paintDot(colourDot, c); colourDot.dataset.auto = String(!c);
    const name = !c ? "Auto colour" : TIP_COLOUR_LABELS[c] ?? c;
    colour.title = `Colour: ${name}`; // the name stays "Colour"; the colour in use is its title (the description a screen reader adds)
  };
  const aligns = ["left", "center", "right"].map((a) => { const b = toggle(`Align ${a}`, icon(`align-${a}`, { size: 16 }), () => patch({ align: a === "left" ? undefined : a })); b.dataset.align = a; return b; });
  const alignGroup = el("div", "ws-tipedit__group"); alignGroup.setAttribute("role", "group"); alignGroup.setAttribute("aria-label", "Alignment"); alignGroup.append(...aligns);
  // Insert ▾: the drawn chart's fields, read when the menu opens
  const insertWrap = el("div", "ws-tipedit__insert");
  const insertBtn = el("button", "btn ws-tipedit__insertbtn"); insertBtn.type = "button";
  insertBtn.append(el("span", null, "Insert"), icon("chevron", { size: 16 })); insertBtn.setAttribute("aria-haspopup", "menu"); insertBtn.setAttribute("aria-expanded", "false");
  const menu = el("div", "menu__list menu__list--start ws-tipedit__menu"); menu.setAttribute("role", "menu"); menu.setAttribute("aria-label", "Insert a field"); menu.hidden = true;
  insertWrap.append(insertBtn, menu);
  const clear = el("button", "btn btn--ghost ws-tipedit__tog"); clear.type = "button"; clear.title = "Clear formatting"; clear.setAttribute("aria-label", "Clear formatting of the selected text"); clear.append(icon("clear-format", { size: 16 }));
  clear.addEventListener("click", () => { current(); const keys = collapsed() ? STYLE_KEYS : STYLE_KEYS.filter((k) => k !== "align"); patch(Object.fromEntries(keys.map((k) => [k, undefined]))); }); // alignment belongs to the line, so a highlight leaves it
  styleGroup.classList.add("ws-tipedit__s3"); alignGroup.classList.add("ws-tipedit__s3"); insertWrap.classList.add("ws-tipedit__sfill");
  bar.append(font, size, styleGroup, colourWrap, alignGroup, insertWrap, clear);

  // --- the text editor -----------------------------------------------------------------------------------------------------------
  const doc = el("div", "ws-tipedit__doc");
  doc.contentEditable = "true"; doc.spellcheck = false;
  doc.setAttribute("role", "textbox"); doc.setAttribute("aria-multiline", "true"); doc.setAttribute("aria-label", "Tooltip text");
  doc.dataset.placeholder = "Text and <field> tokens — empty keeps the automatic tooltip";
  const count = el("span", "ws-tipedit__count");
  const err = el("div", "ws-tipedit__error"); err.setAttribute("role", "alert");

  // --- behaviour ---------------------------------------------------------------------------------------------------------------
  const behav = el("div", "ws-tipedit__behaviour");

  // --- more: field formats, tooltip-card fields, reset ------------------------------------------------------------------------
  const fmtBox = el("details", "ws-tipedit__more ws-tipedit__formats");
  const fmtSum = el("summary"); fmtSum.append(icon("chevron", { size: 14 }), el("span", null, "Field formats"));
  const fmtBody = el("div", "ws-tipedit__morebody"); fmtBody.setAttribute("role", "group"); fmtBody.setAttribute("aria-label", "Field formats");
  fmtBox.append(fmtSum, fmtBody);
  const cardBox = el("details", "ws-tipedit__more ws-tipedit__cardfields");
  const cardSum = el("summary"); cardSum.append(icon("chevron", { size: 14 }), el("span", null, "Fields on the Tooltip card"));
  const cardBody = el("div", "ws-tipedit__morebody");
  cardBox.append(cardSum, cardBody);
  const reset = el("button", "btn ws-tipedit__reset", "Reset"); reset.type = "button"; reset.title = "Back to the automatic tooltip and the default behaviour";

  const preview = el("div", "ws-tipedit__preview"); preview.setAttribute("aria-label", "Tooltip preview"); preview.setAttribute("role", "group");
  const behavSec = section("Behaviour", [behav]);
  root.append(section("Text", [bar, doc, count, err]), section("Preview", [preview], true), behavSec, section("More", [fmtBox, cardBox, reset]));

  // --- the model <-> the surface -------------------------------------------------------------------------------------------------------
  const known = () => new Map(fields().map((f) => [f.name, f]));
  const sample = () => sampleLookup(fields(), checkTooltipFormats(formats).value, curFormat());
  const totalLen = () => lines.map((l) => l.text).join("\n").length;
  const lineEls = () => [...doc.children];
  const lineEl = (l, i) => { // a block per line, drawn in its own format (whitelisted values only), its runs as spans; an empty one holds a <br> so it keeps its height
    const d = el("div"); d.dataset.line = String(i); d.style.cssText = lineStyleCss(l);
    if (!l.text) d.append(document.createElement("br"));
    else if (!l.runs?.length) d.textContent = l.text;
    else {
      let at = 0;
      const plain = (to) => { if (to > at) d.append(document.createTextNode(l.text.slice(at, to))); };
      for (const r of l.runs) { plain(r.from); const sp = el("span", null, l.text.slice(r.from, r.to)); sp.style.cssText = lineStyleCss(r); d.append(sp); at = r.to; }
      plain(l.text.length);
    }
    return d;
  };
  const render = () => { doc.replaceChildren(...lines.map(lineEl)); afterChange(); };
  const afterChange = () => { doc.toggleAttribute("data-empty", lines.length === 1 && !lines[0].text); syncBar(); refresh(); schedule(); };

  // positions: a DOM point -> { line, off }, and back
  const lineOf = (node) => { let x = node; while (x && x.parentNode !== doc) x = x.parentNode; return x ? lineEls().indexOf(x) : -1; };
  const posOf = (node, offset) => {
    if (node === doc) return offset >= lines.length ? { line: lines.length - 1, off: lines.at(-1).text.length } : { line: Math.max(0, offset), off: 0 };
    const line = lineOf(node);
    if (line < 0) return null;
    const r = document.createRange(); r.setStart(lineEls()[line], 0); r.setEnd(node, offset);
    return { line, off: Math.min(r.toString().length, lines[line].text.length) };
  };
  const readSel = () => {
    const s = window.getSelection();
    if (!s || !s.rangeCount || !doc.contains(s.anchorNode) || !doc.contains(s.focusNode)) return null;
    const a = posOf(s.anchorNode, s.anchorOffset), z = posOf(s.focusNode, s.focusOffset);
    return a && z ? (() => { const o = orderRange(a, z); return { start: o.a, end: o.z }; })() : null;
  };
  const domPoint = ({ line, off }) => { // the text node an offset falls in (a line with runs has several)
    const d = lineEls()[Math.min(line, lines.length - 1)];
    if (!d) return [doc, 0];
    const w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT);
    let left = off, last = null;
    for (let t = w.nextNode(); t; t = w.nextNode()) { last = t; if (left <= t.length) return [t, left]; left -= t.length; }
    return last ? [last, last.length] : [d, 0];
  };
  const setSel = (start, endPos = start, focus = true) => {
    sel = { start, end: endPos };
    if (!doc.isConnected) return;
    if (focus) doc.focus({ preventScroll: true });
    const [sn, so] = domPoint(start), [en, eo] = domPoint(endPos), r = document.createRange();
    r.setStart(sn, so); r.setEnd(en, eo);
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    syncBar();
  };

  // history: every change to the model is one undo step
  const push = () => { past.push({ lines, sel }); if (past.length > HISTORY) past.shift(); future.length = 0; };
  const restore = (from, to) => { if (!from.length) return; to.push({ lines, sel }); ({ lines, sel } = from.pop()); render(); setSel(sel.start, sel.end); };
  const edit = (a, z, text) => { push(); const r = replaceRange(lines, a, z, text); lines = r.lines; render(); setSel(r.caret); };
  const current = () => { const s = readSel(); if (s) sel = s; return sel; } // the selection as it is now: `selectionchange` is queued, so the saved one can trail a click or key that came just before
  const collapsed = () => sel.start.line === sel.end.line && sel.start.off === sel.end.off;
  const patch = (p) => { current(); push(); lines = patchRange(lines, sel.start, sel.end, p); render(); setSel(sel.start, sel.end); }; // the highlighted characters, or the whole line without a highlight
  const toggleFlag = (key) => { current(); patch({ [key]: selectionProps(lines, sel.start, sel.end)[key] ? undefined : true }); }; // on unless every highlighted character already has it

  const syncBar = () => {
    const pos = ({ line, off }) => { const i = Math.min(line, lines.length - 1); return { line: i, off: Math.min(off, lines[i].text.length) }; }; // the saved selection can trail an edit that shortened the text
    const l = lines[pos(sel.start).line], p = selectionProps(lines, pos(sel.start), pos(sel.end));
    font.value = p.font ?? ""; size.value = p.size ? String(p.size) : ""; paintColour(p.color);
    for (const [b, k] of [[bold, "bold"], [italic, "italic"], [underline, "underline"]]) b.setAttribute("aria-pressed", String(!!p[k]));
    for (const b of aligns) b.setAttribute("aria-pressed", String(b.dataset.align === (l.align ?? "left")));
    clear.disabled = !lines.slice(sel.start.line, sel.end.line + 1).some((x) => x.runs?.length || STYLE_KEYS.some((k) => x[k] != null));
  };
  const refresh = () => {
    const { text: t, style: st } = fromLines(lines);
    const look = sample();
    if (!t) preview.textContent = "Automatic tooltip";
    else preview.innerHTML = tooltipHtml(t, look, st); // escaped parts + whitelisted style only (tooltip-model.js)
    const used = t ? parseTooltip(t).fields : [];
    drawFormats(used);
    const unknown = used.filter((f) => look(f) === undefined);
    count.textContent = `${totalLen()}/${LIMITS.tooltipText}${unknown.length ? ` · not in this view: ${unknown.map((f) => `<${f}>`).join(" ")}` : ""}`;
    const fmtCheck = checkTooltipFormats(pruneFormats(formats, used));
    bad = !fmtCheck.ok ? fmtCheck.error : totalLen() > LIMITS.tooltipText ? `Tooltip text must be at most ${LIMITS.tooltipText} characters.`
      : lines.length > LIMITS.tooltipLines ? `A styled tooltip has at most ${LIMITS.tooltipLines} lines — remove ${lines.length - LIMITS.tooltipLines} to apply.` : "";
    err.textContent = bad;
  };

  // --- committing: the text group (text, styles, field formats) --------------------------------------------------------------------------
  const textGroup = () => {
    const r = fromLines(lines);
    return { text: r.text, style: r.style, formats: r.text ? checkTooltipFormats(pruneFormats(formats, parseTooltip(r.text).fields)).value : null };
  };
  let committedKey = JSON.stringify(textGroup());           // what the sheet holds now: an unchanged draft commits nothing, so a re-render or a blur never loops back into a commit
  const schedule = () => { clearTimeout(timer); timer = setTimeout(() => flush(), COMMIT_DELAY); };
  /** Commit the text group now (a pending edit, or on leaving). Never while composing (unless `final`: the flyout is closing), never an invalid draft. */
  function flush({ final = false } = {}) {
    clearTimeout(timer); timer = 0;
    const g = textGroup(), key = JSON.stringify(g);
    if (key === committedKey) return;
    if (composing && !final) { schedule(); return; }
    if (bad) return;
    committedKey = key;
    commit(g);
  }
  /** Why the draft would be lost if the editor were dropped now: "" unless it is invalid and differs from what the sheet holds (the owner says so before it destroys the editor). */
  const unsaved = () => (bad && JSON.stringify(textGroup()) !== committedKey ? bad : "");

  // The browser's own edits are cancelled and done on the model. Input methods (composition) are the one exception: the browser edits the line, `input` reads it back.
  const readDom = () => {
    const divs = lineEls();
    lines = divs.length === lines.length
      ? lines.map((l, i) => retext(l, divs[i].textContent))
      : divs.map((d, i) => retext(lines[Math.min(i, lines.length - 1)], d.textContent)); // a structure the browser changed: its blocks are the lines, the styles follow by index
    if (!lines.length) lines = [{ text: "" }];
    const s = readSel(); if (s) sel = s;
    afterChange();
  };
  doc.addEventListener("beforeinput", (e) => {
    const t = e.inputType;
    if (e.isComposing || /Composition/.test(t)) return;
    e.preventDefault();
    current();
    let a = sel.start, z = sel.end, text = "";
    const collapsed = a.line === z.line && a.off === z.off;
    const dir = /Backward$/.test(t) ? -1 : /Forward$/.test(t) ? 1 : 0;
    if (t === "historyUndo") return restore(past, future);
    if (t === "historyRedo") return restore(future, past);
    if (t === "formatBold") return toggleFlag("bold");
    if (t === "formatItalic") return toggleFlag("italic");
    if (t === "formatUnderline") return toggleFlag("underline");
    if (t === "insertText" || t === "insertReplacementText") text = e.data ?? e.dataTransfer?.getData("text/plain") ?? "";
    else if (t === "insertFromPaste" || t === "insertFromDrop" || t === "insertFromYank") text = e.dataTransfer?.getData("text/plain") ?? e.data ?? "";
    else if (t === "insertParagraph" || t === "insertLineBreak") text = "\n";
    else if (t.startsWith("delete")) {
      if (collapsed && dir) { // one character, a word, or to the end of the line; at a line's edge, the line break
        const { line, off } = a, txt = lines[line].text, word = /Word/.test(t), whole = /Line/.test(t);
        if (dir < 0) {
          if (off > 0) a = { line, off: whole ? 0 : word ? wordStart(txt, off) : off - 1 };
          else if (line > 0) a = { line: line - 1, off: lines[line - 1].text.length };
          else return;
        } else if (off < txt.length) z = { line, off: whole ? txt.length : word ? wordEnd(txt, off) : off + 1 };
        else if (line < lines.length - 1) z = { line: line + 1, off: 0 };
        else return;
      } else if (collapsed) return;
    } else return;
    edit(a, z, text);
  });
  doc.addEventListener("input", readDom); // only reached for what beforeinput let through (composition)
  doc.addEventListener("compositionstart", () => { composing = true; });
  doc.addEventListener("compositionend", () => { composing = false; readDom(); });
  doc.addEventListener("keydown", (e) => {
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (mod && k === "z") { e.preventDefault(); restore(e.shiftKey ? future : past, e.shiftKey ? past : future); }
    else if (mod && k === "y") { e.preventDefault(); restore(future, past); }
    else if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { // keyboard reorder of the caret's line (its style travels with it)
      e.preventDefault();
      const i = current().start.line, d = e.key === "ArrowUp" ? -1 : 1, next = moveLine(lines, i, d);
      if (next === lines) return;
      push(); lines = next; render();
      const c = { line: i + d, off: Math.min(sel.start.off, lines[i + d].text.length) };
      setSel(c);
    }
  });
  const onSel = () => { const s = readSel(); if (s) { sel = s; syncBar(); } }; // the toolbar and Insert keep the last selection made in the editor
  document.addEventListener("selectionchange", onSel);
  root.addEventListener("focusout", (e) => { if (!root.contains(e.relatedTarget)) flush(); }); // leaving the editor (the chart, another tile, the window) commits a pending edit

  // --- Insert menu --------------------------------------------------------------------------------------------------------------
  const closeMenu = () => { menu.hidden = true; insertBtn.setAttribute("aria-expanded", "false"); };
  const openMenu = () => {
    menu.replaceChildren();
    const list = fields();
    for (const f of list) {
      const b = el("button", "menu__item ws-tipedit__item"); b.type = "button"; b.setAttribute("role", "menuitem"); b.title = `Insert <${f.name}>`; b.append(el("span", "menu__label", f.name));
      b.addEventListener("click", () => { closeMenu(); current(); edit(sel.start, sel.end, `<${f.name}>`); }); // over the selection, or at the caret
      menu.append(b);
    }
    if (!list.length) menu.append(el("span", "ws-tipedit__note", "Add fields to the view to insert them."));
    menu.hidden = false; insertBtn.setAttribute("aria-expanded", "true");
    const wrap = insertWrap.getBoundingClientRect(), room = bar.getBoundingClientRect(); // starts under the button, shifted left only as far as keeps the list within the toolbar's width (the toolbar wraps, so the button can be anywhere in a row)
    menu.style.left = `${Math.max(room.left, Math.min(wrap.left, room.right - menu.offsetWidth)) - wrap.left}px`;
    menu.querySelector("button")?.focus();
  };
  insertBtn.addEventListener("click", () => { if (menu.hidden) openMenu(); else closeMenu(); });
  menu.addEventListener("keydown", (e) => {
    const items = [...menu.querySelectorAll("button")], at = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown") { e.preventDefault(); items[(at + 1) % items.length]?.focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); items[(at - 1 + items.length) % items.length]?.focus(); }
  });
  root.addEventListener("keydown", (e) => { // Esc closes the open Insert list first; the flyout's own Esc (close, which commits) takes the next one
    if (e.key === "Escape" && !menu.hidden) { e.preventDefault(); e.stopPropagation(); closeMenu(); insertBtn.focus(); }
    else if (e.key === "Escape" && !palette.hidden) { e.preventDefault(); e.stopPropagation(); closePalette(); colour.focus(); }
  });
  const onPointer = (e) => { if (!menu.hidden && !insertWrap.contains(e.target)) closeMenu(); };
  document.addEventListener("pointerdown", onPointer);

  // --- Colour palette ------------------------------------------------------------------------------------------------------------
  // Auto, the eight palette colours (each a token), and a custom colour: the browser's picker and a #rrggbb field. A pick colours the highlighted text (the whole line with a caret), like the other
  // toolbar controls; the picker only previews while it is open and applies when it closes. A custom colour is stored as a strict lowercase #rrggbb.
  const tick = () => { const t = el("span", "ws-tipedit__tick"); t.setAttribute("aria-hidden", "true"); t.append(icon("check", { size: 16 })); return t; };
  const closePalette = () => { palette.hidden = true; colour.setAttribute("aria-expanded", "false"); };
  const applyColour = (c) => { closePalette(); current(); patch({ color: c || undefined }); };
  let inkCtx = null;
  const rgbOf = (css) => { // any CSS colour as drawn (rgb(), color(srgb …), oklch …) -> [r, g, b] 0..255, via a 1px canvas, or null where there is none
    try { inkCtx ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true }); if (!inkCtx) return null; inkCtx.clearRect(0, 0, 1, 1); inkCtx.fillStyle = css; inkCtx.fillRect(0, 0, 1, 1); return [...inkCtx.getImageData(0, 0, 1, 1).data.slice(0, 3)]; } catch { return null; }
  };
  const inkOn = (node) => { // the tick on a swatch: dark ink on a colour lighter than the mid point of black and white (luminance 0.179, where both give the same contrast), else light ink; from the colour as drawn
    const c = rgbOf(getComputedStyle(node).backgroundColor);
    if (c) node.classList.toggle("is-light", luminance(`#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`) > 0.179);
  };
  const openPalette = () => {
    palette.replaceChildren();
    const now = selectionProps(lines, sel.start, sel.end).color; // undefined: none, or a mix of colours
    const auto = el("button", "btn ws-tipedit__auto"); auto.type = "button"; auto.append(el("span", null, "Auto colour"), tick()); auto.setAttribute("aria-pressed", String(!now)); auto.title = "Automatic colour";
    auto.addEventListener("click", () => applyColour(undefined));
    palette.append(auto);
    for (const k of Object.keys(TIP_COLOURS)) {
      const b = el("button", "ws-tipedit__swatch"); b.type = "button"; b.title = TIP_COLOUR_LABELS[k]; b.setAttribute("aria-label", TIP_COLOUR_LABELS[k]); b.setAttribute("aria-pressed", String(now === k));
      b.style.backgroundColor = `var(${TIP_COLOURS[k]})`; b.append(tick());
      b.addEventListener("click", () => applyColour(k));
      palette.append(b);
    }
    const custom = el("label", "ws-tipedit__swatch ws-tipedit__customswatch"); custom.title = "Custom colour";
    const picker = el("input", "ws-tipedit__picker"); picker.type = "color"; picker.setAttribute("aria-label", "Pick a custom colour");
    const own = typeof now === "string" && HEX_COLOUR.test(now) ? now : null; // the highlight already wears a custom colour
    if (own) { picker.value = own; custom.style.backgroundColor = own; } // (an unset colour input opens on the browser's own default)
    custom.dataset.custom = String(!!own);
    const plus = el("span", "ws-tipedit__plus"); plus.setAttribute("aria-hidden", "true"); plus.append(icon("plus", { size: 16 }));
    custom.append(tick(), plus, picker);
    const hex = el("input", "input ws-tipedit__hex"); hex.type = "text"; hex.placeholder = "#rrggbb"; hex.maxLength = 7; hex.spellcheck = false; hex.autocomplete = "off"; hex.value = own ?? ""; hex.setAttribute("aria-label", "Custom colour as #rrggbb");
    const note = el("span", "ws-tipedit__error"); note.setAttribute("role", "alert"); note.hidden = true;
    const preview = (c) => { custom.style.backgroundColor = c; custom.dataset.custom = "true"; inkOn(custom); hex.value = c; note.hidden = true; hex.removeAttribute("aria-invalid"); };
    picker.addEventListener("input", () => preview(picker.value));        // while the picker is open: show it, change nothing
    picker.addEventListener("change", () => applyColour(picker.value.toLowerCase())); // closing it applies
    hex.addEventListener("change", () => {
      const v = hex.value.trim(); if (!v) return;
      if (!isHex6(v)) { note.textContent = "Enter a colour as #rrggbb."; note.hidden = false; hex.setAttribute("aria-invalid", "true"); return; }
      applyColour(normHex(v));
    });
    hex.addEventListener("input", () => { note.hidden = true; hex.removeAttribute("aria-invalid"); if (isHex6(hex.value) && hex.value.trim().length >= 6) { const c = normHex(hex.value); custom.style.backgroundColor = c; custom.dataset.custom = "true"; inkOn(custom); } });
    palette.append(custom, hex, note);
    palette.hidden = false; colour.setAttribute("aria-expanded", "true");
    for (const b of palette.querySelectorAll(".ws-tipedit__swatch")) if (b.style.backgroundColor) inkOn(b);
    if (own) inkOn(custom);
    const wrap = colourWrap.getBoundingClientRect(), room = bar.getBoundingClientRect(); // starts under the button, within the toolbar's width
    palette.style.left = `${Math.max(room.left, Math.min(wrap.left, room.right - palette.offsetWidth)) - wrap.left}px`;
    (palette.querySelector('[aria-pressed="true"]') ?? auto).focus();
  };
  colour.addEventListener("click", () => { if (palette.hidden) { current(); openPalette(); } else closePalette(); });
  const onPalettePointer = (e) => { if (!palette.hidden && !colourWrap.contains(e.target)) closePalette(); };
  document.addEventListener("pointerdown", onPalettePointer);

  // --- behaviour (Show tooltips + mode, command buttons): the Format panel's rules (tooltip-behaviour-model.js), committed as they change ---------------------------
  let behavKey = null, cardKey = null; // what is drawn: a render that changes neither leaves the controls alone (an open select would close)
  const drawBehaviour = () => {
    const b = state().behaviour, format = curFormat();
    const specs = b ? tooltipControlSpecs({ type: b.type, format, gate: b.gate ?? null, note: b.note ?? null }) : [];
    const key = JSON.stringify(specs);
    if (key === behavKey) return;
    behavKey = key;
    const had = behav.contains(document.activeElement) ? document.activeElement.dataset.key : null; // a rebuild keeps the focused control focused
    behav.replaceChildren();
    behavSec.hidden = !specs.length;
    const set = (key, v) => { commit({ format: withTooltipSetting(curFormat(), key, v) }); drawBehaviour(); };
    const note = (c, ...nodes) => { const why = c.disabled ?? c.note; if (why) for (const x of nodes) { x.title = why; x.setAttribute("aria-description", why); } };
    const check = (c) => {
      const lab = el("label", "ws-tipedit__check"), box = el("input"); box.type = "checkbox"; box.checked = !!c.value; box.disabled = !!c.disabled; box.dataset.key = c.key;
      box.addEventListener("change", () => set(c.key, box.checked));
      lab.append(box, el("span", null, SHOWN_LABEL[c.key] ?? c.label)); note(c, box, lab);
      return lab;
    };
    for (const c of specs) {
      if (c.kind === "check") {
        const row = el("div", "ws-tipedit__brow"); row.append(check(c));
        if (c.key === "showTooltips") { // the mode sits beside Show tooltips, as in Tableau's dialog
          const m = specs.find((x) => x.key === "tooltipMode");
          if (m) { const s = select(m.label, m.choices, (v) => set("tooltipMode", v)); s.value = m.value; s.disabled = !!m.disabled; s.dataset.key = "tooltipMode"; s.classList.add("ws-tipedit__mode"); note(m, s); row.append(s); }
        }
        behav.append(row);
      }
    }
    if (had) behav.querySelector(`[data-key="${had}"]`)?.focus({ preventScroll: true });
  };

  // --- field formats ---------------------------------------------------------------------------------------------------------------
  const fmtSelect = (label, options, value, onChange) => {
    const s = el("select", "input ws-tipedit__fsel"); s.setAttribute("aria-label", label);
    for (const [v, t] of options) s.append(new Option(t, v));
    s.value = value; s.addEventListener("change", () => onChange(s.value)); return s;
  };
  const setFmt = (name, p) => {
    const next = { ...(formats[name] ?? {}), ...p };
    for (const k of Object.keys(next)) if (next[k] === "" || next[k] == null) delete next[k];
    if (Object.keys(next).length) formats = { ...formats, [name]: next }; else { formats = { ...formats }; delete formats[name]; }
    refresh(); flush(); // a format is a choice from a list: committed at once
  };
  const drawFormats = (used) => {
    const byName = known();
    const rows = [...new Set(used)].filter((nm) => { const f = byName.get(nm); return f && (f.kind === "measure" || looksDate(f.sample)); });
    const key = rows.join("\u0000");
    if (key === fmtKey) return; // only rebuilt when the set of formattable fields changes (keeps focus in the controls)
    fmtKey = key;
    fmtBody.replaceChildren();
    fmtBox.hidden = !rows.length;
    for (const nm of rows) {
      const f = byName.get(nm), cur = formats[nm] ?? {};
      const row = el("div", "ws-tipedit__fmt"); row.append(el("span", "ws-tipedit__fname", `<${nm}>`));
      if (f.kind === "measure") {
        row.append(
          fmtSelect(`Number format for ${nm}`, [["", "View format"], ...TIP_NUMBER_FORMATS.map((v) => [v, v[0].toUpperCase() + v.slice(1)])], cur.number ?? "", (v) => setFmt(nm, { number: v || null })),
          fmtSelect(`Decimals for ${nm}`, [["", "Decimals: auto"], ...Array.from({ length: MAX_DECIMALS + 1 }, (_, d) => [String(d), `Decimals: ${d}`])], cur.decimals == null ? "" : String(cur.decimals), (v) => setFmt(nm, { decimals: v === "" ? null : Number(v) })));
      } else {
        const labels = { date: "Date", datetime: "Date and time", month: "Month", year: "Year" };
        row.append(fmtSelect(`Date format for ${nm}`, [["", "View format"], ...TIP_DATE_FORMATS.map((v) => [v, labels[v]])], cur.date ?? "", (v) => setFmt(nm, { date: v || null })));
      }
      fmtBody.append(row);
    }
  };

  // --- the fields held on the Tooltip card: each can be removed at once (the card's drop target no longer lists them) -----------------------------------
  const drawCard = () => {
    const names = state().markFields ?? [];
    const key = JSON.stringify(names);
    if (key === cardKey) return;
    cardKey = key;
    cardBody.replaceChildren();
    cardBox.hidden = !names.length;
    names.forEach((name, i) => {
      const row = el("div", "ws-tipedit__cardrow"); row.append(el("span", "ws-tipedit__fname", name));
      const rm = el("button", "btn btn--ghost ws-tipedit__mv"); rm.type = "button"; rm.title = `Remove ${name}`; rm.setAttribute("aria-label", `Remove ${name} from the Tooltip card`); rm.append(icon("close", { size: 14 }));
      rm.addEventListener("click", () => { commit({ dropMarkFields: [i] }); drawCard(); cardBox.querySelector("button")?.focus(); });
      row.append(rm); cardBody.append(row);
    });
  };

  reset.addEventListener("click", async () => {
    if (!(await confirmDestructive("Reset the tooltip text, its formats and its behaviour to the automatic tooltip?", { confirmText: "Reset" }))) { doc.focus({ preventScroll: true }); return; }
    clearTimeout(timer);
    push(); lines = [{ text: "" }]; formats = {}; fmtKey = null; render(); setSel({ line: 0, off: 0 });
    let format = curFormat();
    for (const [k, v] of [["showTooltips", true], ["tooltipButtons", false], ["tooltipMode", "responsive"]]) format = withTooltipSetting(format, k, v);
    committedKey = JSON.stringify(textGroup());
    commit({ text: "", style: null, formats: null });
    commit({ format });
    drawBehaviour();
  });

  /** Re-read what the sheet owns (a commit, a drop on the tile, the Format panel, the chart finishing a draw) without touching the editor's text, caret or history. */
  function sync() { fmtKey = null; drawBehaviour(); drawCard(); refresh(); }
  function focus() { setSel(sel.start, sel.end); }
  function destroy() { clearTimeout(timer); document.removeEventListener("selectionchange", onSel); document.removeEventListener("pointerdown", onPointer); document.removeEventListener("pointerdown", onPalettePointer); }

  render(); drawBehaviour(); drawCard();
  return { root, sync, focus, flush, unsaved, destroy };
}
