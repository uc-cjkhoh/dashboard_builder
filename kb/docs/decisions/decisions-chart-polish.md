---
components: [src/DashboardBuilder/Features/Dashboard/label-marks-model.js, src/DashboardBuilder/Features/Dashboard/chart.js, src/DashboardBuilder/Features/Dashboard/category-nest-view.js, src/DashboardBuilder/Features/Dashboard/render-cartesian.js, src/DashboardBuilder/Features/Dashboard/shape-model.js, src/DashboardBuilder/Features/Dashboard/marks-flyout-model.js]
---
# Decisions — chart labels, axis titles and shapes

Part of the [decisions](README.md) record: one decision, edited in place when it changes.

## D178 — Labels that would overlap are hidden by default; a label wider than its bar stands upright

- **Asked for, decided:** value labels on a chart no longer pile on each other or run onto the taller bars beside them. **Supersedes** the default in [D169](decisions-marks.md): Label → **Allow labels to overlap other marks** is now **off** by default (a label that would sit on another is hidden, as in Tableau) and `format.labelOverlap` is stored only when **true**. An older file's `false` equals the new default and is dropped on import; its absent value now hides overlapping labels (the only visible change to an old file).
- **Upright labels:** on a vertical, non-stacked bar a label wider than its bar is laid out upright (reads bottom to top) over its own bar, below a bar that falls (`uprightBarLabel` in `label-marks-model.js`, an ECharts `labelLayout` function). It never sits between two taller neighbours. The decision uses the text's longer side, because ECharts lays a label out again with the rect it was last turned to. `withLabelOverlap` keeps that function's result beside `hideOverlap`.
- **Not built:** upright labels on horizontal bars, stacked segments or lines (their labels sit inside, or beside, their own mark); headroom above the tallest bar for an upright label.
- **Tests:** `tests/js/label-marks.test.mjs`, `marks-flyout-import.test.mjs`; browser: `tests/live/marks-flyouts-ui.mjs`.

## D179 — A chart titles its axes with their fields; a nested axis names each row and shades alternate groups

- **Asked for, decided:** with no X or Y title set, a cartesian chart titles the **category axis with its field name(s)** (joined with " / ") and the **value axis with its measure(s)** (up to three named, then "N measures"). A title the sheet set (Format → X title / Y title) wins. Not drawn on a dual axis (each side is named by its own measure) or on a chart under 240px tall (a dashboard tile keeps its room for the marks). The spec carries `categoryNames` and `valueName` (`axisNames` in `render-cartesian.js`).
- **Nested category axis** (two or more category fields, [D-nest](../development/backlog/category-axis-nesting.md)): each header row names its field in the gutter left of the plot (the innermost beside the axis labels), right-aligned and bold; the automatic X title is dropped (the rows say it) and its room given back. The grid's left grows to fit the widest name (up to 96px). Every **second span of the outermost row** is shaded on the axis only, from the axis line through the labels and its rows, never up into the plot (D184 narrowed it from the whole chart height) (`--chart-grid` at 40%, behind the axis and the bars); the dividers and labels still say where a group ends, so shading is never the only cue.
- **Horizontal bars:** the category title sits at the top of its axis (`start`), since that axis runs top-down. The bottom axis title's gap grew from 28 to 32px so it clears the labels.
- **Under upright labels** (the labels turned 90° because they do not fit side by side) the X title, set or automatic, goes below them and the grid grows to hold it, on the first draw and when a resize turns the labels (`titleGrow`, `X_TITLE_GAP` in `chart.js`); it used to sit across them.
- **Tests:** `tests/js/category-nest.test.mjs`, `category-nest-view.test.mjs`; browser: `tests/live/selection-card-ui.mjs`, `category-nest-ui.mjs`, `axis-ladder-ui.mjs`.

## D182 — Ratings and Geometry shape palettes; a note when members outnumber the shapes

- **Asked for, decided:** Edit shape offers two more palettes beside Default, Outline, Arrows and Weather: **Ratings** (empty, half and full star, thumbs up and down, heart) and **Geometry** (pentagon, hexagon, octagon, triangle down, kite, bow tie). Keys are unique across palettes (`star-*`, `thumb-*`, `heart`, `geo-*`). The Default palette stays ten shapes ([D172](decisions-marks.md)); a half star is its two halves drawn apart, so the fill rule cannot change it.
- **Keep categories few:** when a Shape field has more members than the ten Default shapes a note says some repeat (`shapeCountNote`).
- **Not built:** custom image shapes (the Tableau Repository / Reload Shapes equivalent: it needs uploads, size and count limits and import validation) — **asked about, deferred by the user on 2026-12-07**; and **open circles as the default point mark** — **not asked, not built**: scatter points still draw filled. Two measures with no dimension already recommend a Scatter in Show Me (`show-me-rules.js`), which is as close as the app gets to Tableau's "Shape when both innermost fields are measures"; a separate Shape mark type was not built.
- **Tests:** `tests/js/shape-model.test.mjs`.

## D183 — Show label on hover only

- **Asked for, decided:** the Label flyout's first section holds a second checkbox, **Show label on hover only**, under Show mark labels. It is the same state as Marks to Label → Highlighted (`format.labelMarks = "highlighted"`): checked sets it, unchecked sets All. It sits disabled until a label is drawn, as the rest of the card does, and is offered where Marks to Label is.
- **Code:** `marks-flyout-model.js` (`labelHover`), `dashboards.js` (`build.labelHover`). Tests: `tests/js/marks-flyout-model.test.mjs`.

## D193 — The Y axis's width is dragged on the chart

- **Asked for, decided:** on a **vertical bar / stacked / line / area / combo** the strip of tick labels left of the plot has a drag handle on its edge (the plot's left edge), the same 6px strip and accent line as the sidebar and field-pane handles (`Core/resizer.js`). Dragging it widens or narrows the strip: wider moves the plot right, narrower cuts the labels with an ellipsis. **Left axis only** — a horizontal chart's left axis is its categories, a combo's right axis and every other chart type are untouched.
- **Saved per worksheet:** `format.yAxisWidth`, a whole px **24–320**; absent = automatic (as wide as the widest label, ECharts' `containLabel`). It lives in the sheet's format, so a board widget and a story step draw it too, but only the editor has the handle. It stays off `defaultFormat()` so older files round-trip unchanged; a bad value in a file is reset and reported, never clamped (workbook.md § Format).
- **Drawn width ≠ saved width:** the saved width is fitted to the pane when drawn — at most half of it — so a narrow board cell is not left with a sliver of plot (`drawnAxisWidth`); the saved value is untouched.
- **How:** `containLabel` stays on (turning it off would also stop the bottom labels from making room for upright category names), so the strip is sized in two steps (`setAxisGutter` in `chart.js`): the labels are capped at `width − 8` (`axisLabel.width`, `overflow: "truncate"`), then the grid's left offset takes up whatever the text does not fill, measured from the plot's real rect. The drag redraws only the axis while the pointer moves and **saves once, on release** (`onCommit`); the arrow keys move it 16px and save each press, the redrawn handle taking the focus back. **Double-click** returns to automatic.
- **Not built:** a width for the right axis of a dual-axis chart, a horizontal chart's category labels, or other chart types — **asked for the left axis only on 2026-12-09**.
- **Code:** `Dashboard/axis-width-model.js` (range, which charts, `drawnAxisWidth`, `cleanAxisWidth`), `chart.js` (`setAxisGutter`, the handle in `renderChart`), `Core/resizer.js` (`onCommit`, `signal`), `render-handlers.js` (`axisWidthSpec`), `dashboards.js` (`setAxisWidth`), `workbook-model.js` (`cleanFormat`). Tests: `tests/js/axis-width-model.test.mjs`, `workbook-model.test.mjs`; browser: `tests/live/axis-width-ui.mjs`.
