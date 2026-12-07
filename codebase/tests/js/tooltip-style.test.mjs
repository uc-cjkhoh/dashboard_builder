import { test } from "node:test";
import assert from "node:assert/strict";
import { tooltipHtml, lookupFrom } from "../../src/DashboardBuilder/Features/Dashboard/tooltip-model.js";
import { TIP_SIZES, TIP_COLOURS, TIP_FONTS, TIP_ALIGNS, lineStyleCss, lineIsBlock, checkTooltipStyle, toLines, fromLines, moveLine, styleAfterTextEdit, replaceRange, patchLines, orderRange, wordStart, wordEnd, addLine, removeLine, insertField }
  from "../../src/DashboardBuilder/Features/Dashboard/tooltip-style.js";
import { LIMITS } from "../../src/DashboardBuilder/Features/Core/validate.js";
import { sanitizeSheet } from "../../src/DashboardBuilder/Features/Workbook/workbook-model.js";

test("sizes are the type scale; colours are token keys", () => {
  assert.deepEqual(TIP_SIZES, [14, 16, 24]);
  for (const k of Object.keys(TIP_COLOURS)) assert.match(TIP_COLOURS[k], /^--[a-z0-9-]+$/);
});
test("checkTooltipStyle: null/empty -> null; trims defaults and trailing blanks", () => {
  assert.deepEqual(checkTooltipStyle(null), { ok: true, value: null });
  assert.deepEqual(checkTooltipStyle([{}, {}]), { ok: true, value: null });
  assert.deepEqual(checkTooltipStyle([{ bold: true }, {}, null]), { ok: true, value: [{ bold: true }] });
  assert.deepEqual(checkTooltipStyle([{ size: 24, italic: true, color: "accent", junk: 1 }]).value, [{ size: 24, italic: true, color: "accent" }]);
});
test("checkTooltipStyle rejects bad shapes, sizes, colours, too many lines", () => {
  assert.equal(checkTooltipStyle("x").ok, false);
  assert.equal(checkTooltipStyle([{ size: 13 }]).ok, false);
  for (const bad of ["#fff", "red", "#12345g", "#123456;x", "ff0000", " #ff0000", "#ff00000", "var(--ink)", "#ff0000;background:url(x)"]) assert.equal(checkTooltipStyle([{ color: bad }]).ok, false, bad);
  assert.equal(checkTooltipStyle([{ color: "__proto__" }]).ok, false);
  assert.equal(checkTooltipStyle([{ bold: "yes" }]).ok, false);
  assert.equal(checkTooltipStyle(Array.from({ length: LIMITS.tooltipLines + 1 }, () => ({ bold: true }))).ok, false);
  assert.equal(checkTooltipStyle(Array.from({ length: LIMITS.tooltipLines }, () => ({ bold: true }))).ok, true);
});
test("tooltipHtml without a style is unchanged; with a style wraps each line", () => {
  const look = lookupFrom({ a: "1" });
  assert.equal(tooltipHtml("x\n<a>", look), "x<br><b>1</b>");
  assert.equal(tooltipHtml("x\n<a>", look, null), "x<br><b>1</b>");
  const h = tooltipHtml("x\n<a>", look, [{ size: 24, bold: true, color: "accent" }, { italic: true }]);
  assert.equal(h, `<span style="font-size:24px;font-weight:700;color:var(--accent-ink)">x</span><br><span style="font-style:italic"><b>1</b></span>`);
});
test("a style never lets user text into the style attribute", () => {
  const h = tooltipHtml("x", lookupFrom({}), [{ size: "24;x:y", color: "red;background:url(x)" }]);
  assert.ok(!h.includes("url") && !h.includes("x:y"));
});
test("a custom colour is a strict #rrggbb: stored lowercase, written into CSS only after it is tested again", () => {
  assert.deepEqual(checkTooltipStyle([{ color: "#A1B2C3" }]).value, [{ color: "#a1b2c3" }]);
  assert.deepEqual(checkTooltipStyle([{ color: "ink", runs: [{ from: 0, to: 1, color: "#00FF7F" }] }], "ab").value, [{ color: "ink", runs: [{ from: 0, to: 1, color: "#00ff7f" }] }]);
  assert.equal(lineStyleCss({ color: "#a1b2c3" }), "color:#a1b2c3");
  assert.equal(lineStyleCss({ color: "accent" }), "color:var(--accent-ink)");
  for (const bad of ["#fff", "red", "#a1b2c3;x:y", "#a1b2c", "#A1B2C3", "url(x)"]) assert.equal(lineStyleCss({ color: bad }), "", bad); // lineStyleCss does not trust its caller: an upper-case or longer value is not written
  assert.equal(tooltipHtml("x", lookupFrom({}), [{ color: "#a1b2c3" }]), `<span style="color:#a1b2c3">x</span>`);
});
test("toLines / fromLines round-trip text and style", () => {
  const lines = toLines("A\n<f>", [{ bold: true }]);
  assert.deepEqual(lines, [{ text: "A", bold: true }, { text: "<f>" }]);
  assert.deepEqual(fromLines(lines), { text: "A\n<f>", style: [{ bold: true }] });
  assert.deepEqual(fromLines([{ text: "" }]), { text: "", style: null });
  assert.deepEqual(toLines("", null), [{ text: "" }]);
});
test("moveLine keeps each line's style with it; bounds are no-ops", () => {
  const l = [{ text: "a", bold: true }, { text: "b" }, { text: "c" }];
  assert.deepEqual(moveLine(l, 0, 1).map((x) => x.text), ["b", "a", "c"]);
  assert.equal(moveLine(l, 0, 1)[1].bold, true);
  assert.equal(moveLine(l, 0, -1), l);
  assert.equal(moveLine(l, 2, 1), l);
});
test("addLine / removeLine respect LIMITS.tooltipLines and keep one line", () => {
  let l = [{ text: "a" }];
  assert.equal(removeLine(l, 0).length, 1);
  for (let i = 0; i < LIMITS.tooltipLines + 3; i++) l = addLine(l);
  assert.equal(l.length, LIMITS.tooltipLines);
  assert.equal(removeLine(l, 0).length, LIMITS.tooltipLines - 1);
});
test("insertField drops <name> at the caret within the 300-character total", () => {
  const l = [{ text: "ab" }, { text: "cd" }];
  assert.equal(insertField(l, 1, "f", 1, 1)[1].text, "c<f>d");
  const full = [{ text: "x".repeat(LIMITS.tooltipText) }];
  assert.equal(insertField(full, 0, "f", 0, 0), full);
});
test("workbook round-trips tooltipStyle; bad style is dropped with an issue; old files lack it", () => {
  const issues = [];
  assert.deepEqual(sanitizeSheet({ tooltipText: "a\nb", tooltipStyle: [{ bold: true }] }, "S", issues).tooltipStyle, [{ bold: true }]);
  assert.deepEqual(sanitizeSheet({ tooltipText: "a", tooltipStyle: [{ color: "#A1B2C3" }] }, "S", issues).tooltipStyle, [{ color: "#a1b2c3" }]); // a custom colour survives an import, lowercased
  assert.deepEqual(issues, []);
  assert.equal(sanitizeSheet({ tooltipText: "a" }, "S", issues).tooltipStyle, undefined);
  assert.deepEqual(issues, []);
  const bad = [];
  assert.equal(sanitizeSheet({ tooltipStyle: [{ color: "#fff" }] }, "S", bad).tooltipStyle, undefined);
  assert.equal(bad.length, 1);
});
test("fromLines drops leading / trailing blank lines with their styles so style stays aligned", () => {
  assert.deepEqual(fromLines([{ text: "" }, { text: "A", bold: true }]), { text: "A", style: [{ bold: true }] });
  assert.deepEqual(fromLines([{ text: "  ", size: 24 }, { text: "A" }, { text: "B", italic: true }, { text: "", bold: true }]),
    { text: "A\nB", style: [{}, { italic: true }] });
  assert.deepEqual(fromLines([{ text: "", bold: true }]), { text: "", style: null });
});
test("styleAfterTextEdit keeps the style by index only when the line count is unchanged", () => {
  const st = [{ bold: true }];
  assert.equal(styleAfterTextEdit("a\nb", "c\nd", st), st);
  assert.equal(styleAfterTextEdit("a\nb", "c", st), null);
  assert.equal(styleAfterTextEdit("a", "a\nb", st), null);
  assert.equal(styleAfterTextEdit("a", "b", null), null);
});

test("font, underline and alignment: validated, left alignment is the default and never stored", () => {
  assert.deepEqual(checkTooltipStyle([{ font: "ms-arial", underline: true, align: "center" }]), { ok: true, value: [{ font: "ms-arial", underline: true, align: "center" }] });
  assert.deepEqual(checkTooltipStyle([{ align: "left" }]), { ok: true, value: null });
  assert.deepEqual(checkTooltipStyle([{ underline: false }]), { ok: true, value: null });
  for (const bad of [{ font: "comic" }, { font: "default" }, { font: 3 }, { align: "justify" }, { underline: "yes" }]) assert.equal(checkTooltipStyle([bad]).ok, false, JSON.stringify(bad));
  assert.ok(TIP_FONTS.length >= 16 && TIP_FONTS.every(([k]) => k !== "default"));
  assert.deepEqual(TIP_ALIGNS, ["left", "center", "right"]);
});
test("lineStyleCss: font, underline and alignment come only from the whitelists", () => {
  assert.equal(lineStyleCss({ font: "serif", underline: true, align: "right" }), "font-family:var(--font-serif);text-align:right;text-decoration:underline");
  assert.equal(lineStyleCss({ font: "evil;color:red" }), "");
  assert.equal(lineStyleCss({ align: "left" }), "");
  assert.equal(lineIsBlock({ align: "center" }), true);
  assert.equal(lineIsBlock({ bold: true }), false);
});
test("tooltipHtml: an aligned line is a block, and a <br> goes only between two inline lines", () => {
  const look = lookupFrom({ a: "1" });
  assert.equal(tooltipHtml("x\ny", look), "x<br>y"); // unchanged without alignment
  assert.equal(tooltipHtml("x\n<a>\nz", look, [null, { align: "center" }]), 'x<div style="text-align:center"><b>1</b></div>z');
  assert.equal(tooltipHtml("x\n\nz", look, [null, { align: "right" }]), 'x<div style="text-align:right">&#8203;</div>z');
  assert.equal(tooltipHtml("p\nq\nr", look, [{ align: "right" }, null, null]), '<div style="text-align:right">p</div>q<br>r');
});
test("a saved tooltip with the new line-style keys survives import", () => {
  const sheet = sanitizeSheet({ tooltipText: "a\nb", tooltipStyle: [{ align: "center", underline: true }, { font: "ms-calibri" }] }, "S", []);
  assert.deepEqual(sheet.tooltipStyle, [{ underline: true, align: "center" }, { font: "ms-calibri" }]);
});
test("every tooltip font has its token in core.css (the style is a var(--font-<key>) reference)", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(new URL("../../src/DashboardBuilder/Features/Core/core.css", import.meta.url), "utf8");
  for (const [k] of TIP_FONTS) assert.match(css, new RegExp(`--font-${k}:\\s*[^;]+;`), k);
});

test("replaceRange: typing inside a line, Enter in the middle, joining two lines, deleting across lines", () => {
  const L = [{ text: "abcd", bold: true }, { text: "efgh", align: "center" }, { text: "ij" }];
  let r = replaceRange(L, { line: 0, off: 2 }, { line: 0, off: 2 }, "X");
  assert.deepEqual(r.lines[0], { bold: true, text: "abXcd" }); assert.deepEqual(r.caret, { line: 0, off: 3 });
  r = replaceRange(L, { line: 0, off: 2 }, { line: 0, off: 2 }, "\n"); // Enter: the new line continues the format
  assert.deepEqual(r.lines.slice(0, 2), [{ bold: true, text: "ab" }, { bold: true, text: "cd" }]); assert.deepEqual(r.caret, { line: 1, off: 0 });
  assert.equal(r.lines.length, 4);
  r = replaceRange(L, { line: 0, off: 4 }, { line: 1, off: 0 }, ""); // Backspace at the start of line 1: it joins line 0, which keeps its style
  assert.deepEqual(r.lines, [{ bold: true, text: "abcdefgh" }, { text: "ij" }]); assert.deepEqual(r.caret, { line: 0, off: 4 });
  r = replaceRange(L, { line: 1, off: 2 }, { line: 0, off: 1 }, "Z"); // the range may run backwards
  assert.deepEqual(r.lines, [{ bold: true, text: "aZgh" }, { text: "ij" }]);
  r = replaceRange(L, { line: 2, off: 1 }, { line: 2, off: 1 }, "p\nq\r\nr"); // a paste of three lines
  assert.deepEqual(r.lines.slice(2).map((l) => l.text), ["ip", "q", "rj"]); assert.deepEqual(r.caret, { line: 4, off: 1 });
  assert.equal(L[0].text, "abcd"); assert.equal(L.length, 3); // the input is untouched
});
test("patchLines styles the lines of a selection and removes a key set to undefined", () => {
  const L = [{ text: "a", bold: true }, { text: "b" }, { text: "c" }];
  const r = patchLines(L, 2, 1, { align: "right", bold: undefined });
  assert.deepEqual(r, [{ text: "a", bold: true }, { text: "b", align: "right" }, { text: "c", align: "right" }]);
  assert.deepEqual(patchLines(L, 0, 0, { bold: undefined })[0], { text: "a" });
  assert.deepEqual(orderRange({ line: 2, off: 0 }, { line: 1, off: 5 }), { a: { line: 1, off: 5 }, z: { line: 2, off: 0 } });
});
test("wordStart / wordEnd: Ctrl+Backspace and Ctrl+Delete", () => {
  assert.equal(wordStart("one two  three", 14), 9); assert.equal(wordStart("one two  three", 9), 4); assert.equal(wordStart("one", 0), 0);
  assert.equal(wordEnd("one two  three", 0), 4); assert.equal(wordEnd("one two  three", 4), 9); assert.equal(wordEnd("one", 3), 3);
});
