// Draws the nested category axis (see category-nest.js for the plan): the outer rows are ECharts `graphic`
// elements placed in a strip the chart reserves under the axis labels. ECharts has no multi-level category
// axis, and stacked axes would divide the width evenly per outer value, wrong for groups of different size.
import { NEST } from "./category-nest.js";

// The element builders are pure (tests/js/category-nest-view.test.mjs); drawNestRows reads the live geometry.
// Design: docs/development/backlog/category-axis-nesting.md.

export const NEST_ROW = 22; // one outer row: a 14px line plus --s2 (8px)
export const AUTO_TITLE_ROOM = 28; // what an X title adds to the grid's bottom (chart.js buildCartesian)
export const NEST_GAP = 4;  // clear space between the axis labels and the first outer row (--s1)
const PAD = NEST.padPx;     // room a label keeps clear of its span's edges (both sides together), the same the plan fits against

/** The strip the chart reserves under the axis labels for the outer rows. */
export const nestRoom = (plan) => plan.rows.length * NEST_ROW + NEST_GAP;

const NAME_PX = 8, NAME_MAX = 96, GUTTER_PX = 28; // a bold 14px glyph's width (rough), the widest a row's name may be, and the room the value axis' labels already give the gutter
/** Room the grid's left grows by so the widest row name fits beside the plot (the value labels above it already take some). */
export const nameRoom = (plan) => (plan.names ? Math.max(0, Math.min(NAME_MAX, Math.max(...plan.names.map((n) => n.length * NAME_PX))) + 12 - GUTTER_PX) : 0);

/** Distance from the axis line to an X title that clears the labels and the outer rows: the labels' height, the rows, then --s2 (8px). */
export const titleGap = (axisY, y0, rows) => Math.max(0, y0 - axisY) + rows * NEST_ROW + 8;

export const nestId = (kind, level, i) => `nest-${kind}-${level}${i == null ? "" : `-${i}`}`;

/**
 * The graphic elements of the outer rows. `geo` = { x, width } the plot's left edge and width, `top` the plot's top, `axisY` the axis
 * line, `y0` the top of the first outer row. `c` = { axis, grid, label, muted, font } chart tokens.
 * Every second span of the outermost level is shaded through the plot and its rows, so the eye can tell where one group stops and the next starts
 * (the divider and the label say it too: shading is never the only cue). With `plan.names` each row also names its field in the gutter left of the plot.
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
  plan.rows[0]?.forEach((s, i) => { // behind the axis, the grid lines and the bars (z -1; they draw at 0 and 2)
    if (i % 2) out.push({ id: nestId("b", 0, i), type: "rect", silent: true, z: -1, shape: { x: geo.x + s.start * band, y: geo.top ?? geo.axisY, width: s.count * band, height: geo.y0 + rows * NEST_ROW - (geo.top ?? geo.axisY) }, style: { fill: c.grid, opacity: 0.4 } });
  });
  if (plan.names) { // the field behind each row: the outer rows, then the axis labels' own row (the innermost field)
    const gutter = Math.max(0, geo.x - 12), name = (id, label, y) => ({ id, type: "text", silent: true, x: geo.x - 8, y, style: { text: label, fill: c.muted ?? c.label, font: `600 14px ${c.font}`, textAlign: "right", textVerticalAlign: "middle", width: gutter, overflow: "truncate", ellipsis: "…" } });
    plan.names.forEach((label, k) => out.push(k === plan.names.length - 1 ? name(nestId("n", k), label, (geo.axisY + geo.y0 - NEST_GAP) / 2) : name(nestId("n", k), label, rowTop(k) + NEST_ROW / 2)));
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
        out.push({ id: nestId("d", level, i), type: "line", silent: true, shape: { x1: left, y1: geo.axisY, x2: left, y2: rowTop(level) + NEST_ROW }, style: { stroke: c.axis, lineWidth: 1 } });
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
  const named = (axis) => Boolean(plan.names) && axis.name === plan.names.join(" / "); // the automatic X title is these same field names: the rows say them, so it goes
  const dropped = (Array.isArray(option.xAxis) ? option.xAxis[0] : option.xAxis);
  const titleRoom = dropped && dropped.type === "category" && named(dropped) ? AUTO_TITLE_ROOM : 0; // and so does the room it was given under the chart
  const fix = (axis) => (axis && axis.type === "category"
    ? { ...axis, axisLabel: { ...axis.axisLabel, formatter: (_v, i) => plan.inner[i] ?? "" }, ...(axis.name && !named(axis) ? { nameGap: (axis.nameGap ?? 32) + room } : {}), ...(named(axis) ? { name: undefined } : {}) }
    : axis);
  const xAxis = Array.isArray(option.xAxis) ? option.xAxis.map((a, i) => (i === 0 ? fix(a) : a)) : fix(option.xAxis);
  return { ...option, grid: { ...option.grid, left: (option.grid?.left ?? 0) + nameRoom(plan), bottom: (option.grid?.bottom ?? 0) + room - titleRoom }, xAxis };
}

/** Draw (or move) the outer rows on a live chart. `gridBottom` is the option's reserved bottom after applyNestOption. */
export function drawNestRows(instance, plan, c, gridBottom) {
  const rect = instance.getModel().getComponent("grid", 0)?.coordinateSystem?.getRect?.();
  if (!rect) return;
  const geo = { x: rect.x, top: rect.y, width: rect.width, axisY: rect.y + rect.height, y0: instance.getHeight() - gridBottom + NEST_GAP };
  // An X title is placed from the axis line, so it moves with the labels' height (upright labels are tall): below the rows.
  instance.setOption({ graphic: { elements: nestElements(plan, geo, c) }, xAxis: { nameGap: titleGap(geo.axisY, geo.y0, plan.rows.length) } });
}
