// How much room a chart's category axes need so every category stays visible and labelled. When the
// chart pane is smaller, the chart keeps this size and the pane scrolls (it never drops categories or
// skips their labels). Pure: unit-tested in tests/js/chart-fit.test.mjs.

import { shortDateLabels } from "./date-axis.js";
import { nestPlan } from "./category-nest.js";

export const FIT = {
  slot: 28,        // px per category along a horizontal (bottom) axis
  rowSlot: 24,     // px per category along a vertical (left) axis
  barPx: 12,       // extra px per grouped bar in one category
  gutter: 96,      // value-axis labels, padding, legend slack
  labelMax: 160,   // a turned bottom label is truncated to this length (tooltips show the full name)
  sideMax: 200,    // a left-axis label is truncated to this width
  charPx: 7,       // rough glyph width of an axis label drawn at ECharts' 12px default (waterfall, histogram, box plot, heatmap)
  axisCharPx: 7.5, // the same at --fs-body (14px): the cartesian family's category and value axes
  labelGap: 8,     // px kept clear between two neighbouring bottom labels
  labelSlack: 2,   // a label this much wider than its room still counts as fitting (the gap absorbs it): a fraction of a pixel never widens the slot
  tickPx: 32,      // px of plot height one value-axis tick (label) needs: a short chart gets fewer ticks, not touching labels
  lineH: 18,       // px a label line takes: an upright (90°) bottom label is this thick, so a slot with less room than this thins out the labels that overlap
  maxSlots: 1000,  // past this many categories the axis zooms (a slider window) instead of scrolling
  canvasMarks: 1500, // past this many marks the chart draws on canvas (SVG slows down with many nodes)
};

/** px one category needs: room for each grouped bar, never less than the base slot. */
export function slotFor(base, bars = 1) {
  return Math.max(base, bars > 1 ? bars * FIT.barPx + 8 : 0);
}

/**
 * The size a chart's category axes need. Returns { minWidth, minHeight, rotate, zoom, window }:
 * minWidth/minHeight 0 = no minimum (the chart fills the pane); `rotate` (0 or 90) for the bottom axis
 * labels: turned upright when they can't sit side by side at `width` (upright never overhangs the
 * pane's left edge, as a 45° label would). Past FIT.maxSlots categories an axis doesn't grow: `zoom`
 * ("x" bottom, "y" left, "xy") asks for a slider showing `window` (bottom) / `windowY` (left) categories.
 * @param spec the renderChart spec; with `categoryTuples` (the formatted keys per category) and room for the outer values,
 *   `nest` is the plan (category-nest.js) for the outer header rows, and the bottom labels are judged on the inner labels.
 *   On a bar, stacked, line, area or combo chart the ladder judges the labels on one line: `rotate` is 0 when each fits beside its neighbour,
 *   else 90 (turned upright, never cut or wrapped); `per` is the slot each category gets, and `thin` that even upright labels would touch
 *   (the ones that overlap are hidden). The other chart types keep the same 0 / 90 `rotate`.
 * @param width the pane's current inner width, px
 * @param height the pane's current inner height, px
 * @param measure (text) → px at the axis font, so outer values are fitted by their real width (else a per-character estimate)
 * @param fittedX Fit width / Entire view: the categories share the pane's width, so `rotate` is judged
 *   against that width (not the slot-per-category minimum the pane would otherwise grow to)
 */
export function chartFit(spec, width = 0, height = 0, fittedX = false, measure = null) {
  const none = { minWidth: 0, minHeight: 0, rotate: 0, zoom: null, window: 0, windowY: 0 };
  const axes = categoryAxes(spec);
  if (!axes) return none;
  const out = { ...none };
  if (axes.bottom) {
    const { labels, bars } = axes.bottom;
    const slot = slotFor(FIT.slot, bars);
    if (labels.length > FIT.maxSlots) {
      out.zoom = "x";
      out.window = Math.max(1, Math.floor((width - FIT.gutter) / slot));
      if (ladderable(spec)) Object.assign(out, ladderOf(labels, slot, measure));
      else out.rotate = labelWidth(labels, pxOf(spec)) + 8 > slot ? 90 : 0;
    } else {
      out.minWidth = labels.length * slot + FIT.gutter;
      const room = fittedX && width > 0 ? width : Math.max(width, out.minWidth);
      const per = (room - FIT.gutter) / Math.max(labels.length, 1);
      const plan = nestable(spec) ? nestPlan(spec.categoryTuples, per, { measure, names: spec.categoryNames }) : null; // two or more category dimensions: outer values in their own rows
      if (plan?.nest) out.nest = plan;
      const texts = plan?.nest ? plan.inner : labels;
      if (ladderable(spec)) Object.assign(out, ladderOf(texts, per, measure));
      else out.rotate = labelWidth(texts, pxOf(spec)) + 8 > per ? 90 : 0;
    }
  }
  if (axes.left) {
    const { labels, bars } = axes.left;
    const slot = slotFor(FIT.rowSlot, bars);
    if (labels.length > FIT.maxSlots) {
      out.zoom = out.zoom ? "xy" : "y";
      out.windowY = Math.max(1, Math.floor((height - FIT.gutter) / slot));
    }
    else out.minHeight = labels.length * slot + FIT.gutter;
  }
  return out;
}

/** How many ticks a vertical value axis asks ECharts for in a plot `height` px tall: one per FIT.tickPx, between 2 and ECharts' default 5 (a tall chart is unchanged). 0 / unknown = the default. */
export function valueSplitNumber(height) {
  if (!(height > 0)) return 5;
  return Math.min(5, Math.max(2, Math.floor(height / FIT.tickPx)));
}

// The bottom labels of the cartesian family (bar, stacked, line, area, combo; not a date axis, which thins its own labels). A label that fits on one
// line beside its neighbour stays level, centred under its bar; any that does not turns the whole axis upright (90°), so no label is wrapped,
// widened for or cut short. An upright label needs only a line's height per category, so only a slot narrower than that (Fit width with many
// categories) thins out the labels that overlap. `measure(text)` is the label's width in px (the page's canvas), else a per-character estimate at 14px.
const estimate = (t) => t.length * FIT.axisCharPx;

/**
 * What `texts` need in `per` px a category: { rotate, slot, thin }. `rotate` is 0 when every label fits on one line (FIT.labelGap clear of its
 * neighbour, FIT.labelSlack of tolerance), else 90. `slot` is `per`. `thin` is set when the room is under one label line, so the labels that overlap are hidden.
 */
export function labelLadder(texts, per, measure = estimate) {
  const avail = per - FIT.labelGap + FIT.labelSlack;
  const level = texts.every((t) => Math.min(measure(t), FIT.labelMax) <= avail); // a longer label is truncated anyway
  return { rotate: level ? 0 : 90, slot: per, thin: !level && avail < FIT.lineH };
}

/** The longest an upright bottom label of the cartesian ladder may be in a pane `height` px tall: up to half of it (the plot keeps the rest), within 48..labelMax. 0 = height unknown. */
export function uprightLabelCap(height = 0) {
  if (!(height > 0)) return FIT.labelMax;
  return Math.max(48, Math.min(FIT.labelMax, Math.round(height * 0.5)));
}

/** The longest an upright (rotated) bottom label may be in a pane `height` px tall: about 40% of it (an ellipsis follows; the tooltip has the full text), within 48..labelMax. 0 = height unknown. */
export function rotatedLabelCap(height = 0) {
  if (!(height > 0)) return FIT.labelMax;
  return Math.max(48, Math.min(FIT.labelMax, Math.round(height * 0.4)));
}

/** Does this Format → Fit mode fit the width (so the bottom axis shares the pane's width)? */
export const fitsWidth = (mode) => mode === "width" || mode === "entire";

/** Fit (Format → Fit): "standard" keeps a slot per category (the pane scrolls); "width" / "height" /
 * "entire" fit that direction (or both) to the pane instead — categories share the room. Bottom labels
 * keep to the same upright / level rule and are never dropped (only a date axis thins out, see
 * date-axis.js); a left category axis's labels may thin out. Returns the adjusted fit plus which axes were fitted. */
export function applyFitMode(fit, mode) {
  const w = fitsWidth(mode), h = mode === "height" || mode === "entire";
  const out = { ...fit, fittedX: w, fittedY: h };
  if (w) { out.minWidth = 0; if (out.zoom === "x") out.zoom = null; if (out.zoom === "xy") out.zoom = "y"; }
  if (h) { out.minHeight = 0; if (out.zoom === "y") out.zoom = null; if (out.zoom === "xy") out.zoom = "x"; }
  return out;
}

/** How many marks a spec draws (categories × series, cells, points) — picks the renderer. */
export function markCount(spec) {
  const t = spec?.type;
  if (t === "heatmap") return spec.cells?.length ?? 0;
  if (t === "scatterShapes") return (spec.groups ?? []).reduce((n, g) => n + (g.points?.length ?? 0), 0);
  if (t === "histogram") return spec.bins?.length ?? 0;
  if (t === "boxplot") return spec.boxes?.length ?? 0;
  if (t === "treemap") return spec.tree?.length ?? 0;
  if (t === "sankey") return spec.links?.length ?? 0;
  if (t === "gauge") return 1;
  if (t === "bullet") return (spec.categories?.length ?? 0) * 5;
  if (t === "gantt") return spec.categories?.length ?? 0;
  if (t === "multiples") return (spec.panels ?? []).reduce((n, p) => n + p.series.reduce((m, s) => m + s.length, 0), 0);
  return (spec?.categories?.length ?? 0) * Math.max(1, spec?.series?.length ?? 1);
}

const CARTESIAN = new Set(["bar", "stacked", "line", "area", "combo"]);
// The cartesian family draws its axis text at 14px; the rest keep ECharts' 12px default.
const pxOf = (spec) => (CARTESIAN.has(spec?.type) ? FIT.axisCharPx : FIT.charPx);
// Takes the label ladder: the family above without a date axis (a date axis thins its own labels).
export const ladderable = (spec) => CARTESIAN.has(spec?.type) && spec.dateLabels === undefined;
// { rotate, thin?, per } for the bottom labels `texts` in `per` px a category; thin only when true.
const ladderOf = (texts, per, measure) => {
  const l = labelLadder(texts, per, measure ?? undefined);
  return { rotate: l.rotate, ...(l.thin ? { thin: true } : {}), per: l.slot };
};

// A spec whose bottom category axis may draw nested header rows: key tuples that line up with the categories, a vertical
// cartesian chart, and no date axis (a date axis keeps its own thinned labels).
function nestable(spec) {
  const t = spec?.type;
  return Array.isArray(spec?.categoryTuples) && spec.categoryTuples.length === (spec.categories?.length ?? -1)
    && (t === "bar" || t === "stacked" || t === "line" || t === "area" || t === "combo")
    && !(spec.orientation === "horizontal" && t !== "combo") && spec.dateLabels === undefined;
}

// The category axes a spec draws, by physical side, or null for charts without one.
function categoryAxes(spec) {
  const t = spec?.type;
  if (t === "pie" || t === "donut" || t === "treemap" || t === "scatter" || t === "square"
    || t === "circle" || t === "scatterShapes" || t === "funnel" || t === "gauge" || t === "sankey" || t === "multiples") return null;
  if (t === "waterfall") return { bottom: { labels: [...(spec.categories ?? []), "Total"].map((l) => String(l ?? "—")), bars: 1 } };
  if (t === "bullet") return { left: { labels: (spec.categories ?? []).map((l) => String(l ?? "—")), bars: 2 } };
  if (t === "gantt") return { left: { labels: (spec.categories ?? []).map((l) => String(l ?? "—")), bars: 1 } };
  if (t === "heatmap") return { bottom: { labels: spec.xCats ?? [], bars: 1 }, left: { labels: spec.yCats ?? [], bars: 1 } };
  if (t === "histogram") return { bottom: { labels: (spec.bins ?? []).map(() => "00.0K–00.0K"), bars: 1 } };
  if (t === "boxplot") return { bottom: { labels: (spec.boxes ?? []).map((b) => String(b.label ?? "—")), bars: 1 } };
  let labels = (spec.categories ?? []).map((l) => String(l ?? "—"));
  if (spec.dateLabels !== undefined) labels = shortDateLabels(labels).texts; // a date axis draws its shortened labels
  const grouped = t === "bar" || t === "combo" ? (t === "combo" ? 1 : (spec.series?.length ?? 1)) : 1;
  const horizontal = spec.orientation === "horizontal" && t !== "combo";
  return horizontal ? { left: { labels, bars: grouped } } : { bottom: { labels, bars: grouped } };
}

// Estimated px of the longest label, capped where it would be truncated anyway.
function labelWidth(labels, px = FIT.charPx) {
  let n = 0;
  for (const l of labels) n = Math.max(n, l.length);
  return Math.min(n * px, FIT.labelMax);
}
