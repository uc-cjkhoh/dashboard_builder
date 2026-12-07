// Highlight-only formatting in the Tooltip flyout: style runs inside a line (tooltip-style.js) and how they render (tooltip-model.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { tooltipHtml, lookupFrom } from "../../src/DashboardBuilder/Features/Dashboard/tooltip-model.js";
import { checkTooltipStyle, toLines, fromLines, patchRange, selectionProps, replaceRange, retext, snapRange, insertField, styleAfterTextEdit }
  from "../../src/DashboardBuilder/Features/Dashboard/tooltip-style.js";
import { LIMITS } from "../../src/DashboardBuilder/Features/Core/validate.js";
import { sanitizeSheet } from "../../src/DashboardBuilder/Features/Workbook/workbook-model.js";

const P = (line, off) => ({ line, off });
const L = (...ts) => ts.map((text) => ({ text }));

test("a highlight styles only its characters; a caret styles the whole line", () => {
  const hi = patchRange(L("hello world"), P(0, 0), P(0, 5), { bold: true });
  assert.deepEqual(hi, [{ text: "hello world", runs: [{ from: 0, to: 5, bold: true }] }]);
  const caret = patchRange(L("hello world"), P(0, 3), P(0, 3), { bold: true });
  assert.deepEqual(caret, [{ text: "hello world", bold: true }]);
});

test("a highlight over the whole line is the line's own style; alignment is always the whole line", () => {
  assert.deepEqual(patchRange(L("abc"), P(0, 0), P(0, 3), { color: "accent" }), [{ text: "abc", color: "accent" }]);
  assert.deepEqual(patchRange(L("hello world"), P(0, 6), P(0, 11), { align: "center" }), [{ text: "hello world", align: "center" }]);
});

test("a highlight can turn a style off inside a styled line, and neighbouring runs merge back", () => {
  const bold = [{ text: "hello world", bold: true }];
  const off = patchRange(bold, P(0, 0), P(0, 5), { bold: undefined });
  assert.deepEqual(off, [{ text: "hello world", runs: [{ from: 5, to: 11, bold: true }] }]);
  assert.deepEqual(patchRange(off, P(0, 0), P(0, 5), { bold: true }), [{ text: "hello world", bold: true }]);
});

test("a caret setting after highlights applies to the whole line, runs included", () => {
  const mixed = patchRange(L("hello world"), P(0, 0), P(0, 5), { size: 24 });
  assert.deepEqual(patchRange(mixed, P(0, 8), P(0, 8), { size: 16 }), [{ text: "hello world", size: 16 }]);
  assert.deepEqual(patchRange(mixed, P(0, 8), P(0, 8), { size: undefined }), [{ text: "hello world" }]);
});

test("a highlight across lines styles the partial first and last lines and the middle ones whole", () => {
  const out = patchRange(L("abcd", "efgh", "ijkl"), P(0, 2), P(2, 2), { italic: true });
  assert.deepEqual(out, [{ text: "abcd", runs: [{ from: 2, to: 4, italic: true }] }, { text: "efgh", italic: true }, { text: "ijkl", runs: [{ from: 0, to: 2, italic: true }] }]);
  // a highlight ending at the very start of a line leaves that line alone
  assert.deepEqual(patchRange(L("abcd", "efgh"), P(0, 0), P(1, 0), { bold: true }), [{ text: "abcd", bold: true }, { text: "efgh" }]);
});

test("a highlight never cuts a <field> token", () => {
  assert.deepEqual(snapRange("Total <sum(amount)> due", 8, 12), [6, 19]);
  const out = patchRange(L("Total <sales> due"), P(0, 8), P(0, 10), { bold: true });
  assert.deepEqual(out, [{ text: "Total <sales> due", runs: [{ from: 6, to: 13, bold: true }] }]);
});

test("selectionProps: a key is shared only when every highlighted character has it; a caret reads the character before it", () => {
  const l = patchRange(L("hello world"), P(0, 0), P(0, 5), { bold: true, size: 24 });
  assert.deepEqual(selectionProps(l, P(0, 0), P(0, 5)), { bold: true, size: 24 });
  assert.deepEqual(selectionProps(l, P(0, 2), P(0, 8)), {});
  assert.deepEqual(selectionProps(l, P(0, 3), P(0, 3)), { bold: true, size: 24 });
  assert.deepEqual(selectionProps(l, P(0, 9), P(0, 9)), {});
});

test("typing keeps the style of the character before it; Enter splits a run across two lines; deleting shifts the runs", () => {
  const l = patchRange(L("hello world"), P(0, 0), P(0, 5), { bold: true });
  assert.deepEqual(replaceRange(l, P(0, 5), P(0, 5), "!").lines, [{ text: "hello! world", runs: [{ from: 0, to: 6, bold: true }] }]);
  assert.deepEqual(replaceRange(l, P(0, 8), P(0, 8), "X").lines, [{ text: "hello woXrld", runs: [{ from: 0, to: 5, bold: true }] }]);
  assert.deepEqual(replaceRange(l, P(0, 2), P(0, 2), "\n").lines, [{ text: "he", bold: true }, { text: "llo world", runs: [{ from: 0, to: 3, bold: true }] }]);
  assert.deepEqual(replaceRange(l, P(0, 0), P(0, 6), "").lines, [{ text: "world" }]);
  assert.deepEqual(replaceRange(l, P(0, 0), P(0, 0), "ab").lines, [{ text: "abhello world", runs: [{ from: 0, to: 7, bold: true }] }]);
});

test("joining lines keeps the runs of both", () => {
  const l = [{ text: "ab", bold: true }, ...patchRange(L("cd"), P(0, 0), P(0, 1), { italic: true })];
  assert.deepEqual(replaceRange(l, P(0, 2), P(1, 0), "").lines, [{ text: "abcd", runs: [{ from: 0, to: 2, bold: true }, { from: 2, to: 3, italic: true }] }]);
});

test("retext (an input method edited the line) moves the runs with the changed middle", () => {
  const l = patchRange(L("hello world"), P(0, 6), P(0, 11), { bold: true })[0];
  assert.deepEqual(retext(l, "hello big world"), { text: "hello big world", runs: [{ from: 10, to: 15, bold: true }] });
  assert.equal(retext(l, "hello world"), l);
});

test("checkTooltipStyle: runs are kept sorted and merged, bad ones refused, out of range refused (not clamped)", () => {
  const ok = checkTooltipStyle([{ runs: [{ from: 5, to: 8, bold: true }, { from: 0, to: 5, bold: true }, { from: 8, to: 9 }] }], "abcdefghi");
  assert.deepEqual(ok, { ok: true, value: [{ runs: [{ from: 0, to: 8, bold: true }] }] });
  for (const bad of [
    [{ runs: [{ from: 0, to: 3, bold: true }, { from: 2, to: 4, italic: true }] }], // overlap
    [{ runs: [{ from: 3, to: 3, bold: true }] }], [{ runs: [{ from: -1, to: 2, bold: true }] }], [{ runs: [{ from: 0.5, to: 2, bold: true }] }],
    [{ runs: [{ from: 0, to: 2, size: 13 }] }], [{ runs: [{ from: 0, to: 2, color: "#fff" }] }], [{ runs: "x" }], [{ runs: [null] }],
    [{ runs: [{ from: 0, to: 99, bold: true }] }], // past the end of "abc"
  ]) assert.equal(checkTooltipStyle(bad, "abc").ok, false, JSON.stringify(bad));
  assert.equal(checkTooltipStyle([{ runs: Array.from({ length: LIMITS.tooltipRuns + 1 }, (_, i) => ({ from: i * 2, to: i * 2 + 1, bold: true })) }]).ok, false);
  assert.deepEqual(checkTooltipStyle([{ runs: [{ from: 0, to: 2, align: "center" }] }], "abc"), { ok: true, value: null }); // a run holds no alignment
});

test("fromLines trims the sheet's text and the runs follow it; toLines reads runs back", () => {
  const lines = [{ text: "" }, ...patchRange(L("  hi there  "), P(0, 2), P(0, 4), { bold: true })];
  const r = fromLines(lines);
  assert.equal(r.text, "hi there");
  assert.deepEqual(r.style, [{ runs: [{ from: 0, to: 2, bold: true }] }]);
  assert.deepEqual(toLines(r.text, r.style), [{ text: "hi there", runs: [{ from: 0, to: 2, bold: true }] }]);
});

test("tooltipHtml draws each run in its own span, escapes inside it, and styles a field by the run it starts in", () => {
  const style = [{ runs: [{ from: 0, to: 5, bold: true }, { from: 6, to: 9, color: "accent" }] }];
  assert.equal(tooltipHtml("a<b>c <x>", lookupFrom({}), [{ runs: [{ from: 0, to: 1, bold: true }] }]), '<span style="font-weight:700">a</span>&lt;b&gt;c &lt;x&gt;');
  const html = tooltipHtml("Sales <v> ok", lookupFrom({ v: "<9>" }), style);
  assert.equal(html, '<span style="font-weight:700">Sales</span> <span style="color:var(--accent-ink)"><b>&lt;9&gt;</b></span> ok');
  // the run's edge inside a literal splits it; inline lines still join with <br>
  assert.equal(tooltipHtml("abcd\nef", lookupFrom({}), [{ runs: [{ from: 1, to: 3, italic: true }] }]), 'a<span style="font-style:italic">bc</span>d<br>ef');
  // an aligned line with runs is a block carrying only the alignment; the characters carry their own style
  assert.equal(tooltipHtml("ab", lookupFrom({}), [{ align: "center", runs: [{ from: 0, to: 1, bold: true }] }]), '<div style="text-align:center"><span style="font-weight:700">a</span>b</div>');
  // a line without runs renders as before
  assert.equal(tooltipHtml("ab", lookupFrom({}), [{ bold: true }]), '<span style="font-weight:700">ab</span>');
});

test("a workbook round-trips runs; runs past the text are dropped with an issue", () => {
  const issues = [];
  const sheet = sanitizeSheet({ tooltipText: "hello world", tooltipStyle: [{ runs: [{ from: 0, to: 5, bold: true }] }] }, "S", issues);
  assert.deepEqual(sheet.tooltipStyle, [{ runs: [{ from: 0, to: 5, bold: true }] }]);
  const bad = [];
  assert.equal(sanitizeSheet({ tooltipText: "hi", tooltipStyle: [{ runs: [{ from: 0, to: 9, bold: true }] }] }, "S", bad).tooltipStyle, undefined);
  assert.equal(bad.length, 1);
});

test("insertField and an outside text edit keep runs honest", () => {
  const l = patchRange(L("hello world"), P(0, 6), P(0, 11), { bold: true });
  assert.deepEqual(insertField(l, 0, "x", 0, 0)[0], { text: "<x>hello world", runs: [{ from: 9, to: 14, bold: true }] });
  const st = [{ runs: [{ from: 0, to: 2, bold: true }], size: 24 }, { italic: true }];
  assert.deepEqual(styleAfterTextEdit("ab\ncd", "xy\ncd", st), [{ size: 24 }, { italic: true }]); // the changed line loses its runs, not its style
  assert.equal(styleAfterTextEdit("ab\ncd", "ab\ncd", st), st);
});
