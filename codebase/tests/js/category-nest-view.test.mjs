import { test } from "node:test";
import assert from "node:assert/strict";
import { NEST_ROW, NEST_GAP, nestElements, applyNestOption, nestId, nestRoom, titleGap } from "../../src/DashboardBuilder/Features/Dashboard/category-nest-view.js";
import { nestPlan, NEST } from "../../src/DashboardBuilder/Features/Dashboard/category-nest.js";

const C = { axis: "#aaa", grid: "#ddd", label: "#333", font: "sans-serif" };
const tuples = ["EMEA", "APAC", "AMER"].flatMap((r) => ["Q1", "Q2", "Q3", "Q4"].map((q) => [r, q]));
const geo = { x: 40, width: 480, axisY: 200, y0: 220 }; // 12 categories → a 40px band
const byKind = (els, kind) => els.filter((e) => e.id.startsWith(`nest-${kind}-`));

test("one outer row: a label per span, centred over it, in --chart-label at 14px", () => {
  const plan = nestPlan(tuples, 40);
  const t = byKind(nestElements(plan, geo, C), "t");
  assert.equal(t.length, 3);
  assert.deepEqual(t.map((e) => e.style.text), ["EMEA", "APAC", "AMER"]);
  assert.deepEqual(t.map((e) => e.x), [40 + 80, 40 + 240, 40 + 400]); // span width 160: centres at 80, 240, 400 past the plot's left edge
  assert.ok(t.every((e) => e.y === 220 + NEST_ROW / 2));
  assert.ok(t.every((e) => e.style.fill === C.label && e.style.font === "14px sans-serif"));
  assert.ok(t.every((e) => e.silent === true && e.type === "text"));
});
test("a label is cut with an ellipsis to its span width less the padding", () => {
  const t = byKind(nestElements(nestPlan(tuples, 40), geo, C), "t")[0];
  assert.equal(t.style.width, 160 - NEST.padPx);
  assert.equal(t.style.overflow, "truncate");
  assert.equal(t.style.ellipsis, "…");
});
test("dividers sit at the span boundaries (not the plot's edges), from the axis line to the bottom of the row", () => {
  const d = byKind(nestElements(nestPlan(tuples, 40), geo, C), "d");
  assert.equal(d.length, 2);
  assert.deepEqual(d.map((e) => e.shape.x1), [40 + 160, 40 + 320]);
  assert.ok(d.every((e) => e.shape.x1 === e.shape.x2 && e.shape.y1 === 200 && e.shape.y2 === 220 + NEST_ROW));
  assert.ok(d.every((e) => e.style.stroke === C.axis));
});
test("one hairline per row, across the plot width, in --chart-grid", () => {
  const h = byKind(nestElements(nestPlan(tuples, 40), geo, C), "h");
  assert.equal(h.length, 1);
  assert.deepEqual([h[0].shape.x1, h[0].shape.x2, h[0].shape.y1, h[0].shape.y2], [40, 520, 220, 220]);
  assert.equal(h[0].style.stroke, C.grid);
});
test("two outer rows: the innermost outer level nearest the plot, the outermost lowest", () => {
  const t3 = [["EMEA", "France", "Q1"], ["EMEA", "France", "Q2"], ["EMEA", "Spain", "Q1"], ["EMEA", "Spain", "Q2"], ["APAC", "Japan", "Q1"], ["APAC", "Japan", "Q2"]];
  const plan = nestPlan(t3, 80);
  assert.equal(plan.rows.length, 2);
  const t = byKind(nestElements(plan, { x: 0, width: 480, axisY: 100, y0: 120 }, C), "t");
  const yOf = (label) => t.find((e) => e.style.text === label).y;
  assert.equal(yOf("France"), 120 + NEST_ROW / 2);
  assert.equal(yOf("EMEA"), 120 + NEST_ROW + NEST_ROW / 2);
  const h = byKind(nestElements(plan, { x: 0, width: 480, axisY: 100, y0: 120 }, C), "h");
  assert.deepEqual(h.map((e) => e.shape.y1), [120, 120 + NEST_ROW]);
});
test("a divider of the outer level runs through the rows below it as well", () => {
  const t3 = [["EMEA", "France", "Q1"], ["EMEA", "Spain", "Q1"], ["APAC", "Japan", "Q1"]];
  const els = nestElements(nestPlan(t3, 80), { x: 0, width: 240, axisY: 100, y0: 120 }, C);
  const dividers = byKind(els, "d");
  const at = (x) => dividers.find((e) => e.shape.x1 === x);
  assert.equal(at(160).shape.y2, 120 + 2 * NEST_ROW); // EMEA | APAC reaches the bottom of the outermost row
  assert.equal(at(80).shape.y2, 120 + NEST_ROW);      // France | Spain stops at the bottom of its own row
});
test("ids are stable per element so a redraw updates in place", () => {
  const a = nestElements(nestPlan(tuples, 40), geo, C).map((e) => e.id);
  const b = nestElements(nestPlan(tuples, 40), { ...geo, width: 300 }, C).map((e) => e.id);
  assert.deepEqual(a, b);
  assert.equal(new Set(a).size, a.length);
  assert.equal(nestId("t", 0, 1), "nest-t-0-1");
});

test("applyNestOption: the grid grows by one strip per row, labels show the inner value, the x title moves below", () => {
  const plan = nestPlan(tuples, 40);
  const option = { grid: { bottom: 30 }, xAxis: { type: "category", data: tuples.map((t) => t.join(" / ")), name: "Region · Quarter", nameGap: 28, axisLabel: { interval: 0 } } };
  const out = applyNestOption(option, plan);
  assert.equal(out.grid.bottom, 30 + NEST_ROW + NEST_GAP);
  assert.equal(out.xAxis.nameGap, 28 + NEST_ROW + NEST_GAP);
  assert.equal(nestRoom(plan), NEST_ROW + NEST_GAP);
  assert.equal(out.xAxis.axisLabel.formatter("EMEA / Q2", 1), "Q2");
  assert.equal(out.xAxis.data[1], "EMEA / Q2"); // the category identity (tooltips, selection) stays the joined name
  assert.equal(option.grid.bottom, 30); // not mutated
});
test("applyNestOption: an axis without a title keeps no gap, and an array of axes edits the category one", () => {
  const plan = nestPlan(tuples, 40);
  const out = applyNestOption({ grid: { bottom: 6 }, xAxis: [{ type: "category", data: [], axisLabel: {} }] }, plan);
  assert.equal(out.xAxis[0].nameGap, undefined);
  assert.equal(typeof out.xAxis[0].axisLabel.formatter, "function");
});

test("titleGap: below the labels and the rows, whatever height the labels take", () => {
  assert.equal(titleGap(200, 224, 1), 24 + NEST_ROW + 8);   // horizontal labels: a 24px zone under the axis line
  assert.equal(titleGap(200, 300, 2), 100 + 2 * NEST_ROW + 8); // upright labels: a 100px zone
  assert.equal(titleGap(200, 190, 1), NEST_ROW + 8);        // never negative
});

test("field names: one right-aligned label per row in the gutter, the innermost beside the axis labels (D179)", () => {
  const plan = nestPlan(tuples, 40, { names: ["Region", "Quarter"] });
  const n = byKind(nestElements(plan, { ...geo, top: 20 }, C), "n");
  assert.deepEqual(n.map((e) => e.style.text), ["Region", "Quarter"]);
  assert.ok(n.every((e) => e.x === geo.x - 8 && e.style.textAlign === "right"));
  assert.equal(n[0].y, 220 + NEST_ROW / 2); // the one outer row
  assert.equal(n[1].y, (200 + 220 - NEST_GAP) / 2); // the axis labels' row
  assert.equal(byKind(nestElements(nestPlan(tuples, 40), geo, C), "n").length, 0); // no names: none drawn
});
test("every second span of the outermost row is shaded on the axis only, from the axis line through the rows, never into the plot", () => {
  const b = byKind(nestElements(nestPlan(tuples, 40), { ...geo, top: 20 }, C), "b");
  assert.equal(b.length, 1); // APAC, the second of three
  assert.equal(b[0].shape.x, 40 + 160);
  assert.equal(b[0].shape.width, 160);
  assert.equal(b[0].shape.y, 200); // geo.axisY, not geo.top (20)
  assert.equal(b[0].shape.height, 220 + NEST_ROW - 200);
  assert.ok(b[0].z < 0 && b[0].style.fill === C.grid);
});
test("the automatic X title (the field names joined) goes when the rows name the fields, with its room", () => {
  const plan = nestPlan(tuples, 40, { names: ["Region", "Quarter"] });
  const base = { grid: { bottom: 50, left: 6 }, xAxis: { type: "category", name: "Region / Quarter", nameGap: 32 } };
  const out = applyNestOption(base, plan);
  assert.equal(out.xAxis.name, undefined);
  assert.equal(out.grid.bottom, 50 + nestRoom(plan) - 28);
  const kept = applyNestOption({ ...base, xAxis: { ...base.xAxis, name: "My title" } }, plan); // a title the sheet set stays, below the rows
  assert.equal(kept.xAxis.name, "My title");
  assert.equal(kept.xAxis.nameGap, 32 + nestRoom(plan));
});
