---
components: [src/DashboardBuilder/Features/Core/live.js, src/DashboardBuilder/Features/Core/store.js, src/DashboardBuilder/Features/Dashboard/dashboards.js]
---
# Decisions — live apply in the Marks flyouts

Lookup: [README.md](README.md). The rest of the Marks card: [decisions-marks.md](decisions-marks.md). Edit an entry in place when it changes.

## D174 — Marks controls apply live while dragged or typed in

- **Asked for:** every setting in a mark or its flyout shows on the chart at once, not when the mouse is released or typing stops. Amends the "commits on release" of [D157](decisions-marks.md#d157--opacity-steps-by-1--and-border-thickness-by-05-px) and [D160](decisions-marks.md#d160--the-size-meter-sizes-the-elements-of-every-chart-type-that-has-any) for the progress bars.
- **Chosen:** a tick of a drag (`input` on Opacity, Border thickness, Marker size) or of typing (Colour from / to / centre, Edit Sizes values, Label text, Label font size) runs the control's own commit with `isLive()` true. `updateSheet` emits `worksheet:changed` with `live: true`; the worksheet view then redraws the chart and leaves the open flyout alone. Ticks are coalesced to one per animation frame. The release (`change`) cancels the pending frame and commits for real, which rebuilds the flyout and returns focus as before.
- **Why not rebuild per tick:** a rebuild replaces the slider or input under the pointer, so the drag or the caret is lost after one tick.
- **Only presentation-only settings:** the plan sent to the server reads only `topN` and `approximate` from `format`, so these settings redraw from the result cache (no query, no `Loading…`). A setting that reaches the plan must stay release-only.
- **Half-typed values:** a number that does not parse or pass its check is skipped silently while typing; the release refuses it with the usual message and puts the value from before the edit back, in the field **and on the chart** (a refused release commits that value for real whenever a tick had applied something in between, so the chart never keeps a half-typed intermediate).
- **Left as they were, on purpose:** the dialogs (member colours, palettes, Edit shapes, Label text editor) stage a draft and apply on OK or Save, so Cancel stays a cancel. The Tooltip text keeps its 400 ms commit ([D173](decisions-marks.md#d173--the-edit-tooltip-editor-moves-into-the-tooltip-flyout-and-commits-live)): a rebuild per keystroke is heavier than it is useful there. Selects, checkboxes, swatches and tiles already apply on pick.
- **Code:** `Core/live.js` (`isLive`, `liveFrames`), `Core/store.js` (`updateSheet(id, sheet, { live })`), `dashboards.js` (`fmtMeter`, `fmtNumber` with `{ live: true }`, `liveRefuse`, `labelTextControl`, `labelFontControl`, the `worksheet:changed` listener). Tests: `tests/js/live.test.mjs` (coalescing, cancel, `isLive` reset); browser: `tests/live/marks-live-ui.mjs` (Opacity and Border thickness follow `input` events, the slider stays the same node, no query and no Loading…, ticks coalesce). Not covered in a browser: the refused-release restore of a typed number.
