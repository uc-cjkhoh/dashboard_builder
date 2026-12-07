---
components: [src/DashboardBuilder/Features/Dashboard/category-nest.js, src/DashboardBuilder/Features/Dashboard/chart.js, src/DashboardBuilder/Features/Dashboard/chart-fit.js, src/DashboardBuilder/Features/Dashboard/date-axis.js, src/DashboardBuilder/Features/Dashboard/worksheet-render.js, src/DashboardBuilder/Features/Dashboard/result-model.js, src/DashboardBuilder/Features/Dashboard/dashboard.css]
---
# Design spec: nested category axis

Design for the worksheet chart's category axis. Not built. Backlog entry: [charts-and-formatting.md](charts-and-formatting.md). Current behaviour: [worksheet-charts.md § Category axes and sizing](../../concepts/worksheet/worksheet-charts.md).

## Build status

- Built (current behaviour in [worksheet-charts.md § Category axes and sizing](../../concepts/worksheet/worksheet-charts.md#category-axes-and-sizing)): the nested axis on vertical bar, stacked, line, area and combo charts, with the nest-or-join rule measured at 14 px, outer rows as `graphic` elements, redraw on resize, and the key tuples carried from both join sites.
- Not built: horizontal bars, a date axis as the inner level, the zoom window past 1,000 categories, the sort scope. The ladder and the 14px axis text are built for bar, stacked, line, area and combo; waterfall, histogram, box plot, heatmap, Gantt and bullet keep the 12px text and the 0 / 90° rule.

## Problem

- Every row and column dimension is flattened into one label joined with `" / "` (`worksheet-render.js`, the Colour-split path in `result-model.js`). With two dimensions, `East / Q1`, `East / Q2` repeat the outer value in every label.
- A label that does not fit its slot (28 px per category on a bottom axis) turns upright at 90° and is cut at 160 px, so long values eat the pane height.
- Tick labels render at ECharts' default 12 px, but `chart-fit.js` documents its `charPx` estimate at 14 px (`--fs-body`).

## Design in one paragraph

One header row per category dimension, the innermost nearest the plot. Each outer value is written once, centred over its span, with a hairline at each group boundary. A single row of long labels follows a fitting ladder: one line, then wrapped to two lines, then 45°. All axis text is 14 px.

## Sample

Revenue (k) by Region, then Quarter. Vertical bars, three groups of four.

```
   42    55    38    61     30    36    44    52     70    64    58    80
                                                                       ██
                                                     ██                ██
         ██          ██                              ██    ██    ██    ██
         ██          ██                       ██     ██    ██    ██    ██
   ██    ██    ██    ██           ██    ██    ██     ██    ██    ██    ██
   ██    ██    ██    ██     ██    ██    ██    ██     ██    ██    ██    ██
   ██    ██    ██    ██     ██    ██    ██    ██     ██    ██    ██    ██
   ██    ██    ██    ██     ██    ██    ██    ██     ██    ██    ██    ██
 ────────────────────────┬────────────────────────┬────────────────────────  axis line, --chart-axis
   Q1    Q2    Q3    Q4  │  Q1    Q2    Q3    Q4  │  Q1    Q2    Q3    Q4   inner row, --chart-muted
 ────────────────────────┼────────────────────────┼────────────────────────  hairline between rows
           EMEA          │          APAC          │          AMER            outer row, --chart-label
                              Region · Quarter                                xTitle (kept)
```

- Dividers run through the header rows only, never the plot.
- Outer labels are regular weight in `--chart-label`; inner labels are `--chart-muted`; the axis title keeps its 600 weight.
- Grouping is carried by position, divider and text. No colour coding (golden rule 9).
- No field-name header row: the shelf pills already show the nesting order (design rule 6).
- Today the same chart draws twelve upright labels (`EMEA / Q1` … `AMER / Q4`).

## Rows and height

- Each outer row costs one 14 px line plus `--s2` (8 px), about 22 px.
- `rotatedLabelCap` (40 % of the pane, 48 px floor) applies to the innermost row only. The whole axis is capped at about 50 % of the pane.
- At most 3 rows are drawn. With four or more dimensions the two outermost merge into one row joined with `" / "`.
- Only the innermost row ever rotates. Outer rows stay horizontal.

```
 ◂── pane scrolls horizontally ──▸
  ▂▅▇▃▂▅▇▃▂▅▇▃▂▅▇▃▂▅▇▃▂▅▇▃▂▅ …
 ──────────────────────┬──────────────────────
  ╱  ╱  ╱  ╱  ╱  ╱ …  │  ╱  ╱  ╱  ╱  ╱  ╱ …    innermost only: Jan … Dec at 45°
 ──────────────────────┼──────────────────────
         France        │         Spain           middle row, horizontal
 ──────────────────────┴──────────────────────
                      EMEA                       outer row, horizontal
```

## One dimension, long values: the ladder

```
RUNG 1  fits on one line: stay horizontal
   ▆     ▃     ▇     ▄
 ───────────────────────
   Alpha Beta  Gamma Delta

RUNG 2  multi-word and too wide: wrap to 2 lines, never 3 (needs slot of about 48 px)
   ▆       ▃       ▇       ▄
 ───────────────────────────────
   North   South   East    West
   Region  Region  Region  Region

RUNG 3  still too wide: 45°, right-aligned to its tick, ellipsis at the cap
        ▆   ▃   ▇   ▄   ▅   ▂
 ──────────────────────────────────
     ╲ Enterprise Cust…
       ╲ …                                full name in the tooltip
```

- **45°, never 90°.** A 45° label uses about 71 % of the height of an upright one and reads far more easily. At 14 px it needs about 20 px of width, which fits the 28 px minimum slot.
- The wrap rule uses measured text width, not `charPx`.
- The 160 px label cap stays; at 45° it uses about 113 px of height.

## Horizontal bars

Categories sit on the left axis (`chart-fit.js` `categoryAxes`). The same nesting turned sideways: the outer value in the leftmost column, centred on its span, text horizontal.

```
 ┌────────┬────────┬──────────────────────────
 │        │ Q1     │ ████████████
 │  East  │ Q2     │ ██████████
 │        │ Q3     │ ███████
 ├────────┼────────┼──────────────────────────
 │  West  │ Q1     │ █████████
 │        │ Q2     │ ████
 └────────┴────────┴──────────────────────────
  outer     inner         plot
```

- Rows are 24 px tall, so a 14 px line fits even in a one-category group.
- The outer column is as wide as its longest label, capped at about 120 px, then cut with an ellipsis. Inner labels keep the existing 200 px cut.

## Sort scope

Spans only read as groups when each outer value is one contiguous run. With two or more category dimensions the sort offers a scope, a choice of **Within group** or **Across all**.

Sample: Revenue by Region, then Product, sorted by revenue descending (APAC: Pens 60, Pads 40, Ink 10; EMEA: Ink 50, Pens 30, Pads 20).

```
WITHIN GROUP (default): groups ordered by their total (APAC 110, EMEA 100), members sorted inside each
  Pens   Pads    Ink  │  Ink   Pens   Pads
 ─────────────────────┼─────────────────────
         APAC         │        EMEA

ACROSS ALL: one global sort, a span per contiguous run, the outer label repeated
  Pens  │  Ink  │ Pads  │ Pens   Pads  │  Ink
 ───────┼───────┼───────┼──────────────┼───────
  APAC  │ EMEA  │ APAC  │     EMEA     │ APAC
```

- **Within group** is the default whenever the axis has two or more category dimensions.
- **Across all** keeps the global order and draws one span per run, so the repetition returns; it is the choice when the global ranking is the point.
- With one category dimension there is no scope choice.

## Many one-member groups

A one-member group is one slot wide (28 px), which holds about three characters at 14 px, so most outer labels would not fit. The rule: **nest only when at least half the outer labels fit their span in full; otherwise draw joined labels on the ladder.**

Sample: Revenue by Region, then Country, where EMEA has three countries and four regions have one each. Only one outer label (EMEA) fits, so the axis is not nested and every label is the joined `Region / Country` string.

```
  ██
  ██  ██
  ██  ██  ██                    (bars as in the Region and Country sample)
 ────────────────────────────
  ╱   ╱   ╱   ╱   ╱   ╱   ╱     "EMEA / France" … "MEA / UAE" at 45°, about 70 px tall
  ╱   ╱   ╱   ╱   ╱   ╱   ╱
  ╱   ╱   ╱   ╱   ╱   ╱   ╱
```

- A joined label reads in full and is never a stub; it repeats the outer value and costs about 40 px more height than a nested axis.
- The Region and Quarter sample above (four members per group) fits every outer label in full, so it nests.
- The test runs on the drawn categories, so it re-evaluates when a filter or Top-N changes the group sizes.
- Rejected: a first letter and an ellipsis for a narrow span (APAC and AMER both read "A…", and the tooltip is the only way to read the rest); and widening every slot to fit the outer labels (the chart grows about 70 % and conflicts with Fit width and Entire view).

## Edge cases

| Case | Rule |
|---|---|
| An outer label wider than its span (when at least half fit) | Horizontal text with an ellipsis cut to the span width; the full value is in the tooltip |
| Fewer than half the outer labels fit their span | No nesting: joined labels on the ladder ([Many one-member groups](#many-one-member-groups)) |
| Null key | Shows as `—`, as today, in its own span |
| Date dimension innermost | Keeps its existing thin-out (`dateLabels`); thinning never touches the outer rows |
| Zoom (past 1,000 categories) | Outer spans clip to the visible window; the label centres in the visible part |
| Fit modes | Fit width and Entire view never drop an inner label; outer rows follow the same slot width |
| Print | Same layout at the fixed 1000 × 560 px canvas |

A value is never only in a tooltip ([D121](../../decisions/decisions-marks.md#d121--tooltip-behaviour-show-tooltips-command-buttons-and-responsive-or-on-hover)): a span never goes blank, so a cut label keeps its leading characters and an ellipsis.

## Build notes

- ECharts has no multi-level category axis. Stacked `xAxis` entries divide the width evenly per outer value, which is right only when every group has the same size. Draw the outer rows with `graphic` elements. Verified in a browser with the bundled ECharts 5.5.1: span edges land on the band edges for uneven groups, and redrawing on the `datazoom` event and after `resize()` keeps them aligned. Position from `convertToPixel`, or add the grid's left offset to the axis extent (the extent is relative to the grid, not the chart). Reserve the header rows with an explicit `grid.bottom` and `containLabel: false`, so the rows' y is known.
- Labels come from the key tuples, not the joined string. Both join sites change: `worksheet-render.js` (the main path) and `result-model.js` (the Colour-split path).
- Rotation and width are applied in two places, the initial `setOption` and the resize observer in `chart.js`. Update both, or labels go stale after a resize.
- Set the axis font to 14 px (`--fs-body`) and recalibrate `FIT.charPx` (7 to about 7.5) and the per-category slot in `chart-fit.js`.
- The sort scope needs the sort control and the plan's order logic; where the control lives was not checked.
- Update [worksheet-charts.md § Category axes and sizing](../../concepts/worksheet/worksheet-charts.md) and delete this file and its backlog entry when built.

## Open questions

- Where the Within group / Across all choice sits in the sort UI, and whether Within group is the right default.
