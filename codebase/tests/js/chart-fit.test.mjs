import { test } from "node:test";
import assert from "node:assert/strict";
import { chartFit, slotFor, FIT, labelLadder, uprightLabelCap, valueSplitNumber } from "../../src/DashboardBuilder/Features/Dashboard/chart-fit.js";

const cats = (n, name = "c") => Array.from({ length: n }, (_, i) => `${name}${i}`);
const letters = (n) => Array.from({ length: n }, (_, i) => String.fromCharCode(97 + (i % 26))); // one letter: fits the 28px slot, so the slot is the base one

test("charts without a category axis take no minimum", () => {
  for (const type of ["pie", "donut", "treemap", "scatter", "scatterShapes"])
    assert.deepEqual(chartFit({ type, categories: cats(80) }, 800), { minWidth: 0, minHeight: 0, rotate: 0, zoom: null, window: 0, windowY: 0 });
});
test("vertical bars: every category gets a slot along the bottom", () => {
  const f = chartFit({ type: "bar", categories: letters(50), series: [{}] }, 700);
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
test("labels stay level when they fit side by side, and turn upright (90°) when they don't, never squeezed", () => {
  assert.equal(chartFit({ type: "bar", categories: cats(5), series: [{}] }, 900).rotate, 0);
  const long = chartFit({ type: "bar", categories: cats(50, "Customer number "), series: [{}] }, 700);
  assert.equal(long.rotate, 90); // too wide for a 28px slot: turned upright, the slot stays
  assert.equal(long.per, FIT.slot);
  assert.equal(long.minWidth, 50 * FIT.slot + FIT.gutter); // no widening
});
test("a wider pane can level labels again", () => {
  const spec = { type: "line", categories: cats(8, "Region name "), series: [{}] };
  assert.equal(chartFit(spec, 500).rotate, 90);
  assert.equal(chartFit(spec, 1600).rotate, 0); // a wide pane: one line
});
test("Fit width judges the labels against the shared pane width: crowded labels turn, and thin out when even upright they touch", () => {
  const spec = { type: "bar", categories: Array.from({ length: 40 }, (_, i) => `c${i % 10}`), series: [{}] };
  assert.equal(chartFit(spec, 700).rotate, 0); // standard: each category keeps its slot, the pane scrolls
  const fitted = chartFit(spec, 700, 0, true); // fitted: 40 categories in 700px, 15px each
  assert.equal(fitted.rotate, 90);
  assert.equal(fitted.thin, true); // under one label line of room: the labels that would overlap are hidden
  assert.equal(chartFit(spec, 1800, 0, true).rotate, 0); // a wide pane levels them again
});
test("combo stays vertical even when the shelves say horizontal", () => {
  const f = chartFit({ type: "combo", orientation: "horizontal", categories: letters(30), series: [{}, {}] }, 700);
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
  const raw = chartFit(base, 1200); // not a date axis (no dateLabels): the ladder judges the full text, which does not fit one line, so it turns
  assert.equal(raw.rotate, 90);
  assert.equal(chartFit({ ...base, dateLabels: "all" }, 1200).rotate, 0);
  assert.equal(chartFit({ ...base, dateLabels: "all" }, 1200).thin, undefined); // a date axis keeps its own thinning
});

import { rotatedLabelCap } from "../../src/DashboardBuilder/Features/Dashboard/chart-fit.js";
test("rotatedLabelCap: upright bottom labels never take more than ~40% of a short pane, within 48..labelMax", () => {
  assert.equal(rotatedLabelCap(600), 160);
  assert.equal(rotatedLabelCap(300), 120);
  assert.equal(rotatedLabelCap(150), 60);
  assert.equal(rotatedLabelCap(40), 48);
  assert.equal(rotatedLabelCap(0), 160); // unknown height: the usual cap
});

test("uprightLabelCap: a ladder's upright label may take half of a short pane, within 48..labelMax", () => {
  assert.equal(uprightLabelCap(600), 160);
  assert.equal(uprightLabelCap(300), 150);
  assert.equal(uprightLabelCap(134), 67);
  assert.equal(uprightLabelCap(40), 48);
  assert.equal(uprightLabelCap(0), 160); // unknown height: the usual cap
});

// ---- the label ladder: one line when every label fits, else every label turned upright (90°). Nothing is wrapped, widened for or cut short. ----
const est = (t) => t.length * 8; // 8px a character, so the numbers below are easy to follow
test("labelLadder: every label fits on one line beside its neighbour, so they stay level", () => {
  assert.deepEqual(labelLadder(["Alpha", "Beta"], 60, est), { rotate: 0, slot: 60, thin: false }); // 40px + 8 gap <= 60
});
test("labelLadder: a label up to 2px wider than its room still counts as fitting (a fraction of a pixel is not a reason to turn)", () => {
  assert.equal(FIT.labelSlack, 2);
  assert.deepEqual(labelLadder(["Shop"], 41, est), { rotate: 0, slot: 41, thin: false }); // 32px label, 33px of room: fits
  assert.deepEqual(labelLadder(["Shops"], 41, est), { rotate: 90, slot: 41, thin: false }); // 40px label, 33 + 2 = 35 of room: turned, the slot stays
});
test("labelLadder: one label too wide turns them all; spaces do not wrap, the slot never widens", () => {
  assert.deepEqual(labelLadder(["North Region", "Central Region"], 60, est), { rotate: 90, slot: 60, thin: false });
  assert.deepEqual(labelLadder(["x".repeat(30)], 40, est), { rotate: 90, slot: 40, thin: false });
});
test("labelLadder: a label is judged at most FIT.labelMax wide (a longer one is cut anyway)", () => {
  assert.equal(labelLadder(["x".repeat(100)], 200, est).rotate, 0); // 800px, capped to 160: fits 200 - 8 + 2
  assert.equal(labelLadder(["x".repeat(100)], 150, est).rotate, 90);
});
test("labelLadder: upright labels need a line's height, so only a slot under that thins out the labels that overlap", () => {
  assert.equal(FIT.lineH, 18);
  assert.deepEqual(labelLadder(["Alpha", "Beta"], 24, est), { rotate: 90, slot: 24, thin: false }); // 24 - 8 + 2 = 18: one line fits
  assert.deepEqual(labelLadder(["Alpha", "Beta"], 23, est), { rotate: 90, slot: 23, thin: true });
});
test("chartFit: the ladder reaches the cartesian family; the other chart types keep their 0 / 90 rule", () => {
  const long = { type: "bar", categories: ["North Region", "Central Region", "East Region", "West Region"], series: [{}] };
  const f = chartFit(long, 200, 0, false, est); // a 200px pane: 26px a category by the base slot
  assert.equal(f.rotate, 90);
  assert.equal(f.per, FIT.slot);                              // the slot stays: upright labels need a line, not a width
  assert.equal(f.minWidth, 4 * FIT.slot + FIT.gutter);
  const fitted = chartFit(long, 330, 0, true, est);          // Fit width: 58px a category
  assert.equal(fitted.rotate, 90);                           // "Central Region" is 112px: not on one line in 58
  assert.equal(fitted.per, 58.5);
  const water = chartFit({ type: "waterfall", categories: ["North Region", "South Region", "East Region", "West Region"] }, 330, 0, true, est);
  assert.equal(water.rotate, 90); // waterfall keeps its own rule and its 12px estimate
  assert.equal(water.per, undefined);
});
test("chartFit: nested outer rows are judged on the inner labels, which then take the ladder", () => {
  const tuples = [["EMEA", "North Region"], ["EMEA", "South Region"], ["APAC", "North Region"], ["APAC", "South Region"]];
  const f = chartFit({ type: "bar", categories: tuples.map((t) => t.join(" / ")), categoryTuples: tuples, series: [{}] }, 1000, 0, true, est);
  assert.ok(f.nest);
  assert.equal(f.rotate, 0); // 12 chars x 8 = 96 + 8 <= (1000 - 96) / 4 = 226: one line
});

test("valueSplitNumber: about one tick per 32px of plot height, never more than ECharts' default 5, never fewer than 2", () => {
  assert.equal(FIT.tickPx, 32);
  assert.equal(valueSplitNumber(74), 2);   // a 150px dashboard tile: 8 labels 10px apart become 2-3
  assert.equal(valueSplitNumber(100), 3);
  assert.equal(valueSplitNumber(160), 5);  // from 160px up the default stays: tall charts are unchanged
  assert.equal(valueSplitNumber(400), 5);
  assert.equal(valueSplitNumber(20), 2);
  assert.equal(valueSplitNumber(0), 5);    // height unknown: the default
  assert.equal(valueSplitNumber(undefined), 5);
});
