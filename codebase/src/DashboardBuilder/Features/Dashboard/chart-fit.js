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
  slotMax: 112,    // a bottom slot widens for its labels up to this many px; a longer label is cut with an ellipsis
  minLabel: 34,    // the room (px) three letters and an ellipsis need: with less, the labels that overlap are thinned out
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
 *   On a bar, stacked, line, area or combo chart `rotate` is 0 (labels are never turned) and the ladder adds `per` (the slot each category
 *   gets: `minWidth` grows with it), `wrap` and `thin`; the other chart types keep a 0 / 90 `rotate`.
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
      if (ladderable(spec)) Object.assign(out, ladderOf(labels, slot, measure, false)); // the axis stops growing here: no widening
      else out.rotate = labelWidth(labels, pxOf(spec)) + 8 > slot ? 90 : 0;
    } else {
      out.minWidth = labels.length * slot + FIT.gutter;
      const room = fittedX && width > 0 ? width : Math.max(width, out.minWidth);
      const per = (room - FIT.gutter) / Math.max(labels.length, 1);
      const plan = nestable(spec) ? nestPlan(spec.categoryTuples, per, { measure }) : null; // two or more category dimensions: outer values in their own rows
      if (plan?.nest) out.nest = plan;
      const texts = plan?.nest ? plan.inner : labels;
      if (ladderable(spec)) {
        Object.assign(out, ladderOf(texts, per, measure, !fittedX)); // Fit width cannot widen the slot
        if (out.per > per) out.minWidth = Math.max(out.minWidth, labels.length * out.per + FIT.gutter); // the pane scrolls instead of squeezing the labels
      } else out.rotate = labelWidth(texts, pxOf(spec)) + 8 > per ? 90 : 0;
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

// The bottom label ladder of the cartesian family (bar, stacked, line, area, combo; not a date axis, which thins its own labels). Labels stay
// level, centred under their bar, and are never turned: one line when every label fits beside its neighbour, else two lines when every label
// can be split at a space, else the slot widens just enough for two lines (the pane scrolls sideways, up to FIT.slotMax), else two lines with
// the last cut by an ellipsis. A pane that cannot grow (Fit width) skips the widening, and when even three letters do not fit, thins out the
// labels that overlap. `measure(text)` is the label's width in px (the page's canvas), else a per-character estimate at 14px.
const estimate = (t) => t.length * FIT.axisCharPx;

/** The text split over two lines at the best word boundary, one line if it already fits `maxPx`, or null when two lines are not enough (one long word, or a third line needed). */
export function wrapLabel(text, maxPx, measure = estimate) {
  if (measure(text) <= maxPx) return text;
  const best = bestSplit(text, measure);
  return best && best.widest <= maxPx ? `${best.a}\n${best.b}` : null;
}

// The split of `text` at a space whose wider line is narrowest, or null for one word.
function bestSplit(text, measure) {
  const words = text.split(" ");
  let best = null;
  for (let k = 1; k < words.length; k++) {
    const a = words.slice(0, k).join(" "), b = words.slice(k).join(" ");
    const widest = Math.max(measure(a), measure(b));
    if (best === null || widest < best.widest) best = { a, b, widest };
  }
  return best;
}

// The longest start of `text` that fits `maxPx` with an ellipsis after it ("…" alone when not even one letter does).
function cut(text, maxPx, measure) {
  let n = text.length;
  while (n > 0 && measure(text.slice(0, n).trimEnd() + "…") > maxPx) n--;
  return n > 0 ? text.slice(0, n).trimEnd() + "…" : "…";
}

/** The text as the axis writes it in `maxPx`: on one line, on two when that fits, else the first line filled and the rest cut with an ellipsis (a single word too wide is cut on one line). */
export function fitLabel(text, maxPx, measure = estimate) {
  const wrapped = wrapLabel(text, maxPx, measure);
  if (wrapped !== null) return wrapped;
  const words = text.split(" ");
  if (measure(words[0]) > maxPx) return cut(text, maxPx, measure);
  let first = words[0], i = 1;
  while (i < words.length && measure(`${first} ${words[i]}`) <= maxPx) first += ` ${words[i++]}`;
  const rest = words.slice(i).join(" ");
  return rest ? `${first}\n${measure(rest) <= maxPx ? rest : cut(rest, maxPx, measure)}` : first;
}

/**
 * What `texts` need in `per` px a category: { wrap, slot, thin }. `slot` is the width a category takes (never under `per`; wider when the
 * labels need it and `grow` is on), `wrap` that some label goes on two lines (the last cut if it still does not fit), `thin` that the
 * labels that overlap are hidden because the room is too small for any label to read.
 */
export function labelLadder(texts, per, measure = estimate, { grow = true } = {}) {
  const avail = (s) => s - FIT.labelGap + FIT.labelSlack;
  const wide = (t) => Math.min(measure(t), FIT.labelMax); // a longer label is truncated anyway
  const one = (s) => texts.every((t) => wide(t) <= avail(s));
  if (one(per)) return { wrap: false, slot: per, thin: false };
  if (texts.every((t) => wrapLabel(t, avail(per), wide) !== null)) return { wrap: true, slot: per, thin: false };
  if (!grow) return avail(per) >= FIT.minLabel ? { wrap: true, slot: per, thin: false } : { wrap: false, slot: per, thin: true };
  const twoLines = (t) => { const b = bestSplit(t, wide); return b ? Math.min(wide(t), b.widest) : wide(t); }; // the width t needs on at most two lines
  const slot = Math.max(per, Math.min(FIT.slotMax, Math.ceil(Math.max(...texts.map(twoLines))) + FIT.labelGap));
  return { wrap: !one(slot), slot, thin: false };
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
// { rotate: 0, wrap?, thin?, per } for the bottom labels `texts` in `per` px a category: `per` is the slot they get (wider than asked when they need it and `grow`); wrap and thin only when true.
const ladderOf = (texts, per, measure, grow) => {
  const l = labelLadder(texts, per, measure ?? undefined, { grow });
  return { rotate: 0, ...(l.wrap ? { wrap: true } : {}), ...(l.thin ? { thin: true } : {}), per: l.slot };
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
