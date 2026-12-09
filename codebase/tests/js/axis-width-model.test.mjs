// Dashboard/axis-width-model.js — the dragged Y-axis width (D193). Run: node --test tests/js/
import { test } from "node:test";
import assert from "node:assert/strict";
import { AXIS_WIDTH, hasAxisWidth, axisWidthOf, maxAxisWidth, drawnAxisWidth, labelCap, cleanAxisWidth } from "../../src/DashboardBuilder/Features/Dashboard/axis-width-model.js";

test("only a vertical cartesian chart's left value axis takes a width", () => {
  for (const t of ["bar", "stacked", "line", "area"]) { assert.equal(hasAxisWidth(t, "vertical"), true, t); assert.equal(hasAxisWidth(t, undefined), true, t); }
  for (const t of ["bar", "stacked", "line", "area"]) assert.equal(hasAxisWidth(t, "horizontal"), false, `horizontal ${t}: the left axis is categories`);
  assert.equal(hasAxisWidth("combo", "horizontal"), true, "a combo is always vertical");
  for (const t of ["scatter", "heatmap", "gantt", "pie", "multiples", "waterfall"]) assert.equal(hasAxisWidth(t, "vertical"), false, t);
});

test("a saved width counts only inside the range, whole px", () => {
  assert.equal(axisWidthOf({ yAxisWidth: 120 }), 120);
  assert.equal(axisWidthOf({ yAxisWidth: AXIS_WIDTH.min }), AXIS_WIDTH.min);
  assert.equal(axisWidthOf({ yAxisWidth: AXIS_WIDTH.max }), AXIS_WIDTH.max);
  for (const bad of [AXIS_WIDTH.min - 1, AXIS_WIDTH.max + 1, 90.5, "90", NaN, null, undefined]) assert.equal(axisWidthOf({ yAxisWidth: bad }), null, String(bad));
  assert.equal(axisWidthOf(undefined), null);
});

test("the width is fitted to the pane for drawing only: half the pane, within the range", () => {
  assert.equal(maxAxisWidth(1000), AXIS_WIDTH.max);
  assert.equal(maxAxisWidth(300), 150);
  assert.equal(maxAxisWidth(10), AXIS_WIDTH.min);
  assert.equal(maxAxisWidth(NaN), AXIS_WIDTH.min);
  assert.equal(drawnAxisWidth({ yAxisWidth: 200 }, 300), 150, "a narrow board cell shows less");
  assert.equal(drawnAxisWidth({ yAxisWidth: 200 }, 1000), 200);
  assert.equal(drawnAxisWidth({}, 1000), null, "no saved width = automatic");
});

test("the label cap leaves room for the gap to the axis line", () => {
  assert.equal(labelCap(100), 92);
  assert.equal(labelCap(AXIS_WIDTH.min), AXIS_WIDTH.min - 8);
  assert.equal(labelCap(5), 8, "never below a character or two");
});

test("a file's width: absent is fine, in range kept, anything else is an issue (reset, never clamped)", () => {
  assert.deepEqual(cleanAxisWidth(undefined), { value: undefined });
  assert.deepEqual(cleanAxisWidth(null), { value: undefined });
  assert.deepEqual(cleanAxisWidth(96), { value: 96 });
  for (const bad of [0, 23, 321, 1.5, "96", true]) assert.ok(cleanAxisWidth(bad).issue, String(bad));
});
