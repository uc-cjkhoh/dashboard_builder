// Dashboard/axis-width-model.js — the Y-axis width a chart can be dragged to (D193): the strip of tick labels left of the plot,
// by default as wide as the widest label (ECharts' containLabel). Pure — unit-tested under tests/js/.
//
// `format.yAxisWidth` is a whole px between AXIS_WIDTH.min and AXIS_WIDTH.max; absent = automatic. It applies to the left value
// axis of a vertical bar / stacked / line / area / combo (a horizontal chart's left axis is its categories — not covered).

export const AXIS_WIDTH = { min: 24, max: 320 };
/** What the drag handle moves per arrow key (matches the sidebar and field-pane resizers). */
export const AXIS_WIDTH_STEP = 16;
export const AXIS_WIDTH_TYPES = new Set(["bar", "stacked", "line", "area", "combo"]);
const LABEL_MARGIN = 8; // ECharts' gap between the axis line and its labels

/** True where the left axis is a value axis a width can be set on: a vertical (or combo) chart of a cartesian type. */
export const hasAxisWidth = (type, orientation) => AXIS_WIDTH_TYPES.has(type) && (type === "combo" || orientation !== "horizontal");

/** A usable saved width (a whole px within range) or null. Never clamps: out of range is "not set". */
export function axisWidthOf(format) {
  const w = format?.yAxisWidth;
  return Number.isInteger(w) && w >= AXIS_WIDTH.min && w <= AXIS_WIDTH.max ? w : null;
}

/** The widest the axis may be in a pane `paneWidth` px wide: half of it, within the saved range (a board cell can be narrower than the editor). */
export const maxAxisWidth = (paneWidth) => Math.max(AXIS_WIDTH.min, Math.min(AXIS_WIDTH.max, Math.floor((Number.isFinite(paneWidth) ? paneWidth : 0) / 2)));

/** The width to draw: the saved one fitted to the pane (display only — the saved value is untouched), or null for automatic. */
export function drawnAxisWidth(format, paneWidth) {
  const w = axisWidthOf(format);
  return w === null ? null : Math.min(w, maxAxisWidth(paneWidth));
}

/** The longest a tick label may be (px) in an axis `width` px wide: the label gap comes out of the width. */
export const labelCap = (width) => Math.max(8, Math.round(width) - LABEL_MARGIN);

/**
 * Validate a width read from a saved file. Returns { value } (a good width, or undefined for absent) or { issue } for a bad one —
 * the caller resets it (never clamps).
 */
export function cleanAxisWidth(v) {
  if (v === undefined || v === null) return { value: undefined };
  if (Number.isInteger(v) && v >= AXIS_WIDTH.min && v <= AXIS_WIDTH.max) return { value: v };
  return { issue: `Y-axis width must be a whole number from ${AXIS_WIDTH.min} to ${AXIS_WIDTH.max} px` };
}
