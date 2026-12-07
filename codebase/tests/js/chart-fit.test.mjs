import { test } from "node:test";
import assert from "node:assert/strict";
import { chartFit, slotFor, FIT, labelLadder, wrapLabel, tiltedLabelCap, tiltOverhang } from "../../src/DashboardBuilder/Features/Dashboard/chart-fit.js";

const cats = (n, name = "c") => Array.from({ length: n }, (_, i) => `${name}${i}`);

test("charts without a category axis take no minimum", () => {
  for (const type of ["pie", "donut", "treemap", "scatter", "scatterShapes"])
    assert.deepEqual(chartFit({ type, categories: cats(80) }, 800), { minWidth: 0, minHeight: 0, rotate: 0, zoom: null, window: 0, windowY: 0 });
});
test("vertical bars: every category gets a slot along the bottom", () => {
  const f = chartFit({ type: "bar", categories: cats(50), series: [{}] }, 700);
  assert.equal(f.minWidth, 50 * FIT.slot + FIT.gutter);
  assert.equal(f.minHeight, 0);
});
test("grouped bars widen the slot per bar", () => {
  assert.equal(slotFor(FIT.slot, 1), FIT.slot);
  assert.equal(slotFor(FIT.slot, 4), 4 * FIT.barPx + 8);
  const f = chartFit({ type: "bar", categories: cats(10), series: [{}, {}, {}, {}] }, 700);
  assert.equal(f.minWidth, 10 * (4 * FIT.barPx + 8) + FIT.gutter);
});
test("horizontal bars: the slots run down the left axis instead", () => {
  const f = chartFit({ type: "bar", orientation: "horizontal", categories: cats(50), series: [{}] }, 700);
  assert.equal(f.minWidth, 0);
  assert.equal(f.minHeight, 50 * FIT.rowSlot + FIT.gutter);
});
test("labels stay level when they fit side by side, and turn upright when they don't", () => {
  assert.equal(chartFit({ type: "bar", categories: cats(5), series: [{}] }, 900).rotate, 0);
  assert.equal(chartFit({ type: "bar", categories: cats(50, "Customer number "), series: [{}] }, 700).rotate, 45); // too wide to wrap into a 28px slot: tilted, never upright
});
test("a wider pane can level labels again", () => {
  const spec = { type: "line", categories: cats(8, "Region name "), series: [{}] };
  assert.equal(chartFit(spec, 500).rotate, 45);
  assert.equal(chartFit(spec, 1600).rotate, 0);
});
test("Fit width judges the labels against the shared pane width, so crowded labels turn upright", () => {
  const spec = { type: "bar", categories: Array.from({ length: 40 }, (_, i) => `c${i % 10}`), series: [{}] };
  assert.equal(chartFit(spec, 700).rotate, 0); // standard: each category keeps its slot, the pane scrolls
  assert.equal(chartFit(spec, 700, 0, true).rotate, 45); // fitted: 40 categories in 700px
  assert.equal(chartFit(spec, 1800, 0, true).rotate, 0); // a wide pane levels them again
});
test("combo stays vertical even when the shelves say horizontal", () => {
  const f = chartFit({ type: "combo", orientation: "horizontal", categories: cats(30), series: [{}, {}] }, 700);
  assert.equal(f.minWidth, 30 * FIT.slot + FIT.gutter);
});
test("heatmap sizes both axes", () => {
  const f = chartFit({ type: "heatmap", xCats: cats(40), yCats: cats(30) }, 700);
  assert.equal(f.minWidth, 40 * FIT.slot + FIT.gutter);
  assert.equal(f.minHeight, 30 * FIT.rowSlot + FIT.gutter);
});

test("a date axis is sized from its shortened labels (no needless upright turn)", async () => {
  const { chartFit } = await import("../../src/DashboardBuilder/Features/Dashboard/chart-fit.js");
  const cats = Array.from({ length: 10 }, (_, i) => `2026-10-${String(i + 1).padStart(2, "0")} 00:00:00`);
  const base = { type: "bar", categories: cats, series: [{ name: "v", data: cats.map(() => 1) }] };
  const raw = chartFit(base, 1200); // not a date axis (no dateLabels): the ladder wraps "date time" onto two lines instead of turning it
  assert.equal(raw.rotate, 0);
  assert.equal(raw.wrap, true);
  assert.equal(chartFit({ ...base, dateLabels: "all" }, 1200).rotate, 0);
  assert.equal(chartFit({ ...base, dateLabels: "all" }, 1200).wrap, undefined); // a date axis keeps its own thinning, no wrap
});

import { rotatedLabelCap } from "../../src/DashboardBuilder/Features/Dashboard/chart-fit.js";
test("rotatedLabelCap: upright bottom labels never take more than ~40% of a short pane, within 48..labelMax", () => {
  assert.equal(rotatedLabelCap(600), 160);
  assert.equal(rotatedLabelCap(300), 120);
  assert.equal(rotatedLabelCap(150), 60);
  assert.equal(rotatedLabelCap(40), 48);
  assert.equal(rotatedLabelCap(0), 160); // unknown height: the usual cap
});

// ---- the label ladder: one line, then two lines, then 45° (never upright) ----
const est = (t) => t.length * 8; // 8px a character, so the numbers below are easy to follow
test("labelLadder rung 1: every label fits on one line beside its neighbour", () => {
  assert.deepEqual(labelLadder(["Alpha", "Beta"], 60, est), { rotate: 0, wrap: false }); // 40px + 8 gap <= 60
});
test("labelLadder rung 2: labels that don't fit but have spaces wrap onto two lines", () => {
  assert.deepEqual(labelLadder(["North Region", "South Region"], 60, est), { rotate: 0, wrap: true }); // "North" / "Region" = 48px + 8 <= 60
});
test("labelLadder rung 3: a label that cannot wrap into the slot tilts to 45°", () => {
  assert.deepEqual(labelLadder(["Enterprise", "Mid"], 60, est), { rotate: 45, wrap: false }); // one long word
  assert.deepEqual(labelLadder(["North Region", "Enterprise Customers"], 60, est), { rotate: 45, wrap: false }); // one label would need three lines
});
test("labelLadder: a label's width is capped where it is truncated anyway, as before", () => {
  assert.deepEqual(labelLadder(["x".repeat(100)], 200, est), { rotate: 0, wrap: false }); // 800px, capped at labelMax (160) + 8 gap = 168 <= 200: one line
  assert.equal(labelLadder(["x".repeat(100)], 100, est).rotate, 45);                       // 168 > 100 and no space to wrap at
});
test("wrapLabel: the best two-line split, or null when two lines are not enough", () => {
  assert.equal(wrapLabel("Small business accounts", 150, est), "Small business\naccounts"); // 112 / 64
  assert.equal(wrapLabel("Alpha", 100, est), "Alpha");                                      // fits already: untouched
  assert.equal(wrapLabel("Enterprise", 60, est), null);                                      // no space to break at
  assert.equal(wrapLabel("a very long label indeed", 60, est), null);                        // two lines would still be too wide
});
test("tiltedLabelCap: a 45° label's height stays within ~40% of a short pane, within 48..labelMax", () => {
  assert.equal(tiltedLabelCap(600), 160);
  assert.equal(tiltedLabelCap(150), Math.round(150 * 0.4 / Math.SQRT1_2));
  assert.equal(tiltedLabelCap(40), 48);
  assert.equal(tiltedLabelCap(0), 160);
});
test("chartFit: the ladder reaches the cartesian family; wrap and per come with it, other chart types keep their 0 / 90 rule", () => {
  const long = { type: "bar", categories: ["North Region", "South Region", "East Region", "West Region"], series: [{}] };
  const f = chartFit(long, 330, 0, true, est); // fitted: (330 - 96) / 4 = 58px a category
  assert.equal(f.wrap, true);
  assert.equal(f.rotate, 0);
  assert.equal(f.per, 58.5);
  const water = chartFit({ type: "waterfall", categories: ["North Region", "South Region", "East Region", "West Region"] }, 330, 0, true, est);
  assert.equal(water.rotate, 90); // waterfall keeps the upright rule and its 12px estimate
  assert.equal(water.wrap, undefined);
});
test("chartFit: nested outer rows are judged on the inner labels, which then take the ladder", () => {
  const tuples = [["EMEA", "North Region"], ["EMEA", "South Region"], ["APAC", "North Region"], ["APAC", "South Region"]];
  const f = chartFit({ type: "bar", categories: tuples.map((t) => t.join(" / ")), categoryTuples: tuples, series: [{}] }, 1000, 0, true, est);
  assert.ok(f.nest);
  assert.equal(f.rotate, 0); // 12 chars x 8 = 96 + 8 <= (1000 - 96) / 4 = 226
});

test("tiltOverhang: how far the first 45° labels hang left of the plot's edge", () => {
  const w = (t) => t.length * 10;
  // a 20-char label is 200px long: 141px left of its tick, +6 for the text height; its tick is half a 60px band from the edge
  assert.equal(Math.round(tiltOverhang(["x".repeat(20), "y"], 60, w, 160)), Math.round(160 * Math.SQRT1_2 + 6 - 30)); // capped at 160
  assert.equal(Math.round(tiltOverhang(["short", "x".repeat(20)], 60, w, 400)), Math.round(200 * Math.SQRT1_2 + 6 - 90)); // a later label can reach further than the first
  assert.equal(tiltOverhang(["ab", "cd"], 60, w, 160), 0); // short labels hang less than half a band: nothing overhangs
  assert.equal(tiltOverhang([], 60, w, 160), 0);
});
