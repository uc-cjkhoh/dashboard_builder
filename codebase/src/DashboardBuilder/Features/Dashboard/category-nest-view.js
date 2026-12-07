// Draws the nested category axis (see category-nest.js for the plan): the outer rows are ECharts `graphic`
// elements placed in a strip the chart reserves under the axis labels. ECharts has no multi-level category
// axis, and stacked axes would divide the width evenly per outer value, wrong for groups of different size.
import { NEST } from "./category-nest.js";

// The element builders are pure (tests/js/category-nest-view.test.mjs); drawNestRows reads the live geometry.
// Design: docs/development/backlog/category-axis-nesting.md.

export const NEST_ROW = 22; // one outer row: a 14px line plus --s2 (8px)
export const NEST_GAP = 4;  // clear space between the axis labels and the first outer row (--s1)
const PAD = NEST.padPx;     // room a label keeps clear of its span's edges (both sides together), the same the plan fits against

/** The strip the chart reserves under the axis labels for the outer rows. */
export const nestRoom = (plan) => plan.rows.length * NEST_ROW + NEST_GAP;

/** Distance from the axis line to an X title that clears the labels and the outer rows: the labels' height, the rows, then --s2 (8px). */
export const titleGap = (axisY, y0, rows) => Math.max(0, y0 - axisY) + rows * NEST_ROW + 8;

export const nestId = (kind, level, i) => `nest-${kind}-${level}${i == null ? "" : `-${i}`}`;

/**
 * The graphic elements of the outer rows. `geo` = { x, width } the plot's left edge and width, `axisY` the axis
 * line, `y0` the top of the first outer row, `dividerTop` (optional) where the dividers start instead of the axis line (tilted inner labels lean across a group boundary). `c` = { axis, grid, label, font } chart tokens.
 * The innermost outer level sits nearest the plot, the outermost lowest. A divider at a span boundary runs from
 * the axis line to the bottom of its own row (an outer divider already covers the deeper rows, so it is not repeated).
 */
export function nestElements(plan, geo, c) {
  const rows = plan.rows.length;
  const band = geo.width / plan.inner.length;
  const rowTop = (level) => geo.y0 + (rows - 1 - level) * NEST_ROW;
  const out = [];
  for (let k = 0; k < rows; k++) {
    const y = geo.y0 + k * NEST_ROW;
    out.push({ id: nestId("h", k), type: "line", silent: true, shape: { x1: geo.x, y1: y, x2: geo.x + geo.width, y2: y }, style: { stroke: c.grid, lineWidth: 1 } });
  }
  const covered = new Set();
  plan.rows.forEach((spans, level) => {
    spans.forEach((s, i) => {
      const left = geo.x + s.start * band;
      const wide = s.count * band;
      out.push({
        id: nestId("t", level, i), type: "text", silent: true, x: left + wide / 2, y: rowTop(level) + NEST_ROW / 2,
        style: { text: s.label, fill: c.label, font: `14px ${c.font}`, textAlign: "center", textVerticalAlign: "middle", width: Math.max(0, wide - PAD), overflow: "truncate", ellipsis: "…" },
      });
      if (i > 0 && !covered.has(s.start)) {
        covered.add(s.start);
        out.push({ id: nestId("d", level, i), type: "line", silent: true, shape: { x1: left, y1: geo.dividerTop ?? geo.axisY, x2: left, y2: rowTop(level) + NEST_ROW }, style: { stroke: c.axis, lineWidth: 1 } });
      }
    });
  });
  return out;
}

/**
 * The cartesian option with room for the outer rows: the grid's bottom grows by one strip per row, the axis labels
 * show the inner value only (the category data stays the joined name, so tooltips and selection are unchanged),
 * and an x title moves below the rows. Returns a copy.
 */
export function applyNestOption(option, plan) {
  const room = nestRoom(plan);
  const fix = (axis) => (axis && axis.type === "category"
    ? { ...axis, axisLabel: { ...axis.axisLabel, formatter: (_v, i) => plan.inner[i] ?? "" }, ...(axis.name ? { nameGap: (axis.nameGap ?? 28) + room } : {}) }
    : axis);
  const xAxis = Array.isArray(option.xAxis) ? option.xAxis.map((a, i) => (i === 0 ? fix(a) : a)) : fix(option.xAxis);
  return { ...option, grid: { ...option.grid, bottom: (option.grid?.bottom ?? 0) + room }, xAxis };
}

/** Draw (or move) the outer rows on a live chart. `gridBottom` is the option's reserved bottom after applyNestOption. */
export function drawNestRows(instance, plan, c, gridBottom, tilted = false) {
  const rect = instance.getModel().getComponent("grid", 0)?.coordinateSystem?.getRect?.();
  if (!rect) return;
  const geo = { x: rect.x, width: rect.width, axisY: rect.y + rect.height, y0: instance.getHeight() - gridBottom + NEST_GAP };
  if (tilted) geo.dividerTop = geo.y0;
  // An X title is placed from the axis line, so it moves with the labels' height (upright labels are tall): below the rows.
  instance.setOption({ graphic: { elements: nestElements(plan, geo, c) }, xAxis: { nameGap: titleGap(geo.axisY, geo.y0, plan.rows.length) } });
}
