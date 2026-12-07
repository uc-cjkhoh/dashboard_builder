import { test } from "node:test";
import assert from "node:assert/strict";
import { chartFit, slotFor, FIT, labelLadder, wrapLabel, fitLabel, valueSplitNumber } from "../../src/DashboardBuilder/Features/Dashboard/chart-fit.js";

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
test("labels stay level when they fit side by side, and get a wider slot when they don't (never turned)", () => {
  assert.equal(chartFit({ type: "bar", categories: cats(5), series: [{}] }, 900).rotate, 0);
  assert.equal(chartFit({ type: "bar", categories: cats(50, "Customer number "), series: [{}] }, 700).rotate, 0); // too wide for a 28px slot: the slot widens (see the ladder tests below), nothing turns
});
test("a wider pane can level labels again", () => {
  const spec = { type: "line", categories: cats(8, "Region name "), series: [{}] };
  assert.equal(chartFit(spec, 500).rotate, 0);
  assert.equal(chartFit(spec, 500).wrap, true);   // two lines in a widened slot
  assert.equal(chartFit(spec, 1600).wrap, undefined); // a wide pane: one line
});
test("Fit width judges the labels against the shared pane width, so crowded labels turn upright", () => {
  const spec = { type: "bar", categories: Array.from({ length: 40 }, (_, i) => `c${i % 10}`), series: [{}] };
  assert.equal(chartFit(spec, 700).rotate, 0); // standard: each category keeps its slot, the pane scrolls
  assert.equal(chartFit(spec, 700, 0, true).rotate, 0);   // fitted: 40 categories in 700px cannot widen,
  assert.equal(chartFit(spec, 700, 0, true).thin, true);  // so the labels that would overlap are thinned out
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

// ---- the label ladder: one line, two lines, a wider slot, then two lines with an ellipsis. Nothing is ever turned. ----
const est = (t) => t.length * 8; // 8px a character, so the numbers below are easy to follow
test("labelLadder rung 1: every label fits on one line beside its neighbour", () => {
  assert.deepEqual(labelLadder(["Alpha", "Beta"], 60, est), { wrap: false, slot: 60, thin: false }); // 40px + 8 gap <= 60
});
test("labelLadder: a label up to 2px wider than its room still counts as fitting (a fraction of a pixel is not a reason to scroll)", () => {
  assert.equal(FIT.labelSlack, 2);
  assert.deepEqual(labelLadder(["Shop"], 41, est), { wrap: false, slot: 41, thin: false }); // 32px label, 33px of room: fits
  assert.deepEqual(labelLadder(["Shops"], 41, est), { wrap: false, slot: 48, thin: false }); // 40px label, 33 + 2 = 35 of room: not a fit, and one word cannot wrap, so the slot widens to 48
});
test("labelLadder rung 2: labels that don't fit but have spaces wrap onto two lines", () => {
  assert.deepEqual(labelLadder(["North Region", "South Region"], 60, est), { wrap: true, slot: 60, thin: false }); // "North" / "Region" = 48px + 8 <= 60
});
test("labelLadder rung 3: otherwise the slot widens just enough for two lines (or one, for a single word)", () => {
  assert.deepEqual(labelLadder(["North Region", "Central Region"], 40, est), { wrap: true, slot: 64, thin: false }); // "Central" / "Region" = 56px + 8
  assert.deepEqual(labelLadder(["Alpha", "Beta"], 20, est), { wrap: false, slot: 48, thin: false });                  // one word: 40px + 8, and it then fits on one line
});
test("labelLadder: the slot never widens past FIT.slotMax (112px); a longer label is cut with an ellipsis", () => {
  assert.equal(FIT.slotMax, 112);
  assert.deepEqual(labelLadder(["x".repeat(30)], 20, est), { wrap: true, slot: 112, thin: false });
  assert.deepEqual(labelLadder(["Enterprise customers and partners"], 20, est), { wrap: true, slot: 112, thin: false });
});
test("labelLadder: a slot never shrinks below the room the pane already gives", () => {
  assert.equal(labelLadder(["Enterprise customers"], 150, est).slot, 150); // one line fits at 150: nothing to widen
  assert.equal(labelLadder(["Enterprise customers and partners"], 130, est).slot, 130); // wider than the cap already, and the label is cut
});
test("labelLadder: when the pane cannot grow (Fit width) the slot stays, labels wrap and are cut, and a slot too small for 3 letters thins out the labels", () => {
  assert.deepEqual(labelLadder(["North Region", "Central Region"], 50, est, { grow: false }), { wrap: true, slot: 50, thin: false }); // 42px of room: "Central" is cut
  assert.deepEqual(labelLadder(["c1", "c2", "c3"], 15, est, { grow: false }), { wrap: false, slot: 15, thin: true }); // 7px of room: no label would read
});
test("wrapLabel: the best two-line split, or null when two lines are not enough", () => {
  assert.equal(wrapLabel("Small business accounts", 150, est), "Small business\naccounts"); // 112 / 64
  assert.equal(wrapLabel("Alpha", 100, est), "Alpha");                                      // fits already: untouched
  assert.equal(wrapLabel("Enterprise", 60, est), null);                                      // no space to break at
  assert.equal(wrapLabel("a very long label indeed", 60, est), null);                        // two lines would still be too wide
});
test("fitLabel: the text on one or two lines, the last cut with an ellipsis to fit", () => {
  assert.equal(fitLabel("Small business accounts", 150, est), "Small business\naccounts");
  assert.equal(fitLabel("Alpha", 100, est), "Alpha");
  assert.equal(fitLabel("Enterprise customers and partners", 100, est), "Enterprise\ncustomers a…"); // line 1 filled, the rest cut at 100px
  assert.equal(fitLabel("Enterprise", 60, est), "Enterp…");                                           // one word too wide: cut
  assert.equal(fitLabel("Enterprise customers", 10, est), "…");                                       // nothing fits but the mark
});
test("chartFit: the ladder reaches the cartesian family and widens the pane's minimum width; other chart types keep their 0 / 90 rule", () => {
  const long = { type: "bar", categories: ["North Region", "Central Region", "East Region", "West Region"], series: [{}] };
  const f = chartFit(long, 200, 0, false, est); // a 200px pane: 26px a category by the base slot
  assert.equal(f.rotate, 0);
  assert.equal(f.wrap, true);
  assert.equal(f.per, 64);                                   // the slot widened to fit "Central" / "Region"
  assert.equal(f.minWidth, 4 * 64 + FIT.gutter);             // and the pane scrolls instead of squeezing
  const fitted = chartFit(long, 330, 0, true, est);          // Fit width: 58px a category, no widening
  assert.equal(fitted.per, 58.5);
  assert.equal(fitted.minWidth, 4 * FIT.slot + FIT.gutter); // no widening (applyFitMode then drops the minimum)
  const water = chartFit({ type: "waterfall", categories: ["North Region", "South Region", "East Region", "West Region"] }, 330, 0, true, est);
  assert.equal(water.rotate, 90); // waterfall keeps the upright rule and its 12px estimate
  assert.equal(water.wrap, undefined);
});
test("chartFit: nested outer rows are judged on the inner labels, which then take the ladder", () => {
  const tuples = [["EMEA", "North Region"], ["EMEA", "South Region"], ["APAC", "North Region"], ["APAC", "South Region"]];
  const f = chartFit({ type: "bar", categories: tuples.map((t) => t.join(" / ")), categoryTuples: tuples, series: [{}] }, 1000, 0, true, est);
  assert.ok(f.nest);
  assert.equal(f.wrap, undefined); // 12 chars x 8 = 96 + 8 <= (1000 - 96) / 4 = 226: one line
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
