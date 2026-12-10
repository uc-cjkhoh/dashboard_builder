import { api } from "../Core/api.js";
import { icon, PATHS } from "../Core/icons.js";
import { wireMenu, wireContextMenu, openContextMenu } from "../Core/menu.js";
import { sameRef, choicesOf, switchField, removeChoice as removeChoiceFrom } from "./field-choices.js";
import { defaultShelf, placesOnDblClick } from "./placement-model.js";
import { fieldPillOptions, filterPillOptions, filterSummary, markGrid } from "./pill-options.js";
import { markExcludeWords } from "./mark-exclude.js";
import { visibleTools } from "./toolbar-rules.js";
import { roleOf, STAT_SINGLE_TABLE, showMeOptions, dimsFor } from "./show-me-rules.js";
import { toggle, makeButton, toast, fieldError, confirmDestructive, copyText, openDialog, closeDialog } from "../Core/ui.js";
import { isLive, liveFrames } from "../Core/live.js";
import { LIMITS, filterValue, number, percent, percentLabel, isFraction, PERCENT_MESSAGE, DEFAULT_PERCENTILE } from "../Core/validate.js";
import { aggsFor, checkAdd, checkFilter, viewCounts, withCategories, opsFor, OP_LABELS, isRanking, CONDITION_CMPS } from "./filter-rules.js";
import { QUICK_LABELS, canShow, modesFor, defaultMode, quickMode, modePatch, singlePatch, wildcardPatch, rangePatch, stateSig } from "./quick-filter-model.js";
import { tabsFor, tabOf, switchTab, applyPatch, CMP_SYMBOLS, OP_WORDS, DATE_OP_WORDS, DATE_PARTS } from "./filter-tabs.js";
import { axisWidthOf } from "./axis-width-model.js";
import { freshSheet, entities, relationships, activeWorksheet, isWorksheetActive, updateSheet, bus, defaultFormat, defaultMarks, sharedFilters, metaOf, nameOf, setFieldMeta, emptySheet, parameters, updateParameter, hierarchies, palettes, setPalettes, calculations, worksheets, addCalculation, removeCalculation, renameTab } from "../Core/store.js";
import { checkValue, paramTypeFor } from "../Core/parameters-model.js";
import { exportChart, hasChartInstance, sizeChart, focusSeries } from "./chart.js";
import { createWorksheetView, periodNotice } from "./worksheet-view.js";
import { CACHE_NOTE } from "./notices.js";
import { HAVING_OPS, checkHaving, havingBadge, havingSentence, sliderBounds, sliderStep, sliderValues, sliderKey } from "./having-model.js";
import { dateTimeIn, offsetLabel } from "../Core/timezone.js";
import { fieldCopies } from "./field-copy-model.js";
import { el, hint, iconSpan } from "./render-dom.js";
import { updatedText, calcDefinitionLines } from "./data-notes.js";
import { ANALYTICS_TYPES, CLICK_TYPES, chartOrientation, sameField, statusText, captionText } from "./result-model.js";
import { makeCategoryFormatter } from "../Core/format.js";
import { createResultCache } from "./query-runner.js";
import { CHART_TYPES, chartIcon, chartLabel, sortSummary } from "./viewbar-model.js";
import { enter, MOTION } from "../Core/motion.js";
import { wireResizer } from "../Core/resizer.js";
import { wireEdgeResize, heightStore } from "../Core/edge-resize.js";
import { REL_KINDS, REL_UNITS, REL_MAX, parseRelative, relativeValue } from "./period-model.js";
import { PRESET_CHOICES, COMPARE_CHOICES, COMPARE_TYPES, newPeriod, resolveRange, compareRange, rangeLabel, withLatest, refreshedLatest, anchorLabel } from "./period-model.js";
import { newFilter, caseMiss, caseMissText, conflictFor } from "./filter-hints.js";
import { memberMode, memberValues, isTicked, withTicked, isAll, matchesSearch, tickPatch, selectionFilters } from "./filter-members.js";
import { snapshot, changed, restore, reset as resetFilter, parseCustomList, customListText, summaryRows } from "./filter-dialog-model.js";
import { makeSelection, excludable, selectionList, toggleMark, isOnlyMark, selectionSummary, keepProblem, SELECTION_MARKS_MAX } from "./selection-model.js";
import { CF_MODE_CHOICES, CF_SCALE_CHOICES, CF_OP_CHOICES, CF_TONE_CHOICES, CF_MAX_RULES, measureKey, emptyRule, newRule, nextConditional, totalsGate, totalsDrawn, totalCombinable, TOTALS_NOTE } from "./conditional-model.js";
import { templateError, buildActionUrl, applyParamAction, MAX_LABEL, MAX_TEMPLATE } from "./action-model.js";
import { DATE_PART_CHOICES, stepPart } from "./date-parts.js";
import { CALC_CHOICES, ALONG_CHOICES, WINDOW_CHOICES, RANK_ORDERS, RANK_TIES, isCalc, calcName } from "./table-calc.js";
import { checkTooltipText } from "./tooltip-model.js";
import { createTooltipEditor } from "./tooltip-editor.js";
import { checkTooltipStyle } from "./tooltip-style.js";
import { checkTooltipFormats } from "./tooltip-formats.js";
import { fieldColorKey } from "./colour-model.js";
import { SHAPE_BINS_MIN, SHAPE_BINS_MAX, shapeBinsOf, cleanShapeBins } from "./shape-model.js";
import { openShapeDialog } from "./shape-dialog.js";
import { applyToggle, applyAll, allMessage, MAX_COLLAPSED } from "./collapse-model.js";
import { LINE_STYLE_CHOICES, linesTakeStyle } from "./line-style-model.js";
import { wireLineControls, lineKeysFor } from "./line-controls.js";
import { buttonGate, buttonNote, gateInputs } from "./tooltip-behaviour-model.js";
import { flyoutSections } from "./marks-flyout-model.js";
import { sizeMeterLabel, sizeMeterStops } from "./element-size-model.js";
import { HEATMAP_SHAPE_CHOICES } from "./heatmap-model.js";
import { GANTT_LENGTH_CHOICES } from "./gantt-model.js";
import { SECONDARY_CHOICES, dualAxisAllowed, dualAxisOn } from "./axis-sync-model.js";
import { RAMP_CHOICES, SCALE_CHOICES, DIV_PAIR_CHOICES, colourCentreError, colourRangeError, STEP_CHOICES } from "./colour-scale-model.js";
import { FONT_CHOICES } from "./font-model.js";
import { BACKGROUND_CHOICES } from "./background-model.js";
import { TABLE_ALIGN_CHOICES, TABLE_DENSITY_CHOICES, TABLE_SHADE_CHOICES } from "./table-style-model.js";
import { COL_ALIGN_CHOICES, tableColumnList, setTableColumn, columnLook, columnWidthError } from "./table-columns-model.js";
import { sizeChannel, shapeChannel } from "./mark-channel-model.js";
import { colourFlyoutGroups, colourScaleShown } from "./colour-flyout-model.js";
import { openLabelTextDialog } from "./label-text-dialog.js";
import { LABEL_FONT_GROUPS, LABEL_FONT_AUTO_SIZE, LABEL_ALIGN_CHOICES, labelTextOf, cleanLabelText, labelFontOf, cleanLabelFont, labelAlignOf, cleanLabelAlign } from "./label-appearance-model.js";
import { LABEL_TILE_ORDER, LABEL_TYPES, LABEL_MARK_CHOICES, LABEL_POSITION_CHOICES, labelContext, labelModesFor, labelMarksOf, effectiveLabelMode, cleanLabelMarks, labelPositionsFor, labelPositionOf, cleanLabelPosition, labelOverlapOf, cleanLabelOverlap } from "./label-marks-model.js";
import { PAGE_SPEEDS, pageSpeedOf, pageIntervalMs, cleanPageSpeed } from "./pages-speed-model.js";
import { MARK_BORDER_STOPS, borderWidthOf, storedBorder, MARKER_SHAPE_CHOICES, MARK_BORDER_COLOUR_CHOICES, MARKER_SIZE_AUTO } from "./mark-style-model.js";
import { OPACITY_STOPS, cleanMarkOpacity } from "./mark-opacity-model.js";
import { addColourField, MULTI_COLOUR_TYPES } from "./colour-fields-model.js";
import { SIZE_SCALE_TYPES, ZERO_BASED_TYPES, sizeScaleOf, sizeRangeError, cleanSizeScale, VARY_CHOICES, sizeVary, sizeVaryError, sizeEndsEdit, setSizeVary } from "./size-scale-model.js";
import { targetChoices, effectiveTargetMeasure } from "./bullet-model.js";
import { sourceOfTable, wireSource, distinctPlan, distinctPlanSql, distinctMembers, customSqlOf, sqlWire } from "../Core/source-model.js";
import { heldOutCards } from "../Relations/relation-rules.js";
import { keyOf, SCATTER_TYPES, DISAGGREGATE_TYPES, isDisaggregated, COLOR_USES, isSizeDimension, isShapeDimension, shapeMeasureOf, colorMode, isDrillActive, drillActiveDim, planDims, planMeasures, tableMeasures, exportPlan, sortTargets as planSortTargets, measureName as planMeasureName, buildPlan as planQuery, periodFilters as planPeriodFilters, calcContext, appliedShared as planAppliedShared, withParams, toServerFilter, isDateOnlyType } from "./sheet-plan.js";
import { isMissingPill, missingIn, missingMessage } from "./missing-columns.js";
import { catalogFromEntities } from "../Calc/calc-resolve.js";
import { newCalcFilter, isCalcPill, makeCalcPill, refusal, syncCalcPills, pillSlots, clearCalcPills, clearFilterCalc, usesCalc, CALC_AGGS } from "../Calc/calc-pill.js";
import { openCalcDialog } from "../Calc/calc-dialog.js";
import { openParametersDialog } from "../Workbook/parameters-dialog.js";
import { openGroupDialog } from "../Calc/group-dialog.js";
import { openSplitDialog } from "../Calc/split-dialog.js";
import { openCleanDialog } from "../Calc/clean-dialog.js";
import { cleanOps } from "../Calc/clean-model.js";
import { groupCategoryProblem, groupKind } from "../Calc/group-model.js";
import { openMemberLabelsDialog } from "./member-labels-dialog.js";
import { openMemberColoursDialog } from "./member-colours-dialog.js";
import { openRowsDialog } from "../Rows/rows-dialog.js";
import { buildRowsRequest, firstMeasureTable, viewDataTitle } from "../Rows/rows-model.js";
import { evaluationInput } from "../Calc/eval-order.js";
import { explainControl } from "../Calc/explain-popover.js";
import { paneState, deleteCalcPlan, roleChoice, setRoleChoice } from "../Calc/calc-pane-model.js";
import { checkName } from "../Calc/calc-workbook.js";
import { calcParamNames } from "../Calc/calc-params.js";
import { calcProblem, filterCalcProblem, topByRef, topByKey, aggWord } from "../Calc/calc-plan.js";
import { REF_CHOICES, TREND_CHOICES, FORECAST_CHOICES, BAND_CHOICES, bandChoice, bandFromChoice, percentileError, defaultAnalytics, itemsFor, itemActive, addItem, removeItem } from "./analytics-model.js";
import { castChoices, castLabel, effectiveCategory, syncCastCategories } from "./cast-model.js";
import { aliasOf, labelOf } from "./member-labels.js";
import { openCalcManager } from "./calc-manager.js";
import { fieldGroup } from "./field-group.js";
import { fieldsPaneView, readCollapsed, FIELDS_COLLAPSED_KEY, MARKS_PREF_KEY, readMarksPref, marksOpen, marksSummary } from "./fields-pane-model.js";
import { aggLabel, pillMarker } from "./agg-labels.js";
import { defaultRole } from "./field-role.js";
import { CURRENCY_CHOICES, currencyError, currencyChoice, DEFAULT_CURRENCY, CURRENCY_MAX } from "./currency-model.js";
import { openHierarchiesDialog } from "./hierarchy-dialog.js";
import { drillFromHierarchy } from "./hierarchy-model.js";
import { BUCKET_TYPES, DATE_BUCKET_CHOICES } from "./scale-model.js";
import { toggleDateLabels } from "./date-labels.js";

// Tableau-style worksheet: each worksheet tab is one sheet. Drag fields from the field pane onto the
// Columns (dimension), Rows (measure) and Filters shelves; the chart renders from a bounded,
// identifier-safe query. Fields from *different* tables are joined automatically along the
// relationships drawn in the Data Source (a join path found by BFS over the relationship graph).
const FIELD_MIME = "application/x-ch-field";
const ANALYTICS_MIME = "application/x-ch-analytics"; // an Analytics pane item dragged onto the chart
// Column category from the Data Source catalog (entity.columns), for filters saved without one.
// A field's cast (field setting) decides the category its pills, filters and the field pane use.
export const castOf = (f) => metaOf(f).cast;
export const categoryOf = (db, table, column) => {
  const base = baseCategoryOf(db, table, column);
  return base ? effectiveCategory(base, castOf({ db, table, column })) : undefined;
};
function baseCategoryOf(db, table, column) {
  try {
    // The worksheet's own column cache is warm by render time (buildFields awaited it); the Data Source's
    // entity columns (loaded asynchronously by the canvas) are the fallback.
    const cached = columnsCache.get(keyOf(db, table))?.find((x) => x.name === column);
    if (cached?.category) return cached.category;
    for (const e of entities.values())
      if (e.db === db && e.table === table) { const c = e.columns?.find((x) => x.name === column); if (c?.category) return c.category; }
  } catch { /* total: an odd catalog just means "unknown" */ }
  return undefined;
}
// A column's type from the field pane's cache, else the Data Source's catalog ("" when unknown).
function columnType(db, table, column) {
  return columnsCache.get(keyOf(db, table))?.find((x) => x.name === column)?.type
    ?? [...entities.values()].find((e) => e.db === db && e.table === table)?.columns?.find((x) => x.name === column)?.type ?? "";
}
const isDateOnlyColumn = (db, table, column) => isDateOnlyType(columnType(db, table, column));
const FILTER_PLACEHOLDER = { numeric: "Number", temporal: "YYYY-MM-DD", boolean: "True or false" };
const OPS = ["=", "!=", ">", ">=", "<", "<=", "in", "notin", "between"];
// The plan inputs the pure planner reads (sheet-plan.js): live store state plus the field-pane column cache.
/** Recent query results per worksheet id — shared by the editor and the dashboard widgets, so a widget draws what the editor just ran. */
export const sharedResults = createResultCache();
export const planCtx = () => ({ calculations, entities, relationships, sharedFilters, parameters, metaOf, nameOf, columnType });
const calcFieldCtx = () => calcContext(planCtx());
const appliedShared = () => planAppliedShared(planCtx());
// A client filter as the server QueryFilter (only filters checkFilter() calls "ok" are sent; relative dates, top-N).
const toFilter = (f) => toServerFilter(f, planCtx());
// A field's role can be overridden on its pill (Tableau's convert-to-dimension/measure). Default:
// numeric → measure (aggregated), everything else → dimension (grouped). A numeric field made a
// dimension groups by its raw values; any field made a measure is aggregated (count/countDistinct
// always valid, sum/avg only meaningful for numbers).
// (roleOf itself lives in show-me-rules.js.)

const measureName = (f) => planMeasureName(f, planCtx()); // display name; a calculated field is just its name
const sortTargets = (sheet) => planSortTargets(sheet, planCtx());
const buildPlan = (sheet, periodRange) => planQuery(sheet, periodRange, planCtx());
const periodFilters = (sheet, range) => planPeriodFilters(sheet, range, planCtx());

// --- marks card + query-shape helpers --------------------------------
// The canonical query shape lives in planDims()/planMeasures(): buildPlan sends exactly these, and
// worksheet-render.js re-derives the same ordering to know which result column is a series vs. a mark channel.
// With no marks set, both reduce to the unmarked ordering, so existing charts are byte-identical.
const shelfMeasureCount = (sheet) => planMeasures(sheet).filter((e) => e.role === "shelf").length;
const CHART_LIKE = new Set([
  "bar", "stacked", "line", "area", "pie", "donut", "scatter", "combo", "square", "circle",
  "heatmap", "treemap", "histogram", "boxplot",
  "waterfall", "funnel", "gauge", "bullet", "sankey", "multiples", "gantt",
]);
// Charts without x / y axes: no axis-title controls in Format.
const NO_AXES = new Set(["pie", "donut", "funnel", "gauge", "sankey"]);
// Charts that read Format → Target (scorecard; gauge maximum / bullet target).
const TARGET_TYPES = new Set(["kpi", "gauge", "bullet"]);
// Show Me: the field counts one candidate chart type sees — the same dims the chart hint counts
// (planDims with that type: drill, shelf, Detail, Shape, discrete Colour) and the shelf measures.
function showMeCounts(sheet, type) {
  const shelf = [...sheet.columns, ...sheet.rows];
  const measures = shelf.filter((f) => roleOf(f) === "measure");
  return {
    dims: (() => { const pd = planDims({ ...sheet, chartType: type }); return dimsFor(type, pd.keyOrder.length, pd.colourDims.length); })(),
    shelfDims: (drillActiveDim(sheet) ? 1 : 0) + shelf.filter((f) => roleOf(f) === "dimension").length,
    measures: measures.length,
    hasDate: shelf.some((f) => roleOf(f) === "dimension" && f.category === "temporal"),
    textValue: measures.some((f) => f.category !== "numeric" && (f.agg === "min" || f.agg === "max")),
    discreteColor: colorMode(sheet) === "discrete",
    numericField: shelf.some((f) => f.category === "numeric"),
  };
}
const columnsCache = new Map();
let headerAbort = null; // aborts the menus wired during the previous header render
const TYPE_ICONS = { numeric: "type-number", text: "type-text", temporal: "type-date", boolean: "type-bool" };

export function initDashboards() {
  const view = document.getElementById("worksheet-view");
  const fieldsEl = document.getElementById("ws-fields");
  const toolsEl = document.getElementById("ws-tools"); // Calculated fields, Parameters + Hierarchies live in the sidebar body while a worksheet is open (shell.css)
  // The Marks slots (Color, Size, Label … Filters, Drill, Pages): a grid of three columns that lives in the field pane after Hierarchies.
  // One node for the worksheet's life — every pane rebuild re-inserts it, every header render refills its grid.
  const marksEl = fieldGroup("ws-shelf ws-shelf--marks", "marks", "Marks");
  const marksGrid = el("div", "ws-marks__grid");
  marksEl.append(marksGrid);
  const marksSummaryEl = el("span", "ws-marks__summary"); // the collapsed header's one-line summary of the slots in use
  marksEl.querySelector(".ws-group__head").append(marksSummaryEl);
  let marksApplied = marksEl.open; // the open state last applied by the code, so its own toggle event is not taken for the user's
  marksEl.addEventListener("toggle", () => {
    if (marksEl.open === marksApplied) return;
    marksApplied = marksEl.open;
    try { localStorage.setItem(MARKS_PREF_KEY, marksEl.open ? "open" : "closed"); } catch { /* not remembered — fine */ }
  });
  const shelvesEl = document.getElementById("ws-shelves");
  // The open mark tool's editor is a flyout: it opens beside the field pane, level with its slot, so a field is one short drag away and the
  // chart stays in view. It floats over the worksheet (never pushes the chart down); Esc or ✕ closes it.
  const toolFly = el("div", "ws-toolfly");
  toolFly.hidden = true;
  view?.querySelector(".worksheet")?.append(toolFly);
  let focusFly = false; // set by a tile click: the opened panel takes keyboard focus once, never on a later re-render
  const chartEl = document.getElementById("ws-chart");
  const noticeEl = document.getElementById("ws-chart-notice");
  const headEl = document.getElementById("ws-chart-head");
  if (!view) return;
  initFieldResizer();
  // Each table tile is an expandable card: hover its bottom border, then click and drag to set its height (remembered per table in this browser).
  const cardHeights = wireEdgeResize(fieldsEl, { selector: ".ws-fieldset[open]", keyOf: (card) => card.dataset.key, store: heightStore(localStorageOrNull(), "dashboardbuilder.fields.heights") });
  // An Analytics pane item dropped on the chart view adds it (the item's button does the same from the keyboard).
  const hasItem = (e) => analyticsDrop && e.dataTransfer && Array.from(e.dataTransfer.types).includes(ANALYTICS_MIME);
  let overDepth = 0; // dragenter / dragleave pairs on the chart's children, so the highlight neither flickers nor sticks
  chartEl.addEventListener("dragenter", (e) => { if (hasItem(e)) { overDepth++; chartEl.classList.add("is-over"); } });
  chartEl.addEventListener("dragover", (e) => { if (hasItem(e)) e.preventDefault(); });
  chartEl.addEventListener("dragleave", (e) => { if (hasItem(e) && --overDepth <= 0) { overDepth = 0; chartEl.classList.remove("is-over"); } });
  chartEl.addEventListener("drop", (e) => { chartEl.classList.remove("is-over"); overDepth = 0; if (hasItem(e)) { e.preventDefault(); analyticsDrop(e.dataTransfer.getData(ANALYTICS_MIME)); } });

  // Latest-wins queries + recent results per worksheet: a superseded query is aborted (its answer can
  // never overwrite a newer chart), and presentation-only changes re-render from the cached result
  // instead of re-querying ClickHouse. The Refresh button drops the worksheet's cache and re-queries.
  const results = sharedResults;
  let tooltipPin = null; // see takeTooltipPin: declared before the view exists, since a drawing may ask for it
  // The editor's one worksheet view — created before anything (sync() below) can use it.
  // The query-and-render lifecycle is worksheet-view.js; the editor owns exactly one view, on #ws-chart, and
  // supplies the drawing of a result (worksheet-render.js) and the editor-only state around it.
  const sheetView = createWorksheetView(chartEl, () => ({
    dash: activeWorksheet(), noticeEl, results, plan: planCtx(), categoryOf, castOf,
  }), {
    interactive: true, onSelect: toggleSelection, onTooltipCommand: tooltipCommand, takePin: takeTooltipPin, onDrill: (raw) => drillDown(raw), onLegend: legendClick, legendFocus: () => legendFocus,
    onTooltipFields: (sheet, list) => setTooltipCat(sheet, list), onLabelFields: (sheet, list) => setLabelCat(sheet, list), onMemberColors: (sheet, field, members) => setMemberState(sheet, field, members), onMemberShapes: (sheet, field, members) => setShapeState(sheet, field, members), onColourScale: (sheet, scale) => noteColourScale(sheet, scale),
    onCollapse: (axis, key, valid) => collapseHeader(axis, key, valid), onCollapseAll: (mode, rowKeys, colKeys) => collapseAll(mode, rowKeys, colKeys),
    onColumn: (key, patch) => setColumn(key, patch), onAxisWidth: (sheet, px) => setAxisWidth(sheet, px),
    statusBar: setStatusBar, notices: sharedNote,
  });
  const runChart = () => sheetView.run();
  // The continuous colour scale a sheet's last drawing resolved to (Automatic reads the data): the Color flyout shows that scale's controls. A change while it is open redraws the flyout.
  const drawnScale = new WeakMap();
  let panelScale = null; // the scale the Color flyout on screen was built for
  const noteColourScale = (sheet, scale) => {
    drawnScale.set(sheet, scale);
    if ((formatOpen || openTool === "color") && panelScale !== null && sheet.format?.colorScale === "auto" && panelScale !== scale) renderShelves(); // only a real change rebuilds the panel (an input being typed in keeps its focus)
  };
  // A crosstab header's +/- — flips its key on sheet.collapsed (presentation only: the redraw reads the cached result).
  function collapseHeader(axis, key, valid) {
    const dash = activeWorksheet();
    if (!dash) return;
    const s = dash.sheet;
    const r = applyToggle(s.collapsed, axis, key, valid);
    if (r.blocked) { toast(`At most ${MAX_COLLAPSED} headers can be collapsed — expand one first.`, "danger"); return; }
    s.collapsed = r.collapsed;
    commit(dash, s);
  }

  // One table column's alignment / width (Format → Columns, or a header's resize handle): one commit. A field set to null clears it.
  function setColumn(key, patch) {
    const dash = activeWorksheet();
    if (!dash) return;
    const s = dash.sheet;
    const cols = setTableColumn(s.format?.tableCols, key, patch, tableColumnList(s).map((c) => c.key));
    if (JSON.stringify(cols ?? null) === JSON.stringify(s.format?.tableCols ?? null)) return; // nothing changed: no edit
    s.format = { ...(s.format ?? defaultFormat()) };
    if (cols) s.format.tableCols = cols; else delete s.format.tableCols;
    commit(dash, s);
  }

  // Expand all / Collapse all (the crosstab corner): one commit; the toast names what changed. Nothing to do → no edit.
  function collapseAll(mode, rowKeys, colKeys) {
    const dash = activeWorksheet();
    if (!dash) return;
    const s = dash.sheet;
    const r = applyAll(s.collapsed, mode, rowKeys, colKeys);
    if (r.blocked) { toast(`Collapse all would close more than ${MAX_COLLAPSED} headers on one axis — collapse them one at a time, or filter first.`, "danger"); return; }
    if (r.changed === 0) { toast(allMessage(mode, 0)); return; }
    s.collapsed = r.collapsed;
    commit(dash, s);
    toast(allMessage(mode, r.changed));
  }

  let legendFocus = null; // the legend item the user clicked (highlighted), or null
  let calcFor = null;     // the measure slot whose table-calculation editor is open — { shelf, index } or null
  let choicesFor = null;  // the shelf slot whose field-choices editor is open — { shelf, index } or null
  let cfMeasure = null;   // which measure the Format card's conditional-formatting editor shows
  let colFormat = null;   // which column the Format card's Columns editor shows (a table-columns-model key)

  let formatOpen = false; // whether the Format panel is expanded — ephemeral UI state
  let analyticsDrop = null; // set while the Analytics card is open: adds the dropped item (its id) to the sheet
  let analyticsOpen = false; // whether the Analytics card is open
  let shownPanel = null;  // the tool/format panel on screen last render, so only a newly opened one animates in
  let shownPills = new Set(); // pill keys on screen last render, so only a newly added pill animates in
  let shownFor = null;        // the worksheet those were rendered for (switching worksheets animates nothing)
  let shownDash = null;       // the worksheet on screen, so switching between two replays the view entrance
  let freshResult = false; // the last result came from ClickHouse (not the cache): animate the chart in
  let openTool = null;    // which toolbar tool's editor panel is open (Color/Size/…/Filters/Drill/Pages), or null
  let pageTimer = null;   // Pages autoplay interval id (transient; never persisted)

  bus.addEventListener("view:changed", sync);
  bus.addEventListener("worksheet:changed", (ev) => {
    if (ev.detail?.live) { if (isWorksheetActive()) runChart(); return; } // a live tick of a Marks control: repaint only, the open flyout stays as it is (isLive)
    const d = activeWorksheet();
    // A restored sheet's calculated pills take the live calculation's type / role (open).
    if (d && isWorksheetActive()) syncCalcPills(d.sheet, calculations, catalogFromEntities([...entities.values()]), parameters);
    if (isWorksheetActive()) { renderShelves(); runChart(); }
  });
  // Safety net: an entity's columns finishing after the first render may be the only source of a
  // restored filter's category — re-render once if any filter is still waiting for one.
  bus.addEventListener("entity:loaded", () => {
    const dash = activeWorksheet();
    if (dash && isWorksheetActive() && missingIn(dash.sheet, entities).length) { renderShelves(); runChart(); return; } // the catalog just arrived and a pill names a column that isn't in it
    if (!dash || !isWorksheetActive() || !dash.sheet.filters.some((f) => !f.category)) return;
    const missing = dash.sheet.filters.filter((f) => !f.category).length;
    withCategories(dash.sheet.filters, categoryOf);
    if (dash.sheet.filters.filter((f) => !f.category).length < missing) { renderShelves(); runChart(); }
  });
  // chart.js reads colours from :root at render time — redraw when light/dark flips (Core/scheme.js; a cache hit, no query).
  // An automatic title is the tab's name: when the tab is renamed, the title follows at once (renaming the tab also drops a custom title — store.renameTab — so the title always follows).
  // A card switched to (or from) custom SQL: what was cached about its columns and members is stale. Redraw the open worksheet with the new columns.
  bus.addEventListener("entity:sql", (e) => {
    const { db, table } = e.detail;
    columnsCache.delete(keyOf(db, table));
    for (const k of [...distinctCache.keys()]) if (k.startsWith(`${db}.${table}.`)) distinctCache.delete(k);
    if (isWorksheetActive()) { renderShelves(); runChart(); }
  });
  bus.addEventListener("tabs:changed", () => {
    const d = activeWorksheet(), btn = document.querySelector(".ws-titleblock__btn.ws-titleblock__title");
    if (d && btn && !d.sheet.title && btn.textContent !== d.name) renderShelves();
  });
  bus.addEventListener("scheme:changed", () => { if (isWorksheetActive()) runChart(); });
  bus.addEventListener("theme:changed", () => { if (isWorksheetActive()) runChart(); }); // redraw in the new colours
  // A rename / hide / default aggregation redraws the field pane, the pills and the chart's labels.
  // A changed data type cast also re-categorises the pills / filters that read the field.
  bus.addEventListener("fields:changed", () => {
    const active = activeWorksheet();
    let activeChanged = false;
    for (const d of worksheets()) {
      if (!syncCastCategories(d.sheet, sharedFilters, castOf, baseCategoryOf)) continue;
      if (d === active && isWorksheetActive()) activeChanged = true; else commit(d, d.sheet);
    }
    if (!isWorksheetActive()) return;
    buildFields();
    if (activeChanged) commit(active, active.sheet); else { renderShelves(); runChart(); }
  });
  // Calculated fields: a new / edited / renamed / deleted calculation refreshes every sheet's pills (category, role, live name),
  // the field pane and the chart. An unchanged sheet is just redrawn; a changed one goes through commit().
  const refreshCalcs = () => {
    const catalog = catalogFromEntities([...entities.values()]);
    const active = activeWorksheet();
    let activeChanged = false;
    for (const d of worksheets()) {
      const before = JSON.stringify(d.sheet);
      syncCalcPills(d.sheet, calculations, catalog, parameters);
      if (JSON.stringify(d.sheet) === before) continue;
      if (d === active && isWorksheetActive()) activeChanged = true; else commit(d, d.sheet);
    }
    if (!isWorksheetActive()) return;
    buildFields();
    if (activeChanged) commit(active, active.sheet); else { renderShelves(); runChart(); }
  };
  bus.addEventListener("calculations:changed", refreshCalcs);
  // A parameter's new value re-runs the view (its filters / Top N / calculated fields / reference line read it at plan time);
  // the same refresh re-types calculated pills (a parameter's type, or its deletion, changes what a formula compiles to).
  bus.addEventListener("parameters:changed", refreshCalcs);
  initPresentation();
  sync();

  async function sync() {
    stopPaging();  // switching view/worksheet halts any running Pages animation
    legendFocus = null; // a highlight belongs to the chart it was made on
    openTool = null; // close any open tool editor when the view changes
    toggle(view, isWorksheetActive());
    if (!isWorksheetActive()) { sheetView.cancel(); shownDash = null; return; }
    const id = activeWorksheet()?.id ?? null;
    if (shownDash && id !== shownDash) enter(view.querySelector(".worksheet"), { y: 4, duration: MOTION.view });
    shownDash = id;
    await buildFields();
    renderShelves();
    runChart();
  }
  function stopPaging() { if (pageTimer) { clearInterval(pageTimer); pageTimer = null; } }

  // Drag the field pane's right edge (or ←/→ on the handle) to resize it: 180px … 40% of the
  // worksheet, remembered in this browser. The width lives in .worksheet's --ws-fields-w.
  function initFieldResizer() {
    const sheet = view.querySelector(".worksheet");
    const handle = document.getElementById("ws-fields-resizer");
    if (!sheet || !handle) return;
    wireResizer(handle, {
      min: 180,
      max: () => sheet.getBoundingClientRect().width * 0.4,
      origin: () => sheet.getBoundingClientRect().left,
      current: () => fieldsEl.getBoundingClientRect().width,
      apply: (w) => sheet.style.setProperty("--ws-fields-w", `${w}px`),
      storageKey: "dashboardbuilder.fields.width",
    });
  }

  // Hide / show the field pane (same pattern as the sidebar rail): the worksheet area takes the room, the choice is remembered in this browser.
  const worksheetEl = view.querySelector(".worksheet");
  const fieldsResizer = document.getElementById("ws-fields-resizer");
  let fieldsCollapsed = readCollapsed(localStorageOrNull());
  function applyFieldsCollapsed() {
    worksheetEl.classList.toggle("is-fields-collapsed", fieldsCollapsed);
    toggle(fieldsEl, !fieldsCollapsed); toggle(fieldsResizer, !fieldsCollapsed);
  }
  applyFieldsCollapsed();
  function fieldsPaneButton() {
    const btn = iconButton("sidebar", "");
    btn.classList.add("ws-viewbar__btn", "ws-fields-collapse");
    btn.setAttribute("aria-controls", "ws-fields");
    const paint = () => { const v = fieldsPaneView(fieldsCollapsed); btn.setAttribute("aria-expanded", String(v.expanded)); btn.setAttribute("aria-label", v.label); btn.title = v.label; };
    paint();
    btn.addEventListener("click", () => {
      fieldsCollapsed = !fieldsCollapsed;
      applyFieldsCollapsed(); paint();
      try { localStorage.setItem(FIELDS_COLLAPSED_KEY, fieldsCollapsed ? "1" : "0"); } catch { /* not remembered — fine */ }
      window.dispatchEvent(new Event("resize")); // the chart re-measures its pane
    });
    return btn;
  }

  // --- field pane ----------------------------------------------------------
  // Latest call wins: overlapping calls (e.g. while a workbook restores) each wait for columns, so the
  // pane is replaced once, by the newest build, instead of cleared then appended to twice.
  let fieldsSeq = 0;
  async function buildFields() {
    const seq = ++fieldsSeq;
    const tables = uniqueTables();
    if (!tables.length) {
      const waiting = entities.size > 0; // tables exist, but none is in a relationship yet
      fieldsEl.replaceChildren(marksEl, hint(waiting
        ? "Relate your tables in the Data Source first. A table with no relationship can't be used here."
        : "Add tables to the Data Source, then drag their fields onto the shelves."));
      filterFields();
      return;
    }
    const groups = [];
    let hiddenCount = 0;
    for (const t of tables) {
      const cols = await columnsFor(t.db, t.table);
      const group = fieldGroup("ws-table ws-fieldset", `table:${t.db}.${t.table}`, `${t.db}.${t.table}`);
      // Hidden fields stay out of the pane unless "Show hidden" is on.
      const visible = cols.filter((c) => { const h = metaOf({ ...t, column: c.name }).hidden; if (h) hiddenCount++; return !h || showHiddenFields; });
      const catOf = (c) => effectiveCategory(c.category, castOf({ ...t, column: c.name }));
      const roleFor = (c) => defaultRole(c.name, catOf(c)); // an identifier-like number (order_id…) is listed with the dimensions (D96)
      const dims = visible.filter((c) => roleFor(c) === "dimension");
      const meas = visible.filter((c) => roleFor(c) === "measure");
      if (dims.length) { group.append(el("div", "ws-field-group", "Dimensions")); for (const c of dims) group.append(fieldChip(t, c, "dimension")); }
      if (meas.length) { group.append(el("div", "ws-field-group", "Measures")); for (const c of meas) group.append(fieldChip(t, c, "measure")); }
      cardHeights.apply(group);
      groups.push(group);
    }
    if (seq !== fieldsSeq) return;
    // Calculated and group fields appear here only while searching ("Calculated", with their role chip), so a name that clashes with a column is told apart.
    const calcItems = paneState(calculations, catalogFromEntities([...entities.values()]), parameters).items;
    if (calcItems.length) {
      const calcGroup = fieldGroup("ws-table ws-fieldset ws-fieldset--calc", "calculated", "Calculated");
      for (const item of calcItems) calcGroup.append(calcFieldChip(item));
      groups.push(calcGroup);
    }
    // The pane: Marks, a divider and the "Fields" title, then the search and one tile per table. Calculated fields, Parameters and Hierarchies are three icons in the sidebar (below).
    const divider = el("hr", "ws-fields__divider");
    const title = el("h2", "ws-fields__title", "Fields");
    fieldsEl.replaceChildren(marksEl, divider, title, fieldTools(hiddenCount, calcItems.length), ...groups);
    filterFields();
  }

  // The field pane's search box + "Show hidden" toggle. Search matches the column name or its
  // display name; non-matching fields and empty groups get `hidden`.
  let fieldQuery = "";
  let showHiddenFields = false;
  function fieldTools(hiddenCount, calcCount = 0) {
    const box = el("div", "ws-fieldtools");
    const search = el("input", "input ws-fieldtools__search");
    search.type = "search"; search.placeholder = "Search fields"; search.value = fieldQuery;
    search.setAttribute("aria-label", "Search fields");
    search.addEventListener("input", () => { fieldQuery = search.value; filterFields(); });
    box.append(search);
    if (calcCount) {
      const open = makeButton(`Calculated fields (${calcCount})`, "btn ws-fieldtools__hidden");
      open.addEventListener("click", () => manageCalcs());
      box.append(open);
    }
    if (hiddenCount || showHiddenFields) {
      const t = makeButton(showHiddenFields ? `Hide hidden fields` : `Show hidden (${hiddenCount})`, "btn ws-fieldtools__hidden");
      t.setAttribute("aria-pressed", String(showHiddenFields));
      t.addEventListener("click", () => { showHiddenFields = !showHiddenFields; buildFields(); });
      box.append(t);
    }
    return box;
  }
  function filterFields() {
    const q = fieldQuery.trim().toLowerCase();
    for (const group of [...fieldsEl.querySelectorAll(".ws-fieldset"), ...(toolsEl?.querySelectorAll(".ws-fieldset") ?? [])]) {
      let any = false;
      for (const chip of group.querySelectorAll(".ws-field")) {
        const hit = !q || chip.dataset.search.includes(q);
        chip.hidden = !hit;
        any ||= hit;
      }
      for (const label of group.querySelectorAll(".ws-field-group")) {
        let n = label.nextElementSibling, shown = false;
        while (n && n.classList.contains("ws-field")) { if (!n.hidden) shown = true; n = n.nextElementSibling; }
        label.hidden = !shown;
      }
      // The Calculated group is only a search hit list: calculated fields otherwise live in their sidebar dialog.
      group.hidden = group.classList.contains("ws-fieldset--calc") ? !q || !any : !any && Boolean(q);
    }
  }

  // --- named hierarchies: applying one copies its levels into sheet.drill -----
  // The sidebar's three tool icons (worksheet tabs): each opens a dialog to add, edit or use the workbook's calculated fields / parameters / hierarchies.
  const openHierarchies = (startNew) => openHierarchiesDialog({ tables: uniqueTables(), columnsFor, castOf, startNew, canApply: isWorksheetActive(), onApply: (id) => applyHierarchy(activeWorksheet(), id) });
  const manageCalcs = () => openCalcManager({
    state: () => paneState(calculations, catalogFromEntities([...entities.values()]), parameters),
    chip: calcFieldChip, onNew: () => openCalcDialog(null), limit: LIMITS.calculations,
    onEdit: ({ calc }) => (calc.group ? editGroupField(calc) : openCalcDialog(calc.id)),
  });
  if (toolsEl) {
    const tool = (glyph, label, onClick) => {
      const b = makeButton("", "iconbtn sidebar__tool");
      b.append(icon(glyph, { size: 20 }));
      b.setAttribute("aria-label", label); b.title = label;
      b.addEventListener("click", onClick);
      return b;
    };
    toolsEl.replaceChildren(tool("calc", "Calculated fields", manageCalcs), tool("param", "Parameters", openParametersDialog), tool("hierarchy", "Hierarchies", () => openHierarchies(false)));
  }
  async function applyHierarchy(dash, id) {
    const h = hierarchies.find((x) => x.id === id);
    if (!dash || !h) return;
    const r = drillFromHierarchy(h, await columnsFor(h.levels[0].db, h.levels[0].table), castOf);
    if (activeWorksheet() !== dash) return; // the tab changed while the columns loaded: never write to another sheet
    if (!r.ok) { toast(r.error, "info"); return; }
    openTool = "drill";
    dash.sheet.selection = null; // a drill supersedes any mark selection (as drillDown does)
    dash.sheet.drill = r.drill; // the same { levels, depth: 0, path: [] } addDrillLevel builds; a copy, so the hierarchy can change later
    commit(dash, dash.sheet);
  }
  bus.addEventListener("hierarchies:changed", () => { if (isWorksheetActive()) buildFields(); });

  // --- calculated fields (Plan B): chips are listed in the Calculated fields dialog (manageCalcs above) ----------------------
  // The payload a calculated chip drags / adds: a calc pill, with the session's Use-as choice for a row-level number.
  const calcPayload = (item) => makeCalcPill(item.calc, item.info, roleChoice(item.calc.id) ?? undefined);

  function calcFieldChip(item) {
    const { calc, info, chip: kind, error } = item;
    const bad = Boolean(error);
    const aggregate = Boolean(info?.isAggregate);
    const chip = el("div", `ws-field calc-field calc-field--${bad ? "error" : aggregate ? "meas" : "dim"}`);
    chip.setAttribute("role", "listitem");
    chip.dataset.search = calc.name.toLowerCase();
    const typeIcon = icon(aggregate ? "analytics" : "detail", { size: 14 });
    typeIcon.classList.add("calc-field__type");
    chip.append(typeIcon, el("span", "ws-field__name", calc.name));
    if (bad) {
      chip.title = error;
      const badge = el("span", "calc-chip calc-chip--danger");
      badge.append(icon("warning", { size: 13 }), document.createTextNode("Error"));
      chip.append(badge);
    } else {
      chip.title = `${calc.name} · ${kind.text}`;
      const tag = el("span", `calc-chip ${aggregate ? "calc-chip--meas" : "calc-chip--dim"}`, kind.text);
      chip.append(tag);
    }
    chipOptions(chip, `calc:${calc.id}`, calc.name, () => calcFieldEntries(calc));
    if (!bad) {
      chip.draggable = true;
      const payload = () => calcPayload(item);
      const { shelf: shelfKey, label: shelfLabel } = defaultShelf(payload().role);
      const add = el("button", "ws-field__add");
      add.append(icon("plus", { size: 14 }));
      add.type = "button";
      add.setAttribute("aria-label", `Add ${calc.name} to ${shelfLabel}`);
      add.title = `Add to ${shelfLabel}`;
      const place = () => { const dash = activeWorksheet(); if (dash) addField(dash, shelfKey, payload()); };
      add.addEventListener("click", place);
      chip.append(add);
      // Double-click places it on its default shelf, as in the field pane (the plus button is the keyboard path).
      chip.addEventListener("dblclick", (e) => { if (placesOnDblClick(e.target)) place(); });
      chip.addEventListener("dragstart", (e) => {
        e.dataTransfer.setData(FIELD_MIME, JSON.stringify(payload()));
        e.dataTransfer.effectAllowed = "copy";
      });
    }
    return chip;
  }

  // A calculation's context popup (right-click / ContextMenu key / Enter): Edit…, Duplicate, Copy name / Copy formula, Delete…
  function calcFieldEntries(calc) {
    const item = (label, onSelect) => ({ type: "item", label, onSelect });
    return [
      item("Edit…", () => (calc.group ? editGroupField(calc) : openCalcDialog(calc.id))),
      item("Duplicate", () => duplicateCalcField(calc)),
      ...fieldCopies(calc).map((c) => item(c.label, () => copyText(c.text, c.what))),
      { type: "sep" }, item("Delete…", () => deleteCalcField(calc)),
    ];
  }
  // A field chip's context popup; `id` finds the chip again after the pane is rebuilt.
  function chipOptions(chip, id, name, entries) {
    chip.tabIndex = 0; chip.dataset.ctx = id;
    wireContextMenu(chip, entries, { label: `Options for ${name}`, returnFocus: () => fieldsEl.querySelector(`[data-ctx="${id}"]`) });
  }
  function duplicateCalcField(calc) {
    if (calculations.length >= LIMITS.calculations) { toast(`A workbook can have at most ${LIMITS.calculations} calculated fields.`, "info"); return; }
    let name = `${calc.name} copy`;
    for (let i = 2; !checkName(name, calculations, null).ok && i < 100; i++) name = `${calc.name} copy ${i}`;
    const ok = checkName(name, calculations, null);
    if (!ok.ok) { toast(ok.error, "info"); return; }
    const copy = addCalculation({ name: ok.value, formula: calc.formula, ...(calc.group ? { group: structuredClone(calc.group) } : {}) });
    setRoleChoice(copy.id, roleChoice(calc.id));
  }
  // Refuse while another calculation uses it; always ask (no Undo), naming the worksheets that use it.
  async function deleteCalcField(calc) {
    const plan = deleteCalcPlan(calculations, worksheets().map((d) => d.sheet), calc.id, sharedFilters);
    if (plan.refusedBy) { toast(`Used by calculation '${plan.refusedBy.join("', '")}'.`, "info"); return; }
    const n = plan.usedInSheets, m = plan.usedInShared;
    const where = [
      n ? `${n} worksheet${n === 1 ? "" : "s"}` : "",
      m ? `${m} shared Top N filter${m === 1 ? "" : "s"}` : "",
    ].filter(Boolean).join(" and ");
    const used = where ? ` It is used in ${where}; deleting it removes it from ${n + m === 1 ? "it" : "them"}.` : "";
    if (!(await confirmDestructive(`Delete the calculated field “${calc.name}”?${used}`))) return;
    if (plan.usedInSheets || plan.usedInShared) {
      clearFilterCalc(sharedFilters, calc.id); // saved with the workbook by the calculations:changed below
      // Commit every sheet that lost pills (the calculations:changed sync below sees them already cleared and wouldn't).
      for (const d of worksheets()) {
        if (!usesCalc(d.sheet, calc.id)) continue;
        clearCalcPills(d.sheet, calc.id);
        commit(d, d.sheet);
      }
    }
    setRoleChoice(calc.id, null);
    removeCalculation(calc.id);
  }

  function fieldChip(t, col, role) {
    const chip = el("div", `ws-field ws-field--${role}`);
    chip.draggable = true;
    chip.title = `${col.name} · ${col.type}`;
    const meta = metaOf({ db: t.db, table: t.table, column: col.name });
    const payload = { db: t.db, table: t.table, column: col.name, category: effectiveCategory(col.category, meta.cast) };
    const typeIcon = icon(TYPE_ICONS[payload.category] ?? "type-other", { size: 14 });
    typeIcon.classList.add("ws-field__type");
    const nameEl = el("span", "ws-field__name", meta.alias || col.name);
    if (meta.alias) { nameEl.title = `${meta.alias} — column ${col.name}`; chip.classList.add("is-renamed"); }
    if (meta.hidden) chip.classList.add("is-hidden");
    chip.dataset.search = `${col.name} ${meta.alias ?? ""}`.toLowerCase();
    chip.append(typeIcon, nameEl);
    if (meta.cast) { chip.classList.add("is-cast"); chip.append(castBadge(meta.cast, col.category, false)); }
    chipOptions(chip, `field:${t.db}.${t.table}.${col.name}`, col.name, () => fieldEntries(payload, col, nameEl));

    // Keyboard/non-drag path (a11y): a focusable plus button adds the field to its natural shelf without
    // dragging — measures to Rows, dimensions to Columns (mirrors the sidebar table chip's plus button).
    const { shelf: shelfKey, label: shelfLabel } = defaultShelf(role);
    const add = el("button", "ws-field__add");
    add.append(icon("plus", { size: 14 }));
    add.type = "button";
    add.setAttribute("aria-label", `Add ${col.name} to ${shelfLabel}`);
    add.title = `Add to ${shelfLabel}`;
    add.addEventListener("click", () => {
      const dash = activeWorksheet();
      if (dash) addField(dash, shelfKey, payload);
    });
    chip.append(add);
    // Double-click places the field on its default shelf (the plus button is the keyboard path).
    chip.addEventListener("dblclick", (e) => {
      if (!placesOnDblClick(e.target)) return;
      const dash = activeWorksheet();
      if (dash) addField(dash, shelfKey, payload);
    });

    chip.addEventListener("dragstart", (e) => {
      e.dataTransfer.setData(FIELD_MIME, JSON.stringify(payload));
      e.dataTransfer.effectAllowed = "copy";
    });
    return chip;
  }

  // The cast tag — icon + text (never colour alone); its title says what the field was.
  // On a field chip the leading type icon already shows the new type, so the tag there is text only.
  function castBadge(cast, from, withIcon = true) {
    const b = el("span", "ws-cast");
    if (withIcon) b.append(icon(TYPE_ICONS[effectiveCategory(from, cast)] ?? "type-other", { size: 12 }));
    b.append(document.createTextNode(`as ${castLabel(cast)}`));
    b.title = `Read as ${castLabel(cast).toLowerCase()} (stored as ${from === "numeric" ? "number" : from === "temporal" ? "date" : from})`;
    return b;
  }
  // A field's context popup — Rename (inline), Default aggregation (numeric), Hide / Show.
  function fieldEntries(f, col, nameEl) {
    const out = [];
    const item = (label, onSelect, extra = {}) => out.push({ type: extra.role === "menuitemradio" ? "radio" : "item", label, onSelect, checked: extra.checked });
    const meta = metaOf(f);
    item("Rename…", () => renameField(f, col, nameEl));
    for (const c of fieldCopies({ column: col.name, alias: meta.alias })) item(c.label, () => copyText(c.text, c.what));
    if (meta.alias) item("Use the column name", () => setFieldMeta(f, { alias: null }));
    const effCat = effectiveCategory(col.category, meta.cast); // a text column cast to Number aggregates like a number
    if (effCat === "numeric") {
      out.push({ type: "sep" }, { type: "heading", label: "Default aggregation" });
      for (const a of aggsFor(effCat).filter((x) => x !== "percentile")) // a default percentile would need a default fraction: pick it on the pill
        item(aggLabel(a), () => setFieldMeta(f, { agg: a === "sum" ? null : a }), { role: "menuitemradio", checked: (meta.agg ?? "sum") === a });
    }
    // Read the field as another type (the server converts; a value that doesn't fit becomes empty).
    out.push({ type: "sep" }, { type: "heading", label: "Data type" });
    // A stored default aggregation the new type doesn't offer is cleared with the cast.
    const setCast = (c) => setFieldMeta(f, { cast: c, ...(meta.agg && !aggsFor(effectiveCategory(col.category, c)).includes(meta.agg) ? { agg: null } : {}) });
    item("Original", () => setCast(null), { role: "menuitemradio", checked: !meta.cast });
    for (const c of castChoices(col.category))
      item(castLabel(c), () => setCast(c), { role: "menuitemradio", checked: meta.cast === c });
    // Member labels (display only) and groups (a calculated dimension made from the field's members).
    if (effCat !== "temporal") { out.push({ type: "sep" }); item(meta.memberAliases ? "Edit member labels… (set)" : "Edit member labels…", () => editMemberLabels(f, col)); }
    item("Group…", () => newGroupField(f, col));
    if (col.category === "text") item("Split…", () => newSplitFields(f, col)); // SPLIT calculated fields
    if (cleanOps(col.category).length) item("Clean…", () => newCleanField(f, col)); // query-time cleaning: TRIM / IFNULL / CASE / DATE calculated field
    out.push({ type: "sep" });
    item(meta.hidden ? "Show in the field list" : "Hide from the field list", () => setFieldMeta(f, { hidden: !meta.hidden }));
    return out;
  }
  // The field's top members (the distinct-values read, bounded) with one label input each; the map is a field setting.
  function editMemberLabels(f, col) {
    openMemberLabelsDialog({
      name: metaOf(f).alias || col.name, current: metaOf(f).memberAliases,
      load: () => distinctFor(f.db, f.table, f.column),
      onSave: (map) => setFieldMeta(f, { memberAliases: map ?? null }),
    });
  }
  // A group field over a text column's members — a calculation the pills, query and workbook already know.
  function newGroupField(f, col) {
    const problem = groupCategoryProblem(col.category, col.type);
    if (problem) { toast(problem, "info"); return; }
    if (calculations.length >= LIMITS.calculations) { toast(`A workbook can have at most ${LIMITS.calculations} calculated fields.`, "info"); return; }
    const kind = groupKind(col.category, col.type);
    // A number or true/false field is grouped by listing its exact values; a true/false field has only these two.
    openGroupDialog({ field: { db: f.db, table: f.table, column: f.column }, fieldName: metaOf(f).alias || col.name, kind: kind === "text" ? undefined : kind,
      load: kind === "boolean" ? async () => ["false", "true"] : () => distinctFor(f.db, f.table, f.column) });
  }
  // Split a text column at a separator into calculated fields, one per piece.
  function newSplitFields(f, col) {
    if (calculations.length + 2 > LIMITS.calculations) { toast(`A workbook can have at most ${LIMITS.calculations} calculated fields.`, "info"); return; }
    openSplitDialog({ field: { db: f.db, table: f.table, column: f.column }, fieldName: metaOf(f).alias || col.name });
  }
  function newCleanField(f, col) {
    if (calculations.length + 1 > LIMITS.calculations) { toast(`A workbook can have at most ${LIMITS.calculations} calculated fields.`, "info"); return; }
    openCleanDialog({ field: { db: f.db, table: f.table, column: f.column }, fieldName: metaOf(f).alias || col.name, category: col.category });
  }
  function editGroupField(calc) {
    const g = calc.group.field;
    openGroupDialog({ field: g, fieldName: metaOf(g).alias || g.column, calcId: calc.id, load: calc.group.kind === "boolean" ? async () => ["false", "true"] : () => distinctFor(g.db, g.table, g.column) });
  }
  // Inline rename, like a tab: Enter / blur saves (1–60 characters; blank = back to the column name), Esc cancels.
  function renameField(f, col, nameEl) {
    const input = el("input", "input ws-field__rename");
    input.value = metaOf(f).alias ?? col.name;
    input.maxLength = LIMITS.tabName;
    input.setAttribute("aria-label", `Display name for ${col.name}`);
    nameEl.replaceWith(input);
    input.focus(); input.select();
    let done = false;
    const finish = (save) => {
      if (done) return; done = true;
      const v = input.value.trim();
      if (!save) { input.replaceWith(nameEl); return; }
      setFieldMeta(f, { alias: !v || v === col.name ? null : v.slice(0, LIMITS.tabName) });
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); finish(true); } else if (e.key === "Escape") { e.preventDefault(); finish(false); } });
    input.addEventListener("blur", () => finish(true));
    input.addEventListener("dragstart", (e) => e.preventDefault());
  }

  function renderShelves() {
    analyticsDrop = null;
    const heldFk = document.activeElement?.closest?.("#ws-selbar") ? document.activeElement.dataset.fk : null; // a bar control that had focus gets it back after the rebuild
    const dash = activeWorksheet();
    if (!dash) { renderSelectionBar(null, null, null); return; }
    const s = dash.sheet;
    if (s.period?.anchor === "latest" && !latestChecked.has(dash.id)) { latestChecked.add(dash.id); readLatest(dash, s.period); } // a saved day may be stale
    withCategories(s.filters, categoryOf);
    withCategories(sharedFilters, categoryOf);
    // Data controls live in the glass header; view controls live on the chart card they act on.
    //  • Header: the PRIMARY shelves **Columns** and **Rows**, then **Marks** — every other encoding
    //    (Color/Label/…, Filters/Drill/Pages) as a compact icon+text toolbar on the same label grid;
    //    clicking a tool opens ONE small editor panel, and a field can be dropped straight onto a tool.
    //  • Chart card head: chart-type picker (left); sort picker · format · export · refresh (right).
    headerAbort?.abort(); headerAbort = new AbortController();

    const columns = shelf("Columns", "columns", s.columns.map((f, i) => fieldPill(dash, s, "columns", f, i)), (f) => addField(dash, "columns", f));
    const rows = shelf("Rows", "rows", s.rows.map((f, i) => fieldPill(dash, s, "rows", f, i)), (f) => addField(dash, "rows", f));

    const tools = buildTools(dash, s);
    const { visible } = visibleTools(s.chartType, tools); // tools this chart type doesn't use stay reachable, just quieter
    let pref = null; try { pref = readMarksPref(localStorage); } catch { /* blocked storage: no preference */ }
    const wantOpen = marksOpen(pref, tools.filter((t) => t.count > 0).length) || tools.some((t) => t.key === openTool); // set marks and an open editor are never hidden
    if (marksEl.open !== wantOpen) { marksApplied = wantOpen; marksEl.open = wantOpen; }
    marksSummaryEl.textContent = marksSummary(tools);
    marksGrid.replaceChildren(...markGrid(tools).map((cells) => {
      const row = el("div", "ws-marks__row");
      for (const t of cells) {
        if (!t) { const gap = el("span", "ws-marks__gap"); gap.setAttribute("aria-hidden", "true"); row.append(gap); continue; }
        const slot = toolButton(dash, s, t);
        if (!visible.includes(t)) slot.classList.add("is-quiet");
        row.append(slot);
      }
      return row;
    }));

    const children = [columns, rows];
    const active = tools.find((t) => t.key === openTool);
    const toolEl = calcFor ? calcPanel(dash, s) : choicesFor ? choicesPanel(dash, s) : null; // inline editors under the shelves
    if (tipFly && (openTool !== "tooltip" || tipFly.sheet !== s || toolEl)) disposeTipFly();
    const flyEl = !toolEl && active ? toolPanel(dash, s, active) : null;                    // the open mark tool's flyout
    if (toolEl) children.push(toolEl);
    // Active-interaction chips (thin status bars for live drill / pages / click-selection state).
    if (isDrillActive(s)) children.push(drillChip(dash, s));  // breadcrumb + drill-up
    if (s.pages) children.push(pagesControl(dash, s));        // page/animate control
    shelvesEl.replaceChildren(...children);
    renderSelectionBar(dash, s, heldFk); // the selection bar under the chart (D192)

    const viewbar = el("div", "ws-viewbar");
    const vbRight = el("div", "ws-viewbar__group ws-viewbar__group--right");
    const vbIcons = el("div", "ws-viewbar__icons");
    vbIcons.append(sortControl(dash, s), formatToggle(), analyticsToggle(), refreshButton(dash), fullScreenButton(), exportControl(dash, s), sheetActions(dash, s));
    vbRight.append(vbIcons); // icon buttons only: every control here is named by its aria-label and tooltip
    const vbLeft = el("div", "ws-viewbar__group");
    vbLeft.append(fieldsPaneButton(), chartTypePicker(dash, s),
      explainControl(() => evaluationInput(s, { sharedFilters: sharedFilters.filter((f) => checkFilter(f).state === "ok" && !sharedSkipped(s).includes(f)), parameters, calcs: calculations, isApplied: (f) => checkFilter(f).state === "ok", dimensions: planDims(s).keyOrder.filter(Boolean).map(nameOf) }), { signal: headerAbort.signal, getNote: () => (lastCached ? CACHE_NOTE : null) }));
    viewbar.append(vbLeft, vbRight);
    const fmtEl = formatOpen ? formatPanel(dash, s) : analyticsOpen ? analyticsPanel(dash, s) : null; // format / analytics card
    const swEl = switchers(dash, s);
    const titleEl = s.showTitle === false ? null : titleBlock(dash, s);
    const paramsEl = paramControls(s);
    headEl.replaceChildren(viewbar, ...(swEl ? [swEl] : []), ...(fmtEl ? [fmtEl] : []), ...(titleEl ? [titleEl] : []), ...(paramsEl ? [paramsEl] : []));

    // Motion only for what is new since the last render (every edit re-renders the header).
    mountFly(flyEl);
    restoreFlyFocus();
    const panelKey = toolEl || flyEl ? `tool:${openTool}` : fmtEl ? "format" : null;
    if (panelKey && panelKey !== shownPanel) enter(flyEl ?? toolEl ?? fmtEl, flyEl ? { y: 0, scale: .98 } : undefined);
    shownPanel = panelKey;
    const pillKeys = new Set();
    for (const p of shelvesEl.querySelectorAll(".ws-pill[data-key]")) {
      const k = `${p.closest(".ws-shelf, .ws-toolpanel")?.className}|${p.dataset.key}`;
      if (shownFor === dash.id && !shownPills.has(k)) enter(p, { y: 4 });
      pillKeys.add(k);
    }
    shownPills = pillKeys;
    shownFor = dash.id;
    renderQuickFilters(dash, s);
    refreshFilterDialog(s);
  }

  // Esc clears the selection (the highlight and its bar) from the chart, the page or the bar itself, one thing at a time: a pinned or hovered tooltip, an open menu or dialog takes that Esc first
  // (it closes), and the selection goes with the next one. Listening in the capture phase reads that state before the tooltip's own handler closes it.
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    const a = document.activeElement;
    if (a && a !== document.body && !a.closest?.("#ws-selbar, #ws-chart")) return; // a control elsewhere keeps its own Esc
    const dash = activeWorksheet();
    if (!dash?.sheet.selection || document.querySelector("dialog[open], .ctx-menu, #ws-toolfly:not([hidden])")) return; // an open dialog, menu or tool flyout takes this Esc
    const tip = document.querySelector(".ws-tip"), shown = tip && tip.textContent.trim() && getComputedStyle(tip).visibility !== "hidden" && getComputedStyle(tip).opacity !== "0";
    if (shown) return; // the tooltip (a pinned one with its buttons) closes first
    dash.sheet.selection = null; legendFocus = null; commit(dash, dash.sheet);
  }, true);

  // --- the selection bar ----------------------------------------------
  // The marks the user clicked (D192), docked in the status line under the chart so nothing floats over the data and the chart never moves: the bar takes the status line's slot, which keeps
  // the height of either. A click selects one mark (a second click on it clears); Ctrl / Cmd / Shift adds or removes a mark. Left: how many marks and which values. Right: Keep only / Exclude
  // for the marks as a whole (the words and the pressed state say which, never colour alone), View data and the sheet's actions for ONE mark, then ✕. Choosing Keep only / Exclude turns the
  // marks into ordinary saved filters and the selection goes (D188); Esc or ✕ clears the highlight. What can't run stays in place (aria-disabled) and says why when pressed.
  function renderSelectionBar(dash, s, heldFk) {
    const barEl = document.getElementById("ws-selbar");
    if (!barEl) return;
    const sel = s?.selection ?? null;
    const live = document.getElementById("ws-selbar-live"), said = sel ? (() => { const m = selectionSummary(sel); return `${m.title} selected: ${m.text}`; })() : "";
    if (live && live.textContent !== said) live.textContent = said; // announced when the selection changes, not each time the bar is redrawn
    barEl.replaceChildren();
    toggle(barEl, Boolean(sel));
    syncStatusBar();
    if (!sel) return;
    const list = selectionList(sel), many = list.length > 1, sum = selectionSummary(sel);
    const clear = iconButton("close", "Clear selection");
    clear.classList.add("ws-selbar__clear");
    clear.dataset.fk = "clear";
    clear.addEventListener("click", () => { s.selection = null; legendFocus = null; commit(dash, s); });
    // A command the marks can't take stays pressable: it explains itself (aria-disabled, never `disabled`, so it keeps the focus and the keyboard reaches the reason).
    const act = (label, glyph, onClick, fk, reason = null) => {
      const b = makeButton("", "btn ws-selbar__btn");
      b.append(icon(glyph, { size: 14 }), el("span", "ws-selbar__label", label));
      b.dataset.fk = fk;
      b.setAttribute("aria-label", label); // the label hides at narrow widths
      if (reason) { b.setAttribute("aria-disabled", "true"); b.title = reason; b.addEventListener("click", () => toast(reason, "info")); }
      else { b.title = label; b.addEventListener("click", onClick); }
      return b;
    };
    const acts = el("div", "ws-selbar__acts");
    const keepReason = keepProblem(sel);
    const exclReason = list.every((x) => excludable(x)) ? null : "Exclude needs each value of the marks to be text, a whole number or true / false.";
    acts.append(
      act("Keep only", "check", () => applySelection(dash, s, "keep"), "keep", keepReason),
      act("Exclude", "close", () => applySelection(dash, s, "exclude"), "exclude", exclReason));
    if (!many) acts.append(act("View data", "eye", () => viewData(dash, s, true), "data")); // the rows of one mark: the server reads a mark's keys together (AND), not several marks (OR)
    // URL action: open the sheet's link for the selected value (new tab, noopener, https only).
    if (!many && s.urlAction && !templateError(s.urlAction.template)) {
      const go = act(`${s.urlAction.label} ↗`, "link", () => {
        const now = buildActionUrl(s.urlAction.template, sel.value);
        if (now.error) { toast(now.error, "danger"); return; }
        window.open(now.url, "_blank", "noopener,noreferrer");
      }, "link");
      go.classList.add("ws-select__link");
      const r = buildActionUrl(s.urlAction.template, sel.value);
      go.title = r.url ?? r.error;
      acts.append(go);
    }
    // Parameter action: write the selected value into the sheet's parameter (checked like any edit).
    const pa = !many && s.paramAction && parameters.find((p) => p.id === s.paramAction.param);
    if (pa) {
      const set = act(`Set ${pa.name}`, "param", () => {
        const r = applyParamAction(s.paramAction, parameters, sel.value);
        if (!r.ok) { toast(r.error, "danger"); return; }
        updateParameter(r.id, { value: r.value });
        toast(`${r.name} set to ${r.value}.`, "info");
      }, "param");
      set.classList.add("ws-select__param");
      set.title = `Set the parameter ${pa.name} to ${sel.value}`;
      acts.append(set);
    }
    const what = el("span", "ws-selbar__what", sum.text);
    what.title = sum.text;
    const row = el("div", "ws-select"); // the chip's old root class, present only while something is selected
    row.dataset.n = String(acts.children.length); // how many actions: the narrow-card rules hide labels sooner for more
    row.append(el("span", "ws-selbar__count", sum.title), what, acts, clear);
    barEl.append(row);
    if (heldFk) barEl.querySelector(`[data-fk="${heldFk}"]`)?.focus({ preventScroll: true });
  }

  // --- drill-down hierarchy ------------------------------------------
  // Drop dimension fields (from one table) onto the Drill-down lane to declare an ordered hierarchy;
  // with ≥2 levels the chart groups by the current level and a click drills one level finer (see
  // selectHandler → drillDown). Each pinned ancestor rides along as a bound-parameter filter.
  function addDrillLevel(dash, f) {
    const refused = refusal(f, "drill");
    if (refused) { toast(refused, "info"); return; }
    const s = dash.sheet;
    const d = s.drill ?? (s.drill = { levels: [], depth: 0, path: [] });
    if (d.levels.length && (d.levels[0].db !== f.db || d.levels[0].table !== f.table)) {
      toast("Drill levels must all come from one table.", "info");
      return;
    }
    if (d.levels.some((l) => l.column === f.column)) return; // a level can't repeat
    if (d.levels.length >= LIMITS.drillLevels) {
      toast(`A drill hierarchy can have at most ${LIMITS.drillLevels} levels.`, "info");
      return;
    }
    d.levels.push({ db: f.db, table: f.table, column: f.column, category: f.category });
    d.depth = 0; d.path = []; // redefining the hierarchy resets the descent to the top level
    commit(dash, s);
  }

  // A level pill: ordinal + table.column, removable. Editing the levels resets the descent.
  function drillLevelPill(dash, s, level, i) {
    const remove = () => {
      s.drill.levels.splice(i, 1);
      if (!s.drill.levels.length) s.drill = null;
      else { s.drill.depth = 0; s.drill.path = []; }
      commit(dash, s);
    };
    const p = pill(`${i + 1}. ${level.table}.${level.column}`, remove);
    p.classList.add("ws-pill--drill");
    return p;
  }

  // Breadcrumb + drill-up. Crumb j targets depth j: "All" (top) then each pinned ancestor value; the
  // crumb at the current depth is inert. the Up button ascends one level. Clicking a crumb truncates the path.
  function drillChip(dash, s) {
    const d = s.drill;
    const wrap = el("div", "ws-drill");
    wrap.append(iconSpan("ws-drill__icon", "drill"), el("span", "ws-select__label", "Drill"));
    const crumbs = el("div", "ws-drill__crumbs");
    const labels = ["All", ...(d.path ?? []).map((p) => p.label)];
    labels.forEach((text, j) => {
      if (j) crumbs.append(el("span", "ws-drill__sep", "›"));
      if (j === d.depth) {
        crumbs.append(el("span", "ws-drill__crumb is-current", text));
      } else {
        const b = makeButton(text, "ws-drill__crumb");
        b.addEventListener("click", () => drillTo(d, dash, s, j));
        crumbs.append(b);
      }
    });
    wrap.append(crumbs);
    const showing = d.levels[Math.min(d.depth, d.levels.length - 1)]?.column;
    wrap.append(el("span", "ws-drill__level", `Showing: ${showing}`));
    if (d.depth < d.levels.length - 1) wrap.append(el("span", "ws-drill__hint", "Click a bar to drill down."));
    const up = makeButton("Up", "ws-drill__crumb ws-drill__up");
    up.prepend(icon("chevron", { size: 14 }));
    up.firstChild.classList.add("icon--up");
    up.disabled = d.depth === 0;
    up.setAttribute("aria-label", "Drill up one level");
    up.addEventListener("click", () => drillTo(d, dash, s, d.depth - 1));
    wrap.append(up);
    return wrap;
  }

  // Jump to depth j (clamped): pin values above it stay, the rest are dropped.
  function drillTo(d, dash, s, j) {
    d.depth = Math.max(0, Math.min(j, d.levels.length - 1));
    d.path = (d.path ?? []).slice(0, d.depth);
    commit(dash, s);
  }

  // Descend one level, pinning the clicked value of the current level. A no-op at the finest level.
  function drillDown(rawValue) {
    const dash = activeWorksheet();
    if (!dash) return;
    const s = dash.sheet;
    if (!isDrillActive(s)) return;
    const d = s.drill;
    if (d.depth >= d.levels.length - 1) return; // nothing finer to drill into
    const fmtCat = makeCategoryFormatter(s.format ?? defaultFormat());
    d.path = [...(d.path ?? []).slice(0, d.depth), { column: d.levels[d.depth].column, value: rawValue, label: labelOf(metaOf(d.levels[d.depth]), rawValue, fmtCat) }];
    d.depth += 1;
    s.selection = null; // a drill supersedes any mark selection
    commit(dash, s);
  }

  // --- format panel --------------------------------------------------
  // A collapsible row of presentation controls that never touch the query (except Top-N, which
  // caps the LIMIT). All state lives on sheet.format so it persists for the session (O1).
  // Re-run the query against ClickHouse, bypassing the result cache (data may have changed).
  const latestChecked = new Set(); // sheets whose period's latest day was re-read this session (Refresh re-reads it)
  function refreshButton(dash) {
    const btn = iconButton("refresh", "Refresh");
    btn.title = "Re-run the query against ClickHouse";
    btn.addEventListener("click", () => {
      const p = dash.sheet.period;
      if (p?.anchor === "latest") readLatest(dash, p);
      sheetView.refresh();
    });
    return btn;
  }

  // The Analytics card toggle (like Format) and the card itself.
  function analyticsToggle() {
    const btn = iconButton("insights", "Analytics");
    btn.className = `iconbtn ws-viewbar__btn${analyticsOpen ? " is-active" : ""}`;
    btn.setAttribute("aria-pressed", String(analyticsOpen));
    btn.setAttribute("aria-expanded", String(analyticsOpen));
    btn.title = "Analytics";
    btn.addEventListener("click", () => { analyticsOpen = !analyticsOpen; if (analyticsOpen) { openTool = null; formatOpen = false; } renderShelves(); });
    return btn;
  }
  function analyticsPanel(dash, s) {
    const a = { ...defaultAnalytics(), ...(s.analytics ?? {}) };
    const set = (patch) => { s.analytics = { ...a, ...patch }; commit(dash, s); };
    const panel = el("div", "ws-format ws-analytics");
    panel.append(el("span", "ws-shelf__label", "Analytics"));
    const items = itemsFor(s.chartType);
    if (items.length) {
      const toggle = (id) => {
        s.analytics = itemActive(a, id) ? removeItem(a, id) : addItem(a, id); commit(dash, s);
        headEl.querySelector(`.ws-ana-item[data-item="${id}"]`)?.focus(); // the re-render replaced this button
      };
      analyticsDrop = (id) => { if (items.some((i) => i.id === id) && !itemActive(a, id)) { s.analytics = addItem(a, id); commit(dash, s); } }; // already on: no edit
      const row = el("div", "ws-ana-items");
      for (const it of items) {
        const on = itemActive(a, it.id);
        const b = makeButton(it.label, `ws-ana-item${on ? " is-active" : ""}`);
        b.prepend(icon(it.icon, { size: 14 }));
        if (on) b.append(icon("check", { size: 14 })); // on is shown by the check, not by colour alone
        b.draggable = true;
        b.setAttribute("aria-pressed", String(on));
        b.dataset.item = it.id;
        b.addEventListener("click", () => toggle(it.id));
        b.addEventListener("dragstart", (e) => { e.dataTransfer.setData(ANALYTICS_MIME, it.id); e.dataTransfer.effectAllowed = "copy"; });
        b.addEventListener("dragend", () => { chartEl.classList.remove("is-over"); overDepth = 0; });
        row.append(b);
      }
      panel.append(row);
    }
    const isTable = s.chartType === "table" || s.chartType === "text";
    if (ANALYTICS_TYPES.has(s.chartType)) {
      panel.append(fmtSelect("Reference line", REF_CHOICES, a.ref.kind, (v) => set({ ref: { kind: v, ...(v === "constant" ? { value: a.ref.value ?? 0 } : {}), ...(a.ref.measure ? { measure: a.ref.measure } : {}) } })));
      const shown = planMeasures(s).filter((e) => e.role === "shelf").map((e) => measureName(e.field));
      if (a.ref.kind !== "none" && a.ref.kind !== "constant" && shown.length > 1)
        panel.append(fmtSelect("of", shown.map((n, i) => [i, n]), a.ref.measure ?? 0, (v) => set({ ref: { ...a.ref, measure: Number(v) } })));
      if (a.ref.kind === "constant") {
        const numParams = parameters.filter((p) => p.type === "number");
        const bound = numParams.some((p) => p.id === a.ref.param) ? a.ref.param : "";
        if (bound) panel.append(fmtSelect("at", [["", "A typed value"], ...numParams.map((p) => [p.id, `Parameter: ${p.name}`])], bound, (v) => set({ ref: { ...(a.ref.measure ? { measure: a.ref.measure } : {}), kind: "constant", value: a.ref.value ?? 0, ...(v ? { param: v } : {}) } })));
        else {
          panel.append(fmtNumber("at", a.ref.value, "0", (v) => set({ ref: { ...(a.ref.measure ? { measure: a.ref.measure } : {}), kind: "constant", value: v ?? 0 } })));
          if (numParams.length) panel.append(fmtSelect("or follow", [["", "none"], ...numParams.map((p) => [p.id, p.name])], "", (v) => set({ ref: { ...(a.ref.measure ? { measure: a.ref.measure } : {}), kind: "constant", value: a.ref.value ?? 0, ...(v ? { param: v } : {}) } })));
        }
      }
      panel.append(fmtSelect("Band", BAND_CHOICES, bandChoice(a.band), (v) => set({ band: bandFromChoice(v, a.band) })));
      if (a.band?.kind === "percentile" && bandChoice(a.band) === "pcustom") { // typed percentiles: an invalid pair is refused with a message, never clamped
        const setPct = (patch) => { const nb = { ...a.band, ...patch }, err = percentileError(nb.lo, nb.hi); if (err) { toast(err, "danger"); return false; } set({ band: nb }); };
        panel.append(fmtNumber("low percentile", a.band.lo, "5", (v) => setPct({ lo: v })));
        panel.append(fmtNumber("high percentile", a.band.hi, "95", (v) => setPct({ hi: v })));
      }
      else if (a.band && !a.band.kind) {
        const numParams = parameters.filter((p) => p.type === "number");
        const setEnd = (end, patch) => set({ band: { ...a.band, ...patch } });
        const nowOf = (id) => { const v = Number(numParams.find((p) => p.id === id)?.value); return Number.isFinite(v) ? v : undefined; }; // unbinding keeps the number the end showed
        for (const [end, label] of [["from", "from"], ["to", "to"]]) { // each end: a typed number, or follows a number parameter
          const pk = `${end}Param`, bound = numParams.some((p) => p.id === a.band[pk]) ? a.band[pk] : "";
          const unbind = { [pk]: undefined };
          if (bound) panel.append(fmtSelect(label, [["", "A typed value"], ...numParams.map((p) => [p.id, `Parameter: ${p.name}`])], bound, (v) => setEnd(end, v ? { [pk]: v } : { ...unbind, [end]: nowOf(bound) ?? a.band[end] })));
          else {
            panel.append(fmtNumber(label, a.band[end], "0", (v) => setEnd(end, { [end]: v ?? 0 })));
            if (numParams.length) panel.append(fmtSelect(`${label} follows`, [["", "none"], ...numParams.map((p) => [p.id, p.name])], "", (v) => setEnd(end, v ? { [pk]: v } : unbind)));
          }
        }
      }
      if (a.band && a.band.kind && shown.length > 1 && !(a.ref.kind !== "none" && a.ref.kind !== "constant")) // the band reads the chosen measure (typed ranges read none)
        panel.append(fmtSelect("of", shown.map((n, i) => [i, n]), a.ref.measure ?? 0, (v) => set({ ref: { ...a.ref, measure: Number(v) } })));
      panel.append(fmtSelect("Trend", TREND_CHOICES, a.trend, (v) => set({ trend: v })));
      if ((a.trend !== "none" || a.forecast > 0 || a.forecastParam) && shown.length > 1) // the trend and forecast read the chosen measure
        panel.append(fmtSelect("trend of", shown.map((n, i) => [i, n]), a.trendMeasure ?? 0, (v) => set({ trendMeasure: Number(v) || undefined })));
      if (s.chartType === "line" || s.chartType === "area") {
        const numParams = parameters.filter((p) => p.type === "number"), bound = numParams.some((p) => p.id === a.forecastParam) ? a.forecastParam : "";
        panel.append(fmtSelect("Forecast", [...FORECAST_CHOICES, ...numParams.map((p) => [`param:${p.id}`, `Parameter: ${p.name}`])], bound ? `param:${bound}` : a.forecast,
          (v) => (v.startsWith("param:") ? set({ forecastParam: v.slice(6) }) : set({ forecast: Number(v), forecastParam: undefined }))));
      }
      panel.append(el("span", "ws-shelf__note", "Lines and bands read the chosen measure over the rows shown (the “Other” remainder is left out); trend and forecast read the measure chosen under “trend of” (the first by default), in category order. A forecast extends the trend (linear if none is picked)."));
    } else if (isTable) {
      panel.append(fmtCheck("Grand totals", a.totals.grand, (v) => set({ totals: { ...a.totals, grand: v } })),
        fmtCheck("Subtotals", a.totals.sub, (v) => set({ totals: { ...a.totals, sub: v } })),
        el("span", "ws-shelf__note", "Sums and counts add up; min / max take the min / max; averages and distinct counts can't be totalled from their parts — they show —."));
    } else {
      panel.append(el("span", "ws-shelf__note", "Analytics work on Bar, Line and Area charts, and totals on Table / Text."));
    }
    return panel;
  }

  function formatToggle() {
    const btn = iconButton("paint", "Format");
    btn.className = `iconbtn ws-viewbar__btn${formatOpen ? " is-active" : ""}`;
    btn.setAttribute("aria-pressed", String(formatOpen));
    btn.title = "Format";
    btn.setAttribute("aria-expanded", String(formatOpen));
    btn.addEventListener("click", () => { formatOpen = !formatOpen; if (formatOpen) { openTool = null; analyticsOpen = false; } renderShelves(); });
    return btn;
  }
  // --- export --------------------------------------------------------
  // A small menu offering the chart image (PNG/SVG from the live ECharts instance) and the rows behind
  // it as CSV (the bounded, identifier-safe /api/query/export.csv). Image export needs a chart instance
  // (Table/KPI render as native DOM, so it isn't offered there).
  function exportControl(dash, s) {
    const wrap = el("div", "menu ws-export");
    const btn = iconButton("export", "Export");
    btn.title = "Export";
    const menu = el("div", "menu__list");
    menu.setAttribute("role", "menu");
    menu.hidden = true;

    const item = (glyph, label, on) => {
      const b = el("button", "menu__item"); b.type = "button"; b.setAttribute("role", "menuitem");
      b.append(icon(glyph), document.createTextNode(label));
      b.addEventListener("click", on);
      return b;
    };
    menu.append(
      item("chart-bar", "PNG image", () => exportImage(dash, s, "png")),
      item("chart-bar", "SVG image", () => exportImage(dash, s, "svg")),
      item("table", "CSV data", () => exportCsvRows(dash, s)),
      item("eye", "View data", () => viewData(dash, s, false)),
      item("print", "Print / PDF…", () => printView(dash, s)),
      item("export", "Workbook (JSON)", () => bus.dispatchEvent(new Event("workbook:export"))), // the whole workbook as a file (Workbook/workbook.js)
      item("import", "Import workbook…", () => bus.dispatchEvent(new Event("workbook:import"))), // a workbook-level action: it lives with Export, not in every view bar
    );
    wireMenu(btn, menu, { signal: headerAbort?.signal }); // click toggles; Esc/outside/item click close; arrows move
    wrap.append(btn, menu);
    return wrap;
  }

  // --- worksheet chrome: sheet actions, title / caption, status bar ---
  // The ⋯ menu: Swap Rows ↔ Columns, Clear sheet…, Fit (radio), Show title.
  function sheetActions(dash, s) {
    const wrap = el("div", "menu ws-actions");
    const btn = iconButton("more", "Sheet actions");
    btn.title = "Sheet actions";
    const menu = el("div", "menu__list");
    menu.setAttribute("role", "menu");
    menu.hidden = true;
    const item = (label, on, glyph) => {
      const b = el("button", "menu__item"); b.type = "button"; b.setAttribute("role", "menuitem");
      b.append(icon(glyph), document.createTextNode(label));
      b.addEventListener("click", on);
      return b;
    };
    const fit = s.format?.fit ?? "standard";
    menu.append(
      item("Swap Rows and Columns", () => swapShelves(dash, s), "swap"),
      item("Clear sheet…", () => clearSheet(dash, s), "close"),
      el("div", "menu__sep"), el("div", "menu__heading", "Fit"),
      ...[["standard", "Standard"], ["width", "Fit width"], ["height", "Fit height"], ["entire", "Entire view"]].map(([v, t]) =>
        tickItem(t, fit === v, "menuitemradio", () => { s.format = { ...(s.format ?? defaultFormat()), fit: v }; commit(dash, s); })),
      el("div", "menu__sep"),
      tickItem("Show title and caption", s.showTitle !== false, "menuitemcheckbox", () => { s.showTitle = s.showTitle === false; commit(dash, s); }),
      aggregateMeasuresItem(dash, s),
    );
    wireMenu(btn, menu, { signal: headerAbort?.signal });
    wrap.append(btn, menu);
    return wrap;
  }
  // Aggregate Measures (Tableau's Analysis menu): ticked = measures are aggregated per group; unticked = one mark per source row. Only the point
  // charts draw per-row marks (isDisaggregated), so on any other type it stays ticked and disabled, with the reason as its tooltip.
  function aggregateMeasuresItem(dash, s) {
    const b = tickItem("Aggregate Measures", !isDisaggregated(s), "menuitemcheckbox", () => {
      if (s.disaggregate === true) delete s.disaggregate; else s.disaggregate = true;
      commit(dash, s);
    });
    if (!DISAGGREGATE_TYPES.has(s.chartType)) {
      b.disabled = true;
      b.title = "Turning Aggregate Measures off draws one mark per row. It needs a Scatter, Square or Circle chart.";
    } else b.title = "Off: one mark per row of the data instead of one per group. Large tables show their first 5,000 rows.";
    return b;
  }
  function swapShelves(dash, s) {
    [s.columns, s.rows] = [s.rows, s.columns];
    normaliseShelf(s, "columns"); normaliseShelf(s, "rows");
    choicesFor = null; calcFor = null;
    commit(dash, s);
  }
  async function clearSheet(dash, s) {
    if (dashboardHasContentSheet(s) && !(await confirmDestructive("Clear this sheet? Fields, filters, marks and format go.", { confirmText: "Clear" }))) return;
    const fresh = freshSheet(); // a cleared sheet starts as a new one does (the colour scale Automatic)
    fresh.chartType = s.chartType;
    choicesFor = null; calcFor = null; openTool = null;
    Object.keys(s).forEach((k) => delete s[k]);
    Object.assign(s, fresh);
    commit(dash, s);
  }
  const dashboardHasContentSheet = (s) => Boolean(s.columns.length || s.rows.length || s.filters.length || s.color?.length || s.period || s.drill || s.pages);
  // The automatic caption: "sum amount by customers.name, customers.country · 2 filters".
  const autoCaption = (s) => captionText(s, { measureName, nameOf });
  // Title (the tab name: saving a new one renames the tab) and caption (defaults to autoCaption): click to edit, Enter saves,
  // Esc cancels; an empty value goes back to the automatic one.
  function titleBlock(dash, s) {
    const box = el("div", "ws-titleblock");
    const editable = (tag, cls, value, auto, max, key, label) => {
      const b = el("button", `ws-titleblock__btn ${cls}${value ? "" : " is-auto"}`);
      b.type = "button";
      b.append(el(tag, null, value || auto || (key === "caption" ? "Add a caption" : "")));
      b.title = `Edit the ${label}`;
      b.setAttribute("aria-label", `${label}: ${value || auto || "none"} — edit`);
      b.addEventListener("click", () => {
        const input = el("input", `input ws-titleblock__input ${cls}`);
        input.value = value ?? ""; input.placeholder = auto || label[0].toUpperCase() + label.slice(1); input.maxLength = max;
        input.setAttribute("aria-label", label);
        b.replaceWith(input); input.focus(); input.select();
        let done = false;
        const finish = (save) => {
          if (done) return; done = true;
          if (!save) { renderShelves(); return; }
          const v = input.value.trim();
          if (key === "title" && v && v !== auto) { renameTab(dash.id, v.slice(0, max)); renderShelves(); return; } // the title is the tab's name: the tab strip follows (renameTab also clears sheet.title)
          s[key] = v && v !== auto ? v.slice(0, max) : null;
          commit(dash, s);
        };
        input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); finish(true); } else if (e.key === "Escape") { e.preventDefault(); finish(false); } });
        input.addEventListener("blur", () => finish(true));
      });
      return b;
    };
    box.append(editable("h2", "ws-titleblock__title", s.title, dash.name, LIMITS.tabName, "title", "Title"),
      editable("p", "ws-titleblock__caption", s.caption, autoCaption(s), 300, "caption", "Caption"));
    return box;
  }
  // The status bar under the chart: marks, rows × columns, the selection.
  let lastQueriedAt = null;
  let lastRowsOf = null;
  const sliderSpans = new Map(); // `${sheetId}:${measure index}` -> the widest span seen, so narrowing a range never shrinks its track
  let lastCached = false; // the drawn result came from the server cache → noted in "How this is computed"
  function setStatusBar(s, result) {
    const bar = document.getElementById("ws-statusbar");
    if (!bar) return;
    lastCached = Boolean(result?.cached);
    lastRowsOf = result?.rows ? { sheetId: s?.id, rows: result.rows } : null; // the measure filter's range slider reads its span from here
    lastQueriedAt = result?.queriedAt ?? null; // a query that is starting, failed or was cancelled has no update time
    if (!result) { bar.replaceChildren(); syncStatusBar(); return; }
    bar.textContent = [statusText(s, result), updatedText(lastQueriedAt)].filter(Boolean).join(" · ");
    syncStatusBar();
  }
  // The status line and the selection bar share one slot under the chart (same reserved height): the bar shows while something is selected, the status line otherwise (when it has text).
  function syncStatusBar() {
    const bar = document.getElementById("ws-statusbar"), selbar = document.getElementById("ws-selbar");
    if (bar) toggle(bar, Boolean(bar.textContent) && !(selbar && !selbar.hidden));
  }

  // --- presentation: full screen + print ------------------------------
  const card = chartEl.closest(".ws-chart-card");
  const isFull = () => document.fullscreenElement === card || card.classList.contains("is-presenting");
  // Full screen shows the chart card alone (view bar kept — Esc or the button leaves). Uses the browser's
  // Fullscreen API; where that's refused, a fixed overlay with the same look and an Esc handler.
  function fullScreenButton() {
    const on = isFull();
    const btn = iconButton(on ? "collapse" : "expand", on ? "Exit full screen" : "Full screen");
    btn.className = `iconbtn ws-viewbar__btn${on ? " is-active" : ""}`;
    btn.setAttribute("aria-pressed", String(on));
    btn.title = on ? "Exit full screen (Esc)" : "Full screen";
    btn.addEventListener("click", () => toggleFullScreen());
    return btn;
  }
  async function toggleFullScreen() {
    if (isFull()) {
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      card.classList.remove("is-presenting");
    } else {
      try { await card.requestFullscreen(); }
      catch { card.classList.add("is-presenting"); }
    }
    renderShelves();
  }
  function initPresentation() {
    document.addEventListener("fullscreenchange", () => { if (isWorksheetActive()) renderShelves(); });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && card.classList.contains("is-presenting") && !e.defaultPrevented) {
        card.classList.remove("is-presenting"); renderShelves();
      }
    });
    bus.addEventListener("view:changed", () => {
      if (card.classList.contains("is-presenting")) card.classList.remove("is-presenting");
      if (document.fullscreenElement === card) document.exitFullscreen().catch(() => {});
    });
    // Print: a header naming the worksheet, its filters / range and the notice; the chart drawn at page
    // size (print.css rules in dashboard.css hide everything else). Removed after printing.
    window.addEventListener("beforeprint", () => { if (isWorksheetActive()) beginPrint(); });
    window.addEventListener("afterprint", endPrint);
  }
  let printHead = null;
  function beginPrint() {
    const dash = activeWorksheet();
    if (!dash || printHead) return;
    const s = dash.sheet;
    printHead = el("div", "ws-print-head");
    printHead.append(el("h1", "ws-print-head__title", s.title || dash.name));
    if (s.showTitle !== false) printHead.append(el("p", "ws-print-head__line", s.caption || autoCaption(s)));
    const lines = [];
    const range = s.period ? periodNotice(s, null) : null;
    if (range) lines.push(`Date range: ${s.period.table}.${s.period.column} — ${range}`);
    for (const f of s.filters.filter((x) => checkFilter(x).state === "ok"))
      lines.push(f.op === "notmark" ? `Filter: ${markExcludeWords(f.marks)} excluded` : `Filter: ${nameOf(f)} ${f.op === "notin" ? OP_LABELS.notin : f.op} ${f.values ? f.values.join(f.op === "between" ? " – " : ", ") : f.value}`);
    if (noticeEl && !noticeEl.hidden && noticeEl.textContent) lines.push(noticeEl.textContent);
    lines.push(...calcDefinitionLines(s, calculations, appliedShared()).map((l) => `Calculation: ${l}`));
    const updated = updatedText(lastQueriedAt);
    if (updated) lines.push(updated);
    lines.push(`Printed ${dateTimeIn(Date.now())} (${offsetLabel()})`);
    for (const l of lines) printHead.append(el("p", "ws-print-head__line", l));
    card.prepend(printHead);
    sizeChart(chartEl, { width: 1000, height: 560 });
  }
  function endPrint() {
    printHead?.remove(); printHead = null;
    sizeChart(chartEl, null);
  }
  function printView() { window.print(); }

  async function exportImage(dash, s, kind) {
    if (!hasChartInstance(chartEl)) { toast("This view has no chart image to export — switch to a chart type (Table/KPI export as CSV).", "info"); return; }
    try {
      const out = await exportChart(chartEl, kind);
      if (!out) { toast(kind === "png" ? "Couldn't rasterise the chart — try SVG." : "Nothing to export yet.", "danger"); return; }
      downloadBlob(out.blob, `${exportBaseName(dash)}.${out.ext}`);
    } catch { toast("Image export failed.", "danger"); }
  }

  // View data: the raw rows of the view's base table behind the current view, or behind the selected mark
  // (rows-model.js decides what applies; whatever can't is named in the dialog).
  function viewData(dash, s, ofMark) {
    const problem = calcProblem(s, calcFieldCtx(), appliedShared());
    if (problem) { toast(problem, "danger"); return; }
    const plan = buildPlan({ ...s, selection: null }); // the mark is added back as a plain `=`, whatever Keep / Exclude did
    if (!plan) { toast("Add fields before viewing data.", "info"); return; }
    const base = firstMeasureTable(planMeasures(s)) ?? plan.from; // the fact table behind the numbers, else the first dimension's table (D95)
    if (sourceOfTable(entities, base.db, base.table)) { toast("View data reads one table's rows — it isn't available for a union or unpivot yet.", "info"); return; }
    const { request, notes } = buildRowsRequest({ plan, base, selection: ofMark ? s.selection : null, castOf });
    const sql = customSqlOf(entities, base.db, base.table); // a card with custom SQL: its own query, read as a derived table
    if (sql) request.source = sqlWire(base.db, base.table, sql);
    openRowsDialog({ title: viewDataTitle(base, ofMark ? s.selection.label : undefined), subtitle: `${request.db}.${request.table}`, request, notes, filename: `${exportBaseName(dash)}-data` });
  }

  async function exportCsvRows(dash, s) {
    if (STAT_SINGLE_TABLE.has(s.chartType)) { toast("CSV export isn't available for histogram / box plot yet — export the chart image instead.", "info"); return; }
    const problem = calcProblem(s, calcFieldCtx(), appliedShared());
    if (problem) { toast(problem, "danger"); return; }
    const view = buildPlan(s);
    if (!view) { toast("Add fields from related tables before exporting.", "info"); return; }
    // The whole result (up to 100,000 rows), not just what the view shows: no Top-N, no paging.
    const plan = { ...exportPlan(s, view), limit: LIMITS.exportRows, offset: undefined, withTotal: undefined, otherBucket: undefined };
    try {
      const csv = await api.exportCsv(plan);
      downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `${exportBaseName(dash)}.csv`);
    } catch (err) { toast(err.message, "danger"); }
  }

  function formatPanel(dash, s) {
    panelScale = null; // the scale controls live in the Color flyout (colourEditor sets it): nothing for the header to refresh
    const f = s.format ?? (s.format = defaultFormat());
    const isChart = CHART_LIKE.has(s.chartType);              // pie/donut/scatter/… get legend etc.
    const hasAxes = isChart && !NO_AXES.has(s.chartType);
    const set = (patch) => { s.format = { ...f, ...patch }; commit(dash, s); };

    const panel = el("div", "ws-format");
    panel.append(el("span", "ws-shelf__label", "Format"));
    // Number/date formats apply to every view (chart, crosstab, KPI).
    panel.append(
      fmtSelect("Number", [["auto", "Auto"], ["compact", "Compact"], ["currency", "Currency"], ["percent", "Percent"]],
        f.numberFormat, (v) => set({ numberFormat: v })),
      ...(f.numberFormat === "currency" ? [currencyPicker(f, set)] : []),
      fmtSelect("Decimals", [["null", "Auto"], ["0", "0"], ["1", "1"], ["2", "2"], ["3", "3"]],
        f.decimals ?? "null", (v) => set({ decimals: v === "null" ? null : Number(v) })),
      fmtSelect("Dates", [["auto", "Auto"], ["date", "Date"], ["month", "Month"], ["year", "Year"], ["datetime", "Date+time"]],
        f.dateFormat, (v) => set({ dateFormat: v })),
    );
    // Scorecard: a KPI's target, and which way a change counts as good when a comparison runs.
    if (TARGET_TYPES.has(s.chartType))
      panel.append(fmtText("Target", f.target == null ? "" : String(f.target), (v) => {
        if (v == null) { set({ target: null }); return; }
        const r = number(v);
        if (!r.ok) { toast(r.error, "danger"); return; }
        set({ target: r.value });
      }));
    if (s.chartType === "bullet") { // a measure on the shelf supplies each category's target
      const names = planMeasures(s).filter((e) => e.role === "shelf").map((e) => measureName(e.field));
      if (f.targetMeasure != null && effectiveTargetMeasure(f.targetMeasure, names.length) == null) f.targetMeasure = null; // stale: that measure is gone
      const choices = targetChoices(names);
      if (choices.length) panel.append(fmtSelect("Target field", [["null", "None (use Target)"], ...choices], f.targetMeasure ?? "null",
        (v) => set({ targetMeasure: v === "null" ? null : Number(v) })));
    }
    if (s.chartType === "gantt") panel.append(fmtSelect("Length", GANTT_LENGTH_CHOICES, f.ganttLength ?? "length", (v) => set({ ganttLength: v })));
    if (s.chartType === "heatmap") panel.append(fmtSelect("Shape", HEATMAP_SHAPE_CHOICES, f.heatmapShape ?? "square", (v) => set({ heatmapShape: v })));
    const vertical = chartOrientation(s) !== "horizontal"; // a dimension on Rows draws horizontal bars-style: a right axis needs the category along the bottom
    if (dualAxisAllowed(s.chartType)) {
      const dualBox = fmtCheck("Dual axis", f.dualAxis, (v) => set({ dualAxis: v }));
      if (!vertical) { dualBox.querySelector("input").disabled = true; dualBox.title = "Dual axis needs the dimension on Columns."; }
      panel.append(dualBox);
    }
    if (s.chartType === "combo" || (vertical && dualAxisOn(s.chartType, f, planMeasures(s).length))) {
      if (s.chartType === "combo") panel.append(fmtSelect("Right-axis marks", SECONDARY_CHOICES, f.secondaryType ?? "line", (v) => set({ secondaryType: v })));
      panel.append(fmtCheck("Synchronise axes", f.syncAxes, (v) => set({ syncAxes: v })));
    }
    if (!STAT_SINGLE_TABLE.has(s.chartType))
      panel.append(fmtCheck("Approximate (faster)", f.approximate, (v) => set({ approximate: v })));
    panel.append(fmtSelect("Background", BACKGROUND_CHOICES, f.background ?? "none", (v) => set({ background: v })));
    if (isChart || s.chartType === "table" || s.chartType === "text") panel.append(fmtSelect("Font", FONT_CHOICES, f.font ?? "default", (v) => set({ font: v })));
    if (s.chartType === "table" || s.chartType === "text") {
      const tot = { grand: false, sub: false, ...(s.analytics?.totals ?? {}) }; // the same setting as Analytics → Totals
      const setTotals = (patch) => { s.analytics = { ...defaultAnalytics(), ...(s.analytics ?? {}), totals: { ...tot, ...patch } }; commit(dash, s); };
      panel.append(fmtCheck("Grand totals", tot.grand, (v) => setTotals({ grand: v })), fmtCheck("Subtotals", tot.sub, (v) => setTotals({ sub: v })));
      panel.append(fmtSelect("Align", TABLE_ALIGN_CHOICES, f.tableAlign ?? "auto", (v) => set({ tableAlign: v })),
        fmtSelect("Row height", TABLE_DENSITY_CHOICES, f.tableDensity ?? "standard", (v) => set({ tableDensity: v })),
        fmtSelect("Shading", TABLE_SHADE_CHOICES, f.tableShade ?? "none", (v) => set({ tableShade: v })),
        columnEditor(s),
        conditionalEditor(dash, s));
    }
    if (CLICK_TYPES.has(s.chartType)) { panel.append(linkActionEditor(dash, s)); panel.append(paramActionEditor(dash, s)); }
    // Chart-only controls.
    if (isChart) {
      panel.append(
        s.chartType === "histogram"
          ? fmtSelect("Bins", [["5", "5"], ["10", "10"], ["20", "20"], ["50", "50"], ["100", "100"]],
            f.topN ?? 20, (v) => set({ topN: Number(v) }))
          : fmtSelect((s.chartType === "pie" || s.chartType === "donut") && planDims(s).colourDims.length ? "Top N (sub-slices)" : "Top N", [["null", "All"], ["5", "5"], ["10", "10"], ["20", "20"], ["50", "50"], ["100", "100"],
              ...parameters.filter((p) => p.type === "number").map((p) => [`param:${p.id}`, `= ${p.name}`])],
            f.topNParam ? `param:${f.topNParam}` : f.topN ?? "null",
            (v) => (v.startsWith("param:") ? set({ topNParam: v.slice(6) }) : set({ topN: v === "null" ? null : Number(v), topNParam: undefined }))),
        ...(BUCKET_TYPES.has(s.chartType)
          ? [fmtSelect("Group dates", DATE_BUCKET_CHOICES, f.dateBucket ?? "auto", (v) => set({ dateBucket: v }))] : []),
        fmtSelect("Legend", [["auto", "Auto"], ["hidden", "Hidden"], ["top", "Top"], ["bottom", "Bottom"], ["left", "Left"], ["right", "Right"]],
          f.legend, (v) => set({ legend: v })),
      );
      if (hasAxes)
        panel.append(
          fmtText("X title", f.xTitle, (v) => set({ xTitle: v })),
          fmtText("Y title", f.yTitle, (v) => set({ yTitle: v })),
        );
    }
    return panel;
  }

  // Sort: an icon button (bars grading toward the sorted direction); its menu picks the field (dimensions + measures in play) and the direction.
  // The current order lives in the button's aria-label / title, never as text. Default: first field, ascending. Choosing re-runs the query (server ORDER BY).
  function sortControl(dash, s) {
    const wrap = el("div", "menu ws-pick ws-pick--sort");
    const targets = sortTargets(s);
    const sum = sortSummary(targets, s.sort);
    if (!sum) {
      // Nothing to sort yet: stays focusable (aria-disabled, never `disabled`) so its tip and a press both say why.
      const btn = iconButton("sort", "Sort — add a field to sort");
      btn.className = "iconbtn ws-viewbar__btn";
      btn.title = "Sort — add a field to sort";
      btn.setAttribute("aria-disabled", "true");
      btn.addEventListener("click", () => toast("Add a field to sort.", "info"));
      wrap.append(btn);
      return wrap;
    }
    const { current, dir } = sum;
    const dirName = dir === "desc" ? "descending" : "ascending";
    const btn = iconButton(`sort-bars-${dir}`, `Sort: ${current.label}, ${dirName}`);
    btn.className = "iconbtn ws-viewbar__btn";
    btn.title = `Sort: ${current.label}, ${dirName}`;
    const list = el("div", "menu__list"); list.setAttribute("role", "menu"); list.setAttribute("aria-label", "Sort"); list.hidden = true;
    list.append(el("div", "menu__heading", "Sort by"));
    for (const t of targets)
      list.append(radioItem(null, t.label, t === current, () => pickSort(dash, s, { by: t.id, dir })));
    list.append(menuSeparator());
    list.append(
      radioItem("sort-asc", "Ascending", dir === "asc", () => pickSort(dash, s, { by: current.id, dir: "asc" })),
      radioItem("sort-desc", "Descending", dir === "desc", () => pickSort(dash, s, { by: current.id, dir: "desc" })),
    );
    wrap.append(btn, list);
    wireMenu(btn, list, { signal: headerAbort.signal });
    return wrap;
  }
  function pickSort(dash, s, sort) {
    if (s.sort?.by === sort.by && (s.sort?.dir ?? "asc") === sort.dir) return;
    s.sort = sort;
    commit(dash, s);
    focusPicker("ws-pick--sort");
  }

  // Shared bits of the view-bar pickers.
  function caret() { const c = icon("chevron", { size: 14 }); c.classList.add("ws-pick__caret"); return c; }
  function menuSeparator() { const d = el("div", "menu__sep"); d.setAttribute("role", "separator"); return d; }
  // A menu row whose only state cue is a tick at the end: radio-style (Fit) or a toggle (Show title). No icon, no extra text.
  function tickItem(label, checked, role, on) {
    const b = el("button", "menu__item"); b.type = "button";
    b.setAttribute("role", role); b.setAttribute("aria-checked", String(checked));
    b.append(el("span", "menu__label", label));
    const tick = icon("check", { size: 14 }); tick.classList.add("menu__check");
    b.append(tick);
    b.addEventListener("click", on);
    return b;
  }
  function radioItem(glyph, label, checked, on) {
    const b = el("button", "menu__item"); b.type = "button";
    b.setAttribute("role", "menuitemradio"); b.setAttribute("aria-checked", String(checked));
    if (glyph) b.append(icon(glyph));
    b.append(el("span", "menu__label", label));
    const tick = icon("check", { size: 14 }); tick.classList.add("menu__check");
    b.append(tick);
    b.addEventListener("click", on);
    return b;
  }
  // A pick re-renders the chart head; put focus back on the (new) picker button.
  function focusPicker(cls) { headEl.querySelector(`.${cls} > button`)?.focus(); } // the picker's trigger is its first child

  function shelf(label, kind, pills, onDrop, note) {
    const reorderable = kind === "columns" || kind === "rows"; // only field shelves reorder
    const wrap = el("div", `ws-shelf ws-shelf--${kind}`);
    wrap.append(el("span", "ws-shelf__label", label));
    const zone = el("div", "ws-shelf__zone");
    if (!pills.length) zone.append(el("span", "ws-shelf__hint", "drop a field"));
    for (const p of pills) zone.append(p);
    if (note) zone.append(el("span", "ws-shelf__note", note));
    zone.addEventListener("dragover", (e) => {
      if (hasField(e) || (reorderable && hasPill(e))) { e.preventDefault(); zone.classList.add("is-over"); }
    });
    zone.addEventListener("dragleave", () => zone.classList.remove("is-over"));
    zone.addEventListener("drop", (e) => {
      zone.classList.remove("is-over");
      // A reorder dropped on empty zone space (not on a pill) appends to the end of this shelf.
      if (reorderable && hasPill(e)) {
        const pl = readPill(e);
        if (pl) { e.preventDefault(); moveField(pl.shelf, pl.index, kind, pills.length); }
        return;
      }
      const field = readField(e);
      if (field) { e.preventDefault(); onDrop(field); }
    });
    wrap.append(zone);
    return wrap;
  }

  // The context popup of a pill (right-click, the ContextMenu key, Shift+F10, Enter): focusable, found again after a re-render.
  function optionsOn(p, ctxId, label, entries) {
    p.tabIndex = 0; p.dataset.ctx = ctxId;
    p.title = "Right-click for options";
    wireContextMenu(p, entries, { label: `Options for ${label}`, returnFocus: () => shelvesEl.querySelector(`[data-ctx="${ctxId}"]`),
      avoid: () => (!toolFly.hidden && toolFly.contains(p) ? toolFly.getBoundingClientRect() : null) }); // a pill in the flyout: its menu opens beside it, not over its editor
  }
  // Give pill-options entries their actions: `run(id)` on select; `keep(id)` = act, then rebuild instead of closing; `custom[id]()` = a custom row's element.
  function bindEntries(list, run, { keep = () => false, custom = {} } = {}) {
    return list.map((e) => (e.type === "custom" ? { ...e, el: custom[e.id]() } : e.id ? { ...e, onSelect: () => run(e.id), keepOpen: keep(e.id) } : e));
  }

  function pill(text, onRemove, extra) {
    const p = el("div", "ws-pill");
    p.dataset.key = text;
    p.append(el("span", "ws-pill__text", text));
    if (extra) p.append(extra);
    const x = iconButton("close", "Remove field");
    x.addEventListener("click", onRemove);
    p.append(x);
    return p;
  }
  // The percent box beside a percentile aggregation. The pill stores a 0..1 fraction (`f.p`); a value that is not 0-100
  // is shown with its message and never stored, so the view keeps the last good percentile.
  function percentInput(dash, s, f, label) {
    const wrap = el("span", "ws-pill__pct");
    const input = el("input", "input ws-pill__val ws-pill__pctin");
    input.type = "text"; input.inputMode = "decimal"; input.maxLength = 10; input.autocomplete = "off";
    input.value = percentLabel(f.p);
    input.setAttribute("aria-label", `Percentile for ${label}, 0 to 100`);
    const unit = el("span", "ws-pill__unit", "%");
    unit.setAttribute("aria-hidden", "true");
    const err = el("span", "ws-pill__pcterr");
    err.id = `pcterr-${Math.random().toString(36).slice(2, 8)}`;
    err.setAttribute("role", "alert");
    err.hidden = true;
    const show = (bad) => {
      input.setAttribute("aria-invalid", String(bad));
      if (bad) input.setAttribute("aria-describedby", err.id); else input.removeAttribute("aria-describedby");
      err.hidden = !bad;
      err.replaceChildren(...(bad ? [icon("warning", { size: 12 }), document.createTextNode(PERCENT_MESSAGE)] : []));
    };
    input.addEventListener("input", () => show(!percent(input.value).ok));
    input.addEventListener("change", () => {
      const r = percent(input.value);
      show(!r.ok);
      if (r.ok && r.value !== f.p) { f.p = r.value; commit(dash, s); }
    });
    const box = el("span", "ws-pill__pctbox");
    box.append(input, unit);
    wrap.append(box, err);
    return wrap;
  }
  const spanKey = (s, f) => sliderKey(s.id, measureName({ ...f, agg: f.agg ?? "sum" }), planDims(s).keyOrder.map((d) => nameOf(d)));
  // The range slider under a "between" measure filter: two thumbs over the measure's span in the drawn result (widest span seen
  // kept per measure). Moving a thumb fills the From / To inputs; releasing it applies. No numbers to draw it over -> no slider.
  function havingSlider(s, f, label, inputs, apply) {
    const key = spanKey(s, f), index = planMeasures(s).filter((e) => e.role === "shelf").findIndex((e) => e.field === f);
    const rows = lastRowsOf && lastRowsOf.sheetId === s.id ? lastRowsOf.rows : [];
    const bounds = index >= 0 ? sliderBounds(rows, index, sliderSpans.get(key), f.having) : null;
    if (!bounds || bounds.max === bounds.min) return null;
    sliderSpans.set(key, bounds);
    const step = sliderStep(bounds), decimals = Math.max(0, -Math.floor(Math.log10(step)));
    const fmt = (v) => String(Number(Number(v).toFixed(decimals)));
    const [lo, hi] = sliderValues(bounds, f.having);
    const box = el("span", "ws-pill__slider");
    const mk = (value, aria) => {
      const r = el("input", "ws-pill__slider-input"); r.type = "range";
      r.min = bounds.min; r.max = bounds.max; r.step = step; r.value = value;
      r.setAttribute("aria-label", `${aria} for ${label}`);
      return r;
    };
    let timer = null;
    const a = mk(lo, "From slider"), b = mk(hi, "To slider");
    const sync = (moved) => {
      if (Number(a.value) > Number(b.value)) (moved === a ? b : a).value = moved.value; // thumbs never cross
      inputs[0].value = fmt(a.value); inputs[1].value = fmt(b.value);
    };
    for (const r of [a, b]) { r.addEventListener("input", () => sync(r)); r.addEventListener("change", () => { sync(r); clearTimeout(timer); timer = setTimeout(() => apply("between"), 500); }); } // a burst of arrow keys is one query
    box.append(a, b);
    return box;
  }
  // The measure filter in a measure pill's popup: a condition on the aggregated value of each group (SQL HAVING), in words —
  // "sum Sales | is at least | 1000". A number that isn't one is kept as typed and marked on its input; the plan leaves it out
  // and the notice says it was not applied.
  function havingEditor(dash, s, f, label) {
    const wrap = el("span", "ws-pill__having");
    const cur = f.having ?? { op: ">", value: "" };
    const chk = checkHaving(f.having);
    const lead = el("span", "ws-pill__havinglead", `Keep groups where ${label}`);
    const op = el("select", "select select--light ws-pill__havingop");
    op.setAttribute("aria-label", `Measure filter condition for ${label}`);
    for (const [v, words] of HAVING_OPS) op.add(new Option(words, v, false, v === cur.op));
    const row = el("span", "ws-pill__range");
    const inputs = [];
    const mk = (placeholder, aria, value) => {
      const i = el("input", "input ws-pill__val");
      i.type = "text"; i.inputMode = "decimal"; i.maxLength = 40; i.autocomplete = "off"; i.placeholder = placeholder; i.value = value ?? "";
      i.setAttribute("aria-label", `${aria} for ${label}`);
      inputs.push(i); return i;
    };
    if (cur.op === "between") row.append(mk("From", "From value", cur.values?.[0]), el("span", "ws-pill__range-sep", "and"), mk("To", "To value", cur.values?.[1]));
    else row.append(mk("Number", "Number", cur.value));
    const write = (opv) => {
      const next = opv === "between" ? { op: opv, values: [inputs[0]?.value ?? "", inputs[1]?.value ?? ""] } : { op: opv, value: inputs[0]?.value ?? "" };
      if (opv === "between" && cur.op !== "between") next.values = [inputs[0]?.value ?? "", ""];
      f.having = next; // an operator with no number yet is kept (it filters nothing until the number is typed); Clear removes it
      commit(dash, s);
    };
    op.addEventListener("change", () => write(op.value));
    for (const i of inputs) i.addEventListener("change", () => write(op.value));
    const clear = makeButton("Clear", "btn btn--quiet");
    clear.addEventListener("click", () => { delete f.having; sliderSpans.delete(spanKey(s, f)); commit(dash, s); });
    clear.hidden = !f.having;
    wrap.append(lead, op);
    if (cur.op === "between") {
      const slider = havingSlider(s, f, label, inputs, (opv) => write(opv));
      if (slider) wrap.append(slider);
    }
    wrap.append(row, clear);
    if (chk.state === "invalid") fieldError(inputs[chk.error?.startsWith("From must") || chk.error?.includes("To") ? 1 : 0] ?? inputs[0], chk.error);
    return wrap;
  }
  // A field pill on the Columns/Rows shelves. Its role (dimension vs measure) follows roleOf() but can
  // be flipped with the convert button — so a numeric field can group as a dimension, or a field can be
  // aggregated as a measure. A measure pill shows an aggregation picker (with countDistinct for unique
  // counts); a dimension pill just groups.
  function fieldPill(dash, s, shelfKey, f, i) {
    const label = nameOf(f); // the display name
    const remove = () => { s[shelfKey].splice(i, 1); commit(dash, s); };
    const isMeasure = roleOf(f) === "measure";
    const controls = el("span", "ws-pill__ctl"); // only the cast badge stays inline; every option lives in the context popup
    const calcPill = isCalcPill(f);
    // A calculated measure aggregates itself: only a row-level number (it carries `agg`) picks an aggregation, and only that
    // one may flip dimension <-> measure; an aggregate or non-number calculation has nothing to choose.
    const rowLevelNumber = !calcPill || (f.category === "numeric" && (f.role === "dimension" || Boolean(f.agg)));
    let aggOpts = null;
    if (isMeasure && (!calcPill || f.agg)) {
      aggOpts = calcPill ? CALC_AGGS : aggsFor(f.category); // a calculation never counts rows
      if (f.agg && !aggOpts.includes(f.agg)) {
        toast(`${f.agg} isn't available for ${label}; switched to ${aggOpts[0]}.`, "info");
        f.agg = aggOpts[0]; // keep the screen in step with the query
        delete f.p;
      }
      if (f.agg === "percentile" && !isFraction(f.p)) f.p = DEFAULT_PERCENTILE; // never send a percentile without its fraction
    }
    const temporal = !isMeasure && f.category === "temporal" && !calcPill; // a calculated dimension is never date-grouped
    const dateOnly = temporal && isDateOnlyColumn(f.db, f.table, f.column);
    const partChoices = DATE_PART_CHOICES.filter(([v]) => !(dateOnly && (v === "hour" || v === "hourOfDay")));
    const ctxId = `${shelfKey}:${i}`;
    const entries = () => bindEntries(fieldPillOptions({
      measure: isMeasure, aggs: aggOpts, agg: f.agg, roleFlip: rowLevelNumber, numeric: f.category === "numeric", tableCalc: isCalc(f.tableCalc),
      temporal, parts: partChoices, part: f.datePart, finer: temporal ? stepPart(f.datePart ?? "auto", 1, dateOnly) : null,
      coarser: temporal ? stepPart(f.datePart ?? "auto", -1, dateOnly) : null, dateLabelsAll: f.dateLabels === "all",
      choicesOk: !calcPill, // a calculated field has no field choices
    }), (id) => {
      if (id.startsWith("agg:")) {
        f.agg = id.slice(4);
        if (f.agg === "percentile") f.p = isFraction(f.p) ? f.p : DEFAULT_PERCENTILE; else delete f.p;
        commit(dash, s);
      } else if (id.startsWith("part:")) { f.datePart = id.slice(5); commit(dash, s); }
      // Continuous = measure, Discrete = dimension; picking the radio already selected changes nothing.
      else if (id === "dc:continuous" || id === "dc:discrete") { if ((id === "dc:continuous") !== isMeasure) setRole(dash, s, f, isMeasure ? "dimension" : "measure"); }
      else if (id === "role") setRole(dash, s, f, isMeasure ? "dimension" : "measure");
      else if (id === "finer" || id === "coarser") {
        const next = stepPart(f.datePart ?? "auto", id === "finer" ? 1 : -1, dateOnly);
        if (next) { f.datePart = next; commit(dash, s); }
      } else if (id === "labels") { f.dateLabels = toggleDateLabels(f.dateLabels); commit(dash, s); } // Show all (a slot and label per date) or Thin out
      else if (id === "tablecalc") { // a measure's quick table calculation (opens its editor)
        const open = calcFor && calcFor.shelf === shelfKey && calcFor.index === i;
        calcFor = open ? null : { shelf: shelfKey, index: i }; if (calcFor) { openTool = null; choicesFor = null; } formatOpen = false; renderShelves();
      } else if (id === "choices") { // alternative fields for this slot (opens the Choices editor)
        const open = choicesFor && choicesFor.shelf === shelfKey && choicesFor.index === i;
        choicesFor = open ? null : { shelf: shelfKey, index: i }; if (choicesFor) { openTool = null; calcFor = null; } formatOpen = false; renderShelves();
      }
    }, { keep: (id) => id === "agg:percentile" || id === "labels", custom: { percent: () => percentInput(dash, s, f, label), having: () => havingEditor(dash, s, f, measureName({ ...f, agg: f.agg ?? "sum" })) } });
    const cast = calcPill ? null : castOf(f);
    if (isMeasure && checkHaving(f.having).state !== "empty") { // the pill says it filters, in text and an icon (never colour alone)
      const bad = checkHaving(f.having).state === "invalid";
      const b = el("span", `ws-pill__badge ws-pill__having-badge${bad ? " is-invalid" : ""}`);
      b.append(icon(bad ? "warning" : "filter", { size: 12 }), document.createTextNode(bad ? "not applied" : havingBadge(f.having)));
      b.title = bad ? checkHaving(f.having).error : `Keeps groups where ${havingSentence(measureName({ ...f, agg: f.agg ?? "sum" }), f.having)}`;
      controls.append(b);
    }
    if (cast) controls.prepend(castBadge(cast, baseCategoryOf(f.db, f.table, f.column) ?? f.category));
    const shown = isMeasure && !calcPill && f.agg === "percentile" ? `${label} · p${percentLabel(f.p)}` : label; // the pill names its percentile
    const p = pill(shown, remove, controls.childElementCount ? controls : null);
    p.classList.add(isMeasure ? "ws-pill--measure" : "ws-pill--dimension");
    const rawRows = isMeasure && isDisaggregated(s); // Aggregate Measures off: the pill is the raw value, so it carries no aggregation word
    const marker = pillMarker(f, { measure: isMeasure && !rawRows, calcPill });
    if (marker) { // the aggregation reads on the pill, and a table calculation is marked (full text on hover)
      const text = p.querySelector(".ws-pill__text");
      text.before(el("span", "ws-pill__agg", aggLabel(f.agg ?? "sum").replace("…", "")));
      if (marker.calc) text.after(el("span", "ws-pill__calc", `· ${marker.calc}`));
    }
    optionsOn(p, ctxId, label, entries);
    if (rawRows) p.title = `${label} — one value per row (Aggregate Measures is off) — right-click for options`;
    if (marker) p.title = `${aggLabel(f.agg ?? "sum").replace("…", "")} of ${label}${marker.calc ? ` · ${marker.calc}` : ""} — right-click for options`;

    // Drag-to-reorder (Columns/Rows). A dedicated grip is the only draggable part, so the agg select /
    // convert / remove controls keep working. Dropping onto this pill inserts the dragged pill before
    // it; the shelf then re-normalises so measures always sit behind dimensions.
    const grip = el("span", "ws-pill__grip", "⠿");
    grip.draggable = true;
    grip.setAttribute("aria-hidden", "true");
    grip.title = "Drag to reorder";
    grip.addEventListener("dragstart", (e) => {
      e.dataTransfer.setData(PILL_MIME, JSON.stringify({ shelf: shelfKey, index: i }));
      e.dataTransfer.effectAllowed = "move";
      try { e.dataTransfer.setDragImage(p, 12, 12); } catch { /* older engines */ }
      p.classList.add("is-dragging");
    });
    grip.addEventListener("dragend", () => p.classList.remove("is-dragging"));
    p.prepend(grip);

    p.addEventListener("dragover", (e) => { if (hasPill(e)) { e.preventDefault(); p.classList.add("is-drop-target"); } });
    p.addEventListener("dragleave", () => p.classList.remove("is-drop-target"));
    p.addEventListener("drop", (e) => {
      p.classList.remove("is-drop-target");
      const pl = readPill(e);
      if (pl) { e.preventDefault(); e.stopPropagation(); moveField(pl.shelf, pl.index, shelfKey, i); }
    });
    return markMissing(p, f);
  }
  // A pill whose column isn't in the table's catalog: the invalid look (dashed danger border + warning icon + the reason); the query leaves it out.
  function markMissing(p, f) {
    if (!isMissingPill(f, entities)) return p;
    p.classList.add("ws-pill--invalid");
    p.prepend(icon("warning", { size: 14 }));
    p.title = missingMessage(f);
    return p;
  }
  // Move a field pill within/between the Columns & Rows shelves, then enforce the invariant that
  // measures always follow dimensions (normaliseShelf). `toIndex` is the insertion slot in the target.
  function moveField(fromShelf, fromIndex, toShelf, toIndex) {
    if (fromShelf !== "columns" && fromShelf !== "rows") return;
    if (toShelf !== "columns" && toShelf !== "rows") return;
    const dash = activeWorksheet();
    if (!dash) return;
    const s = dash.sheet;
    const src = s[fromShelf];
    if (fromIndex < 0 || fromIndex >= src.length) return;
    if (fromShelf !== toShelf && s[toShelf].length >= LIMITS.pillsPerShelf) {
      toast(`The ${toShelf === "columns" ? "Columns" : "Rows"} shelf can hold at most ${LIMITS.pillsPerShelf} fields.`, "info"); return;
    }
    const [moved] = src.splice(fromIndex, 1);
    let ti = toIndex;
    if (fromShelf === toShelf && fromIndex < ti) ti -= 1; // removal shifted later slots left
    ti = Math.max(0, Math.min(ti, s[toShelf].length));
    s[toShelf].splice(ti, 0, moved);
    normaliseShelf(s, fromShelf);
    if (toShelf !== fromShelf) normaliseShelf(s, toShelf);
    commit(dash, s);
  }
  // Reorder a shelf so all dimensions (in their relative order) come before all measures (in theirs) —
  // the baseline rule. Reordering within either group is preserved; a measure dropped among dimensions
  // snaps behind them.
  function normaliseShelf(s, shelfKey) {
    const arr = s[shelfKey];
    s[shelfKey] = [...arr.filter((f) => roleOf(f) === "dimension"), ...arr.filter((f) => roleOf(f) === "measure")];
  }
  // Flip a field between dimension and measure. Becoming a measure gets a sensible default agg
  // (sum for numbers, count otherwise); becoming a dimension drops the agg.
  function setRole(dash, s, f, role) {
    const was = f.role;
    f.role = role;
    const c = viewCounts(s);
    f.role = was;
    if (role === "dimension" ? c.dims > LIMITS.dimensions : c.measures > LIMITS.measures) {
      toast(role === "dimension" ? `A view can group by at most ${LIMITS.dimensions} fields.` : `A view can show at most ${LIMITS.measures} measures.`, "info");
      return;
    }
    f.role = role;
    if (role === "measure") f.agg = f.agg ?? (f.category === "numeric" ? defaultAgg(f) : "count");
    else delete f.agg;
    // Converting a field can violate dims-before-measures — re-normalise both field shelves.
    normaliseShelf(s, "columns");
    normaliseShelf(s, "rows");
    commit(dash, s);
  }
  // A Color pill: a plain dimension — no aggregation, no role toggle. It splits the chart
  // into one coloured series per distinct value. The shelf holds at most one (Tableau's discrete
  // Color); dropping another replaces it (see addColor).
  function colorPill(dash, s, f, i) {
    const remove = () => { s.color.splice(i, 1); commit(dash, s); };
    // A numeric Colour field reads as a continuous gradient; tag the pill so the label says so.
    const continuous = f.category === "numeric";
    const p = pill(`${f.table}.${f.column}${continuous ? " (gradient)" : ""}`, remove);
    p.classList.add("ws-pill--color");
    if (continuous) p.title = "Continuous colour — each mark is shaded by this measure (Scatter, Bar, Stacked, Line, Area, Combo, Pie, Donut, Treemap)";
    return markMissing(p, f);
  }
  // Filter pill. The operator select drives which value control shows: a single input for the
  // scalar ops, a distinct-values multi-select for `in`, and two bounds for `between`.
  // Switch a filter's operator (the pill's menu and the card's menu both): top-N ranks by the first shelf measure until another is picked; a list / range gets its empty values.
  function setFilterOp(s, f, op) {
    f.op = op;
    if (isRanking(op)) { // top-N and the by-field condition both rank by a measure: the first shelf measure until another is picked
      if (!f.topBy) {
        const e = planMeasures(s).find((m) => m.role === "shelf");
        if (e) f.topBy = topByRef(e, calcFieldCtx());
      }
      if (op === "condition") f.cmp ??= ">";
    }
    if (op !== "condition") delete f.cmp;
    if (op === "isnull" || op === "notnull") { delete f.value; delete f.values; delete f.param; } // a test: no value to keep
    if (op !== "in" && op !== "notin") delete f.part; // a date part goes with a list only
    if ((f.op === "in" || f.op === "notin") && !Array.isArray(f.values)) f.values = [];
    if (f.op === "between" && !Array.isArray(f.values)) f.values = ["", ""];
  }
  // Switching the dialog's tab (D196): the tab's own operator, its fields, and the defaults every operator starts with.
  function enterTab(s, f, tab) { applyPatch(f, switchTab(f, tab)); setFilterOp(s, f, f.op); }
  // The Filters tile's pill for a measure filter: the measure and its threshold ("sum amount ≥ 1,000"); the × takes the filter off the measure.
  function measureFilterPill(dash, s, m) {
    const label = measureLabel(m), badge = havingBadge(m.having);
    const p = pill(`${label} ${badge}`.trim(), () => { delete m.having; sliderSpans.delete(spanKey(s, m)); commit(dash, s); });
    filterWords(p, label, "", badge);
    if (checkHaving(m.having).state === "invalid") { p.classList.add("ws-pill--invalid"); p.prepend(icon("warning", { size: 14 })); p.title = checkHaving(m.having).error; }
    p.prepend(el("span", "ws-pill__badge", "Measure"));
    return p;
  }
  function filterPill(dash, s, f, i, list) {
    if (f.op === "notmark") return markExcludePill(dash, s, f, i, list);
    const shared = list === sharedFilters;
    const ops = opsFor(f.category, { calc: isCalcPill(f) });
    const opList = (ops.includes(f.op) ? ops : [...ops, f.op]).map((v) => [v, OP_LABELS[v] ?? v]);
    const chk = checkFilter(pv(f));
    const ctxId = `${shared ? "shared" : "filter"}:${i}`;
    const entries = () => bindEntries(filterPillOptions({ ops: opList, op: f.op, shared, canShare: !isCalcPill(f) }), (id) => {
      if (id.startsWith("op:")) {
        setFilterOp(s, f, id.slice(3));
        commit(dash, s); // re-render so the matching value control appears
      } else if (id === "share") toggleShared(dash, s, f, list, i); // share with every dashboard (moves it to the workbook's shared list), or take it back
    }, { keep: (id) => id.startsWith("op:"), custom: { value: () => filterValueEditor(dash, s, f, chk) } });
    const opText = f.op === "top" ? (f.bottom ? "bottom" : "top") : OP_LABELS[f.op] ?? f.op;
    const text = `${nameOf(f)} ${opText} ${filterSummary(f)}`.trim();
    const p = pill(text, () => { list.splice(i, 1); commit(dash, s); });
    filterWords(p, nameOf(f), opText, filterSummary(f)); // which field, how, which values: three parts, one row each (D181)
    p.classList.toggle("ws-pill--invalid", chk.state === "invalid");
    if (chk.state === "invalid") { p.prepend(icon("warning", { size: 14 })); p.title = chk.error; }
    const clash = chk.state === "invalid" ? null : conflictFor(list, i);
    if (clash) { p.classList.add("ws-pill--invalid"); p.prepend(icon("warning", { size: 14 })); p.title = clash; }
    if (shared) { p.classList.add("ws-pill--shared"); p.prepend(el("span", "ws-pill__badge", "Shared")); p.title = p.title || "Applies on every dashboard"; }
    optionsOn(p, ctxId, nameOf(f), entries);
    if (chk.state === "invalid") p.title = `${chk.error} — right-click for options`;
    else if (clash) p.title = `${clash} Right-click for options.`;
    return markMissing(p, f);
  }
  // An excluded mark (D189): every value of the mark as one line, "region = EU and channel = app excluded". It has no operator or value to edit and cannot be shared: ✕ removes it.
  function markExcludePill(dash, s, f, i, list) {
    const words = markExcludeWords(f.marks ?? []), chk = checkFilter(f);
    const p = pill(`${words} excluded`, () => { list.splice(i, 1); commit(dash, s); });
    filterWords(p, words, "excluded", "");
    p.title = chk.state === "invalid" ? chk.error : "Excludes the rows that match every one of these values together";
    if (chk.state === "invalid") { p.classList.add("ws-pill--invalid"); p.prepend(icon("warning", { size: 14 })); }
    return markMissing(p, f);
  }
  // The value editor in a filter's context popup; a refused value is marked on the input that failed.
  function filterValueEditor(dash, s, f, chk) {
    const cfg = el("span", "ws-pill__filter");
    cfg.append(filterValueControl(dash, s, f));
    if (chk.state === "invalid") {
      const inputs = [...cfg.querySelectorAll("input")];
      // For a range, mark the bound that actually failed (a half range blames the empty one).
      const bad = f.op === "between" && inputs.length === 2
        ? (!String(f.values?.[0] ?? "").trim() ? inputs[0] : !String(f.values?.[1] ?? "").trim() ? inputs[1]
          : (checkFilter({ ...f, op: "=", value: f.values[0] }).state === "invalid" ? inputs[0] : inputs[1]))
        : inputs[0];
      if (bad) fieldError(bad, chk.error);
    }
    return cfg;
  }

  // --- shared filters & field choices --------------------------------
  function toggleShared(dash, s, f, list, i) {
    const refused = refusal(f, "sharedFilter");
    if (refused) { toast(refused, "info"); return; }
    const toShared = list !== sharedFilters;
    const target = toShared ? sharedFilters : s.filters;
    const cap = toShared ? LIMITS.sharedFilters : LIMITS.filters;
    if (target.length >= cap) {
      toast(toShared ? `At most ${LIMITS.sharedFilters} filters can be shared.` : `A view can have at most ${LIMITS.filters} filters.`, "info");
      return;
    }
    list.splice(i, 1);
    target.push(f);
    commit(dash, s);
  }
  // Shared filters whose table isn't in this view don't apply here — say which, never silently.
  function sharedSkipped(sheet) {
    const plan = buildPlan(sheet);
    if (!plan) return [];
    const inView = new Set([keyOf(plan.from.db, plan.from.table), ...plan.joins.map((j) => keyOf(j.right.db, j.right.table))]);
    return sharedFilters.filter((f) => checkFilter(f).state === "ok" && !inView.has(keyOf(f.db, f.table)));
  }
  function sharedNote(sheet) {
    const skipped = sharedSkipped(sheet);
    return skipped.length ? `${skipped.map((f) => `${f.table}.${f.column}`).join(", ")}: shared, but not applied here — its table isn't in this view.` : null;
  }

  // The table-calculation editor for one measure slot.
  function calcPanel(dash, s) {
    const { shelf, index } = calcFor;
    const f = s[shelf]?.[index];
    if (!f || roleOf(f) !== "measure") { calcFor = null; return null; }
    const c = { type: "none", along: "auto", ...(f.tableCalc ?? {}) };
    const dims = [...(s.rows ?? []).map((d) => [d, "Rows"]), ...(s.columns ?? []).map((d) => [d, "Columns"])].filter(([d]) => roleOf(d) !== "measure"); // result key order: Rows, then Columns
    const dimLabel = ([d, where]) => (dims.filter(([o]) => o.column === d.column).length > 1 ? `${d.column} (${[d.datePart && d.datePart !== "auto" ? d.datePart : "", where].filter(Boolean).join(", ")})` : d.column);
    const set = (patch) => {
      const next = { ...c, ...patch };
      if (next.type === "none") delete f.tableCalc;
      else f.tableCalc = { type: next.type, along: next.along, ...(next.type === "moving" ? { window: next.window ?? 3, ...(next.windowParam ? { windowParam: next.windowParam } : {}) } : {}),
        ...(next.type === "rank" && next.order === "asc" ? { order: "asc" } : {}), ...(next.type === "rank" && next.ties && next.ties !== "competition" ? { ties: next.ties } : {}),
        ...(next.along === "custom" ? { using: next.using?.length ? next.using : dims.map((_, d) => d) } : {}) };
      commit(dash, s);
    };
    const panel = el("div", "ws-toolpanel ws-calc");
    const head = el("div", "ws-toolpanel__head");
    const title = el("span", "ws-toolpanel__title");
    title.append(icon("calc"), ` Table calculation · ${f.agg ?? "sum"} ${f.table}.${f.column}`);
    const close = iconButton("close", "Close editor");
    close.addEventListener("click", () => { calcFor = null; renderShelves(); });
    head.append(title, close);
    const row = el("div", "ws-cf__row");
    row.append(fmtSelect("Calculation", CALC_CHOICES, c.type, (v) => set({ type: v })));
    if (c.type !== "none") row.append(fmtSelect("Along", ALONG_CHOICES, c.along, (v) => set({ along: v })));
    if (c.type === "moving") {
      const numParams = parameters.filter((p) => p.type === "number"), bound = numParams.some((p) => p.id === c.windowParam) ? c.windowParam : "";
      row.append(fmtSelect("Window", [...WINDOW_CHOICES.map((n) => [n, `${n} values`]), ...numParams.map((p) => [`param:${p.id}`, `Parameter: ${p.name}`])], bound ? `param:${bound}` : c.window ?? 3,
        (v) => (v.startsWith("param:") ? set({ windowParam: v.slice(6) }) : set({ window: Number(v), windowParam: undefined }))));
    }
    if (c.type === "rank") {
      row.append(fmtSelect("Order", RANK_ORDERS, c.order ?? "desc", (v) => set({ order: v })), fmtSelect("Ties", RANK_TIES, c.ties ?? "competition", (v) => set({ ties: v })));
    }
    panel.append(head, row);
    if (c.type !== "none" && c.along === "custom" && dims.length) {
      const using = new Set(c.using?.length ? c.using : dims.map((_, d) => d));
      const list = el("div", "ws-cf__row ws-calc__dims");
      dims.forEach((d, i) => {
        const lab = el("label", "ws-fmt-field ws-calc__dim");
        const cb = el("input"); cb.type = "checkbox"; cb.checked = using.has(i);
        cb.addEventListener("change", () => { const next = new Set(using); if (cb.checked) next.add(i); else next.delete(i); set({ using: [...next].sort((a, b) => a - b) }); });
        lab.append(cb, el("span", "ws-fmt-label", dimLabel(d)));
        list.append(lab);
      });
      panel.append(list);
    }
    panel.append(el("span", "ws-shelf__note",
      "Computed in the browser over the rows returned, in the sort order — restarting for each member of the other shelf's dimensions."));
    return panel;
  }

  // Field choices: a shelf pill may carry alternative fields; the switcher on the chart card picks one.
  function addChoice(dash, s, shelf, index, field) {
    const f = s[shelf][index];
    const refused = refusal(field, "choice") ?? (isCalcPill(f) ? refusal(f, "choice") : null); // neither a calc dropped here nor a calc slot takes choices
    if (refused) { toast(refused, "info"); return; }
    const list = choicesOf(f);
    if (list.some((c) => sameRef(c, field))) return;
    if (list.length >= LIMITS.fieldChoices) { toast(`A slot can switch between at most ${LIMITS.fieldChoices} fields.`, "info"); return; }
    f.choices = [...list, { db: field.db, table: field.table, column: field.column, category: field.category }];
    commit(dash, s);
  }
  function removeChoice(dash, s, shelf, index, c) {
    if (removeChoiceFrom(s[shelf][index], c)) commit(dash, s);
  }
  function choicesPanel(dash, s) {
    const { shelf, index } = choicesFor;
    const f = s[shelf]?.[index];
    if (!f || isCalcPill(f)) { choicesFor = null; return null; }
    const panel = el("div", "ws-toolpanel ws-choices");
    const head = el("div", "ws-toolpanel__head");
    const title = el("span", "ws-toolpanel__title");
    title.append(icon("swap"), ` Choices for ${shelf === "columns" ? "Columns" : "Rows"} · ${f.table}.${f.column}`);
    const close = iconButton("close", "Close editor");
    close.addEventListener("click", () => { choicesFor = null; renderShelves(); });
    head.append(title, close);
    const zone = el("div", "ws-toolpanel__zone");
    for (const c of choicesOf(f)) {
      const p = pill(`${c.table}.${c.column}`, () => removeChoice(dash, s, shelf, index, c));
      if (!f.choices?.length) p.querySelector("button")?.remove(); // the slot's only field: nothing to remove
      p.classList.add("ws-pill--mark");
      if (sameRef(c, f)) p.prepend(el("span", "ws-pill__badge", "Showing"));
      zone.append(p);
    }
    wireFieldDrop(zone, (field) => addChoice(dash, s, shelf, index, field));
    panel.append(head, zone, el("span", "ws-shelf__note",
      choicesOf(f).length < 2 ? "Drop more fields here — then pick between them on the chart card." : "Pick the field to show with the switcher on the chart card."));
    return panel;
  }
  // The chart card's switchers: one "Show" select per slot that has choices.
  function switchers(dash, s) {
    const slots = [];
    for (const shelf of ["columns", "rows"]) s[shelf].forEach((f, index) => { if (f.choices?.length >= 2) slots.push({ shelf, index, f }); });
    if (!slots.length) return null;
    const row = el("div", "ws-switchers");
    for (const { shelf, f } of slots) {
      const opts = f.choices.map((c) => [`${c.db}.${c.table}.${c.column}`, `${c.table}.${c.column}`]);
      const label = `${shelf === "columns" ? "Columns" : "Rows"}: show`;
      row.append(fmtSelect(label, opts, `${f.db}.${f.table}.${f.column}`, (v) => {
        const c = f.choices.find((x) => `${x.db}.${x.table}.${x.column}` === v);
        if (c) { switchField(f, c); commit(dash, s); }
      }));
    }
    return row;
  }

  // The value editor for a filter, by operator.
  // A filter value can follow a parameter of the field's type (scalar / text-match / top-N count).
  const pv = (f) => withParams(f, planCtx());
  const PARAMABLE = new Set(["=", "!=", ">", ">=", "<", "<=", "contains", "startsWith", "endsWith", "top"]);
  function paramChoices(f) {
    const t = f.op === "top" ? "number" : paramTypeFor(f.category);
    return t ? parameters.filter((p) => p.type === t) : [];
  }
  function paramBinding(dash, s, f) {
    if (!PARAMABLE.has(f.op)) return null;
    const choices = paramChoices(f);
    const b = iconButton("param", f.param ? "Use a fixed value instead of the parameter" : "Use a parameter for this value");
    b.classList.add("ws-pill__param");
    b.setAttribute("aria-pressed", String(Boolean(f.param)));
    b.addEventListener("click", () => {
      if (f.param) { f.value = String(pv(f).value ?? ""); delete f.param; commit(dash, s); return; }
      if (!choices.length) {
        const msg = `No ${f.op === "top" ? "number" : paramTypeFor(f.category) ?? ""} parameter yet — add one from Workbook → Parameters….`;
        const dlgBody = b.closest(".fdialog__body"); // inside the filter's modal dialog a page toast would sit under its backdrop: the message is a line in the dialog instead (D195)
        if (!dlgBody) { toast(msg, "info"); return; }
        dlgBody.querySelector(".fdialog__note")?.remove();
        const note = el("div", "ws-note fdialog__note", msg);
        note.setAttribute("role", "status");
        dlgBody.append(note);
        return;
      }
      f.param = choices[0].id; commit(dash, s);
    });
    return b;
  }
  const PERIOD_PRESET_SET = new Set(PRESET_CHOICES.filter(([v]) => v !== "custom").map(([v]) => v)); // the ten presets a relative filter may still hold
  function filterValueControl(dash, s, f) {
    if (f.param && f.op !== "top") {
      const sel = el("select", "select select--light ws-pill__paramsel");
      sel.setAttribute("aria-label", `Parameter for ${nameOf(f)}`);
      for (const p of paramChoices(f)) sel.add(new Option(`= ${p.name} (${p.value})`, p.id, false, p.id === f.param));
      sel.addEventListener("change", () => { f.param = sel.value; commit(dash, s); });
      const wrap = el("span", "ws-pill__pwrap");
      wrap.append(sel, paramBinding(dash, s, f));
      return wrap;
    }
    if (f.op === "in" || f.op === "notin") {
      const sel = el("select", "select select--light ws-pill__in");
      sel.multiple = true; sel.size = 4;
      sel.setAttribute("aria-label", `Values for ${nameOf(f)}`);
      const wrap = el("span", "ws-pill__in-wrap");
      wrap.append(sel);
      populateDistinct(sel, f);                // async, cached; preselects f.values
      sel.addEventListener("change", () => { f.values = [...sel.selectedOptions].map((o) => o.value); commit(dash, s); });
      return wrap;
    }
    // Relative dates (Tableau): a sentence — Last / This / Next / To date, how many, which unit — or one of the presets; top-N — n, the ranking measure, top or bottom.
    if (f.op === "relative") return relativeControl(dash, s, f);
    if (f.op === "top") return topControl(dash, s, f);
    if (f.op === "condition") return conditionControl(dash, s, f);
    if (f.op === "between") {
      const wrap = el("span", "ws-pill__range");
      const lo = el("input", "input ws-pill__val"); lo.placeholder = "From"; lo.value = f.values?.[0] ?? "";
      const hi = el("input", "input ws-pill__val"); hi.placeholder = "To"; hi.value = f.values?.[1] ?? "";
      lo.maxLength = hi.maxLength = LIMITS.filterValue;
      if (f.category === "numeric") lo.inputMode = hi.inputMode = "decimal";
      lo.setAttribute("aria-label", `From value for ${nameOf(f)}`);
      hi.setAttribute("aria-label", `To value for ${nameOf(f)}`);
      const sync = () => { f.values = [lo.value, hi.value]; commit(dash, s); };
      lo.addEventListener("change", sync); hi.addEventListener("change", sync);
      wrap.append(lo, el("span", "ws-pill__range-sep", "–"), hi);
      return wrap;
    }
    const val = el("input", "input ws-pill__val");
    val.value = f.value ?? ""; val.maxLength = LIMITS.filterValue;
    val.placeholder = FILTER_PLACEHOLDER[f.category] ?? "Value";
    if (f.category === "numeric") val.inputMode = "decimal";
    val.setAttribute("aria-label", `Value for ${nameOf(f)}`);
    val.addEventListener("change", () => { f.value = val.value; commit(dash, s); });
    const bind = paramBinding(dash, s, f);
    const hint = f.op === "=" && f.category === "text" && !f.param ? caseHint(f) : null; // "shipped" vs "Shipped": say so
    if (!bind && !hint) return val;
    const wrap = el("span", "ws-pill__pwrap");
    wrap.append(val);
    if (bind) wrap.append(bind);
    if (hint) wrap.append(hint);
    return wrap;
  }

  // A filter pill's words as three parts the flyout lays out in two lines: the field (bold), then how and which values. The text is the same as before, so a pill still reads, and is found, by it.
  function filterWords(p, field, how, values) {
    p.classList.add("ws-pill--filter");
    const text = p.querySelector(".ws-pill__text");
    text.replaceChildren(el("span", "ws-pill__field", field), ...(how || values ? [" ", el("span", "ws-pill__cond", [how, values].filter(Boolean).join(" "))] : []));
  }
  // A note under a text "=" value when it matches a member only by case, from the already-loaded members (no new query).
  function caseHint(f) {
    const note = el("span", "ws-fcard__op ws-pill__casehint");
    note.hidden = true;
    note.setAttribute("role", "status");
    if (!String(f.value ?? "").trim() || isCalcPill(f)) return note;
    distinctOf(f).then((members) => {
      const m = caseMiss(f.value, members);
      if (m != null) { note.textContent = caseMissText(f.value, m); note.hidden = false; }
    }).catch(() => {});
    return note;
  }
  // Top-N editor: [top|bottom] [n] by [measure on the shelves].
  // The Relative dates tab's editor (D197): "Last [3] [months]", "This [year]", "Next [2] [weeks]", "To date [year]" — or a preset ("Last 30 days"). Every edit applies at once.
  function relativeControl(dash, s, f) {
    const wrap = el("div", "ws-frel");
    const cur = parseRelative(f.value) ?? { kind: "last", n: 1, unit: "month" };
    const row = el("div", "ws-fpanel__row");
    const kind = el("select", "select select--light ws-frel__kind");
    kind.setAttribute("aria-label", `Which period of ${nameOf(f)}`);
    for (const [v, t] of REL_KINDS) kind.add(new Option(t, v, false, v === cur.kind));
    const n = el("input", "input ws-pill__val ws-pill__topn ws-frel__n");
    n.value = String(cur.n); n.inputMode = "numeric"; n.maxLength = 3;
    n.setAttribute("aria-label", `How many for ${nameOf(f)}`);
    n.hidden = cur.kind === "this" || cur.kind === "todate"; // one current unit: nothing to count
    const unit = el("select", "select select--light ws-frel__unit");
    unit.setAttribute("aria-label", `Unit of time for ${nameOf(f)}`);
    const one = cur.kind === "this" || cur.kind === "todate" || cur.n === 1;
    for (const [v, plural] of REL_UNITS) unit.add(new Option(one ? v : plural, v, false, v === cur.unit));
    const apply = () => {
      const count = String(n.value).trim();
      if (!n.hidden && !(/^\d{1,3}$/.test(count) && Number(count) >= 1 && Number(count) <= REL_MAX)) { fieldError(n, `Enter a whole number from 1 to ${REL_MAX}.`); return; }
      f.value = relativeValue(kind.value, Number(count) || 1, unit.value);
      commit(dash, s);
    };
    kind.addEventListener("change", apply); n.addEventListener("change", apply); unit.addEventListener("change", apply);
    row.append(kind, n, unit);
    const choices = PRESET_CHOICES.filter(([v]) => v !== "custom");
    const preset = select(choices.map(([v]) => v), PERIOD_PRESET_SET.has(f.value) ? f.value : "", "ws-pill__rel", `Preset date range for ${nameOf(f)}`);
    if (!PERIOD_PRESET_SET.has(f.value)) { preset.prepend(new Option("Preset…", "")); preset.value = ""; }
    for (const o of preset.options) { const c = choices.find(([v]) => v === o.value); if (c) o.textContent = c[1].toLowerCase(); }
    preset.addEventListener("change", () => { if (preset.value) { f.value = preset.value; commit(dash, s); } });
    wrap.append(row, preset);
    return wrap;
  }
  // Condition → By field (Tableau): keep the field's members whose aggregate of a measure compares true with a number — "by sum amount ≥ 1000".
  function conditionControl(dash, s, f) {
    const wrap = el("span", "ws-pill__top");
    const cmp = el("select", "select select--light ws-pill__cmp");
    cmp.setAttribute("aria-label", `How to compare for ${nameOf(f)}`);
    for (const v of CONDITION_CMPS) cmp.add(new Option(`${CMP_SYMBOLS[v]} ${OP_WORDS[v]}`, v, false, v === (f.cmp ?? ">")));
    cmp.addEventListener("change", () => { f.cmp = cmp.value; commit(dash, s); });
    const n = el("input", "input ws-pill__val ws-pill__topn");
    n.value = f.value ?? ""; n.inputMode = "decimal"; n.placeholder = "Number"; n.maxLength = 40;
    n.setAttribute("aria-label", `Number to compare with for ${nameOf(f)}`);
    n.addEventListener("change", () => { f.value = n.value.trim(); commit(dash, s); });
    wrap.append(rankMeasureSelect(dash, s, f, `Measure to test for ${nameOf(f)}`, "add a measure to test"), cmp, n);
    return wrap;
  }
  // The measure a ranking filter (top-N, by-field condition) reads: a select of the shelf measures, the first one by default.
  function rankMeasureSelect(dash, s, f, ariaLabel, emptyText) {
    const measures = planMeasures(s).filter((e) => e.role === "shelf");
    const opts = measures.map((e) => [topByKey(e), measureName({ ...e.field, agg: e.agg })]);
    const cur = f.topBy ? topByKey({ field: typeof f.topBy.calc === "string" ? { calc: f.topBy.calc } : f.topBy, agg: f.topBy.agg ?? (typeof f.topBy.calc === "string" ? undefined : "sum") }) : "";
    const by = el("select", "select select--light ws-pill__topby");
    by.setAttribute("aria-label", ariaLabel);
    if (!opts.length) by.append(new Option(emptyText, ""));
    for (const [v, t] of opts) { const o = new Option(`by ${t}`, v); if (v === cur) o.selected = true; by.add(o); }
    // Default to the first shelf measure the first time.
    if (!f.topBy && measures[0]) { f.topBy = topByRef(measures[0], calcFieldCtx()); }
    by.addEventListener("change", () => {
      const e = measures.find((m) => topByKey(m) === by.value);
      if (e) { f.topBy = topByRef(e, calcFieldCtx()); commit(dash, s); }
    });
    return by;
  }
  function topControl(dash, s, f) {
    const wrap = el("span", "ws-pill__top");
    const dir = select(["top", "bottom"], f.bottom ? "bottom" : "top", "ws-pill__topdir", `Top or bottom for ${nameOf(f)}`);
    dir.addEventListener("change", () => { f.bottom = dir.value === "bottom"; commit(dash, s); });
    let n;
    if (f.param) {
      n = el("select", "select select--light ws-pill__paramsel");
      n.setAttribute("aria-label", `Parameter for how many ${nameOf(f)}`);
      for (const p of paramChoices(f)) n.add(new Option(`${p.name} (${p.value})`, p.id, false, p.id === f.param));
      n.addEventListener("change", () => { f.param = n.value; commit(dash, s); });
    } else {
      n = el("input", "input ws-pill__val ws-pill__topn");
      n.value = f.value ?? ""; n.inputMode = "numeric"; n.placeholder = "10"; n.maxLength = 4;
      n.setAttribute("aria-label", `How many for ${nameOf(f)}`);
      n.addEventListener("change", () => { f.value = n.value.trim(); commit(dash, s); });
    }
    wrap.append(dir, n, rankMeasureSelect(dash, s, f, `Rank ${nameOf(f)} by`, "add a measure to rank by"));
    const bind = paramBinding(dash, s, f);
    if (bind) wrap.append(bind);
    return wrap;
  }

  // Parameter controls: one per parameter this sheet uses (its filters, shared filters, Top N) — a
  // select for a list, a slider + box for a number range, else a typed input. Every value is checked.
  function paramControls(s) {
    const used = new Set([...s.filters, ...sharedFilters].map((f) => f.param).filter(Boolean));
    if (s.format?.topNParam) used.add(s.format.topNParam);
    if (s.analytics?.ref?.param) used.add(s.analytics.ref.param);
    if (s.analytics?.forecastParam) used.add(s.analytics.forecastParam);
    for (const f of [...s.rows, ...s.columns]) if (f.tableCalc?.windowParam) used.add(f.tableCalc.windowParam);
    for (const k of ["fromParam", "toParam"]) if (s.analytics?.band?.[k]) used.add(s.analytics.band[k]);
    const calcNames = new Set();
    for (const f of pillSlots(s)) if (isCalcPill(f)) calcParamNames(calculations, f.calc).forEach((n) => calcNames.add(n));
    for (const p of parameters) if (calcNames.has(p.name)) used.add(p.id); // a calculated field reads it as [@Name]
    const ps = parameters.filter((p) => used.has(p.id));
    if (!ps.length) return null;
    const row = el("div", "ws-params");
    row.setAttribute("aria-label", "Parameters");
    for (const p of ps) {
      const wrap = el("label", "ws-param");
      wrap.append(el("span", "ws-param__name", p.name));
      const setValue = (raw) => {
        const r = checkValue(p, raw);
        if (!r.ok) { toast(r.error, "danger"); renderShelves(); return; }
        updateParameter(p.id, { value: r.value });
      };
      const a = p.allowed ?? { kind: "any" };
      if (a.kind === "list") {
        const sel = el("select", "select select--light");
        for (const v of a.list) sel.add(new Option(v, v, false, String(v) === String(p.value)));
        sel.addEventListener("change", () => setValue(sel.value));
        wrap.append(sel);
      } else if (p.type === "number" && a.kind === "range" && a.min != null && a.max != null) {
        const slider = el("input", "ws-param__range"); slider.type = "range";
        slider.min = a.min; slider.max = a.max; slider.step = a.step ?? (Number.isInteger(a.min) && Number.isInteger(a.max) ? 1 : "any");
        slider.value = p.value;
        const out = el("input", "input ws-param__num"); out.value = p.value; out.inputMode = "decimal";
        slider.addEventListener("input", () => { out.value = slider.value; });
        slider.addEventListener("change", () => setValue(slider.value));
        out.addEventListener("change", () => setValue(out.value));
        slider.setAttribute("aria-label", p.name); out.setAttribute("aria-label", `${p.name} value`);
        wrap.append(slider, out);
      } else {
        const i = el("input", "input ws-param__num");
        if (p.type === "date") i.type = "date";
        i.value = p.value; if (p.type === "number") i.inputMode = "decimal";
        i.addEventListener("change", () => setValue(i.value));
        wrap.append(i);
      }
      row.append(wrap);
    }
    return row;
  }

  // The Filters flyout's cards (D195): one clickable card per filter — the field's name, nothing else — that opens the filter's dialog (its values as checkboxes, or its operator and value box).
  // Same objects as the Filters tile's pills, so the two always agree. There is no strip of cards above the chart (D189).
  const cardButtons = new WeakMap(); // a filter → its card's button, so the dialog hands focus back to it
  // Filters on an aggregated measure (Tableau's measure filter: "keep groups where sum amount is at least 1000") live on the measure pill as `having`, apart from `s.filters`; the flyout lists them as cards too.
  const measureFilters = (s) => [...s.columns, ...s.rows].filter((m) => m.having && checkHaving(m.having).state !== "empty");
  const measureLabel = (m) => measureName({ ...m, agg: m.agg ?? "sum" });
  function measureFilterCard(dash, s, m) {
    const chk = checkHaving(m.having), label = measureLabel(m);
    const card = el("div", `ws-fcard${chk.state === "invalid" ? " is-invalid" : ""}`);
    const main = el("button", "ws-fcard__main");
    main.type = "button"; main.setAttribute("aria-haspopup", "dialog");
    main.title = chk.state === "invalid" ? `${chk.error} — click to edit` : `Edit the filter on ${label}`;
    main.append(el("span", "ws-fcard__name", label), el("span", "ws-pill__badge", "Measure"));
    if (chk.state === "invalid") main.append(icon("warning", { size: 14 }));
    main.addEventListener("click", () => openFilterDialog(dash, s, m, null, { measure: label }));
    cardButtons.set(m, main);
    const tools = el("div", "ws-fcard__tools");
    const rm = iconButton("close", `Remove the filter on ${label}`);
    rm.classList.add("ws-fcard__menu");
    rm.addEventListener("click", () => { delete m.having; sliderSpans.delete(spanKey(s, m)); commit(dash, s); });
    tools.append(rm);
    card.append(main, tools);
    return card;
  }
  function filterCards(dash, s) {
    const list = [...s.filters.map((f, i) => ({ f, i, src: s.filters })), ...sharedFilters.map((f, i) => ({ f, i, src: sharedFilters }))];
    const measures = measureFilters(s);
    if (!list.length && !measures.length) return null;
    const row = el("div", "ws-fcards");
    row.setAttribute("aria-label", "Filter cards");
    for (const m of measures) row.append(measureFilterCard(dash, s, m)); // a filter on an aggregated measure: its own source (the pill's `having`), its own editor
    for (const { f, i, src } of list) {
      const chk = checkFilter(f);
      const card = el("div", `ws-fcard${chk.state === "invalid" ? " is-invalid" : ""}`);
      const label = f.op === "notmark" ? "Excluded mark" : nameOf(f);
      const main = el("button", "ws-fcard__main");
      main.type = "button";
      main.setAttribute("aria-haspopup", "dialog");
      main.title = chk.state === "invalid" ? `${chk.error} — click to edit` : memberMode(f) ? `Choose the values of ${label}` : `Edit the filter on ${label}`;
      main.append(el("span", "ws-fcard__name", label));
      if (src === sharedFilters) main.append(el("span", "ws-pill__badge", "Shared"));
      if (chk.state === "invalid") main.append(icon("warning", { size: 14 })); // not applied: the dashed edge, this icon and the reason in the tooltip (never colour alone)
      main.addEventListener("click", () => openFilterDialog(dash, s, f, src));
      cardButtons.set(f, main);
      const tools = el("div", "ws-fcard__tools");
      tools.append(cardMenu(dash, s, f, i, src)); // the card's own menu: Include / Exclude values, the operator, Apply on every dashboard, Remove filter
      card.append(main, tools);
      const clash = chk.state === "invalid" ? null : conflictFor(src, i); // two filters on one field that cannot both be true: said on both cards (D194)
      if (clash) {
        card.classList.add("is-invalid");
        const warn = el("div", "ws-fcard__warn");
        warn.append(icon("warning", { size: 14 }), el("span", null, clash));
        card.append(warn);
      }
      row.append(card);
    }
    return row;
  }
  // The filter's dialog (D195): what the card no longer shows. A list filter shows the mode (`Exclude`, when it is one) over a search box and ALL the field's distinct values as checkboxes (bounded: 200, golden rule 3);
  // any other filter shows its operator beside its value box; an excluded mark shows its words. Every change applies at once, as it did in the flyout; OK / Cancel / Apply / Reset (D199) keep or undo them.
  // Only this dialog can change the filter while it is open (it is modal), so a list ticks itself in place (memberList's sync) and the other editors are rebuilt after each commit (refreshFilterDialog).
  let filterDlg = null; // { f, dlg, body, fill, s, key, measure }
  // The tab a filter is on (D196). `shapeKey` says when a switch has changed what the dialog shows, so it rebuilds then and a plain tick stays in place.
  const tabsOf = (f) => tabsFor(f.category, { calc: isCalcPill(f) });
  const shapeKey = (f) => `${tabOf(f, tabsOf(f))?.id}|${f.op}|${f.part ?? ""}|${memberMode(f) ?? ""}`;
  const inPlace = (f) => Boolean(memberMode(f)) && f.part !== "year"; // a member list (or a date part's fixed list) ticks itself; the typed years are rebuilt to mark a bad value
  // The tab bar — Tableau's filter dialog tabs. The one that is on says so in words (aria-selected), a bold underlined label and the tab panel's own content, never colour alone.
  function tabBar(dash, s, f, tabs, active) {
    const bar = el("div", "ws-ftabs");
    bar.setAttribute("role", "tablist"); bar.setAttribute("aria-label", `Filter type for ${nameOf(f)}`);
    const buttons = tabs.map((t) => {
      const b = el("button", `ws-ftab${t === active ? " is-active" : ""}`, t.label);
      b.type = "button"; b.setAttribute("role", "tab"); b.setAttribute("aria-selected", String(t === active)); b.tabIndex = t === active ? 0 : -1;
      b.addEventListener("click", () => { if (t !== active) { enterTab(s, f, t); commit(dash, s); } });
      return b;
    });
    buttons.forEach((b, i) => b.addEventListener("keydown", (e) => {
      const to = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? buttons.length - 1 : null;
      if (to == null) return;
      e.preventDefault();
      const next = buttons[(to + buttons.length) % buttons.length];
      next.focus({ preventScroll: true }); next.click(); // focus first: the dialog rebuilds and puts it back on the control that held it
    }));
    bar.append(...buttons);
    return bar;
  }
  // A choice among the operators one tab hosts ("is at least" / "is greater than", "From and to" / "Starting date" …), when it hosts more than one.
  function opChoice(dash, s, f, tab) {
    if (tab.ops.length < 2) return null;
    const words = f.category === "temporal" ? { ...OP_WORDS, ...DATE_OP_WORDS } : OP_WORDS;
    const sel = el("select", "select select--light ws-fcard__opsel");
    sel.setAttribute("aria-label", `How to filter ${nameOf(f)}`);
    for (const v of tab.ops) sel.add(new Option(words[v] ?? OP_LABELS[v] ?? v, v, false, v === f.op));
    sel.addEventListener("change", () => { setFilterOp(s, f, sel.value); commit(dash, s); });
    return sel;
  }
  // Special (Tableau): the missing value — Null values / Non-null values. "All values" is the General tab with nothing ticked.
  function specialPanel(dash, s, f) {
    const group = el("div", "ws-fradios");
    group.setAttribute("role", "radiogroup"); group.setAttribute("aria-label", `Missing values of ${nameOf(f)}`);
    for (const v of ["isnull", "notnull"]) {
      const row = el("label", "ws-fcard__item");
      const r = el("input"); r.type = "radio"; r.name = "fspecial"; r.checked = f.op === v; r.value = v;
      r.addEventListener("change", () => { if (r.checked) { setFilterOp(s, f, v); commit(dash, s); } });
      row.append(r, el("span", null, OP_WORDS[v]));
      group.append(row);
    }
    return group;
  }
  // Date parts: a part (month, day of week, quarter, hour, year), Include / Exclude, and the part's values as checkboxes (the years are typed).
  function partsPanel(dash, s, f, chk) {
    const wrap = el("div", "ws-fpanel__parts");
    const head = el("div", "ws-fpanel__row");
    const part = el("select", "select select--light ws-fcard__opsel");
    part.setAttribute("aria-label", `Date part of ${nameOf(f)}`);
    for (const p of DATE_PARTS) part.add(new Option(p.label, p.id, false, p.id === f.part));
    part.addEventListener("change", () => { f.part = part.value; f.values = []; commit(dash, s); });
    const mode = el("select", "select select--light ws-fcard__opsel");
    mode.setAttribute("aria-label", `Include or exclude the ${f.part} values`);
    mode.add(new Option("Include", "in", false, f.op === "in")); mode.add(new Option("Exclude", "notin", false, f.op === "notin"));
    mode.addEventListener("change", () => { f.op = mode.value; commit(dash, s); });
    head.append(part, mode);
    wrap.append(head);
    const def = DATE_PARTS.find((p) => p.id === f.part);
    if (def?.values) {
      const list = el("div", "ws-fcard__list");
      for (const { v, label } of def.values) {
        const row = el("label", "ws-fcard__item");
        const cb = el("input"); cb.type = "checkbox"; cb.checked = (f.values ?? []).includes(v);
        cb.addEventListener("change", () => {
          const set = new Set(f.values ?? []); if (cb.checked) set.add(v); else set.delete(v);
          f.values = def.values.map((x) => x.v).filter((x) => set.has(x)); // the part's own order, never twice
          commit(dash, s);
          for (const r of list.querySelectorAll("span.ws-fcard__struck")) r.classList.remove("ws-fcard__struck");
          if (f.op === "notin") for (const r of list.querySelectorAll("input:checked + span")) r.classList.add("ws-fcard__struck"); // Exclude: struck through as well as ticked
        });
        const text = el("span", f.op === "notin" && cb.checked ? "ws-fcard__struck" : null, label);
        row.append(cb, text);
        list.append(row);
      }
      wrap.append(list);
    } else {
      const years = el("input", "input ws-fcard__years"); // typed: 2023, 2024
      years.value = (f.values ?? []).join(", "); years.placeholder = "2023, 2024"; years.maxLength = 200;
      years.setAttribute("aria-label", `Years to ${f.op === "notin" ? "exclude" : "include"} for ${nameOf(f)}`);
      years.addEventListener("change", () => { f.values = years.value.split(/[\s,;]+/).filter(Boolean); commit(dash, s); });
      if (chk.state === "invalid") fieldError(years, chk.error);
      wrap.append(years);
    }
    return wrap;
  }
  // General for a member list (D199): where the values come from — Select from list (the checklist), Custom value list (typed, one per line) or Use all (nothing selected) — then All / None over the
  // list and the Exclude box. Which source is showing is the dialog's own state (`filterDlg.source`), not the filter's: a list with nothing selected and Use all are the same filter.
  function generalPanel(dash, s, f) {
    const wrap = el("div", "ws-fpanel__general");
    const source = filterDlg?.source ?? "list", mode = memberMode(f);
    const group = el("div", "ws-fradios ws-fradios--row");
    group.setAttribute("role", "radiogroup"); group.setAttribute("aria-label", `Where the values of ${nameOf(f)} come from`);
    const name = `fsrc-${Math.random().toString(36).slice(2, 8)}`;
    const pick = (id) => { if (filterDlg) filterDlg.source = id; if (id === "all" && memberValues(f).length) { Object.assign(f, tickPatch(mode, [])); delete f.value; commit(dash, s); } filterDlg?.fill(); };
    for (const [id, text] of [["list", "Select from list"], ["custom", "Custom value list"], ["all", "Use all"]]) {
      const row = el("label", "ws-fopt");
      const r = el("input"); r.type = "radio"; r.name = name; r.value = id; r.checked = id === source;
      r.addEventListener("change", () => { if (r.checked) pick(id); });
      row.append(r, el("span", null, text));
      group.append(row);
    }
    wrap.append(group);
    let list = null;
    if (source === "list") { list = checklist(dash, s, f); wrap.append(list); }
    else if (source === "custom") {
      const area = el("textarea", "input ws-fpanel__custom");
      area.rows = 6; area.value = customListText(memberValues(f)); area.placeholder = "One value per line";
      area.setAttribute("aria-label", `Custom list of values for ${nameOf(f)}, one per line`);
      const note = el("span", "ws-fcard__warn"); note.hidden = true;
      area.addEventListener("change", () => {
        const values = parseCustomList(area.value);
        const typed = values.map((v) => filterValue(f.category, v, f.column)).find((r) => !r.ok); // each value as its field's type reads it (a number, a date …)
        const bad = values.length > LIMITS.inValues ? `A list can hold at most ${LIMITS.inValues} values.` : typed ? typed.error : "";
        note.hidden = !bad; note.textContent = bad;
        if (bad) return; // not applied: the box keeps what was typed
        Object.assign(f, tickPatch(mode, values)); delete f.value; commit(dash, s);
      });
      wrap.append(area, note);
    } else wrap.append(el("span", "ws-note", `Every value of ${nameOf(f)} is used.`));
    const foot = el("div", "ws-fpanel__row");
    const all = makeButton("All", "btn btn--quiet"), none = makeButton("None", "btn btn--quiet");
    all.disabled = none.disabled = source !== "list";
    all.addEventListener("click", () => { if (!list.pickAll(true)) toast("There are too many values to select them all; use Use all, or tick the ones you want.", "info"); });
    none.addEventListener("click", () => list.pickAll(false));
    const ex = el("label", "ws-fopt");
    const cb = el("input"); cb.type = "checkbox"; cb.checked = mode === "exclude";
    cb.addEventListener("change", () => { Object.assign(f, tickPatch(cb.checked ? "exclude" : "keep", memberValues(f))); delete f.value; commit(dash, s); });
    ex.append(cb, el("span", null, "Exclude"));
    foot.append(all, none, ex);
    wrap.append(foot);
    return wrap;
  }
  // The Summary box under the tabs (D199): the field and what the filter does, one row each. It follows the filter in place, so a tick that does not rebuild the dialog still updates it.
  function fillSummary(box, f) {
    const words = {
      name: nameOf(f), operand: (x) => filterSummary(x),
      measure: (x) => (x.topBy ? measureLabel(x.topBy) : ""),
      op: (x) => (x.category === "temporal" ? { ...OP_WORDS, ...DATE_OP_WORDS }[x.op] : OP_WORDS[x.op]) ?? "",
    };
    box.replaceChildren();
    for (const [k, v] of summaryRows(f, words)) { const row = el("div", "fdialog__sumrow"); row.append(el("dt", null, k), el("dd", null, v)); box.append(row); }
  }
  // The tab's own editor: the operator choice (when the tab hosts several), then the values. Every change applies at once, as before.
  function filterPanel(dash, s, f, tab) {
    const panel = el("div", "ws-fpanel");
    panel.setAttribute("role", "tabpanel");
    const chk = checkFilter(pv(f));
    if (tab.id === "special") { panel.append(specialPanel(dash, s, f)); return panel; }
    if (tab.id === "parts") { panel.append(partsPanel(dash, s, f, chk)); return panel; }
    if (tab.id === "general" && memberMode(f)) { panel.append(generalPanel(dash, s, f)); return panel; }
    const choice = opChoice(dash, s, f, tab);
    if (choice) panel.append(choice);
    if (memberMode(f)) panel.append(checklist(dash, s, f)); // the search box and every distinct value
    else panel.append(filterValueEditor(dash, s, f, chk)); // the value box, with the reason marked on the box that failed
    return panel;
  }
  // --- filters as controls on the chart (D198) -------------------------------------------------------------------------------------
  // Tableau's "Show Filter": a filter marked `card: { mode }` is also drawn as a control above the chart — a list or dropdown of members (one or several), a wildcard box, a range or a slider.
  // It is the SAME filter object the flyout card and the dialog edit (D195): the control writes the operator its mode needs and every edit goes through commit(). The controls live in their own
  // element and keep their DOM while the filter changed only by their own hand (stateSig), so ticking a list never reloads it or loses the focus.
  const qfCards = new WeakMap(); // a filter → { el, sig }
  const rangeBounds = new Map(); // `${db}.${table}.${column}` → Promise<{ min, max } | null>: one bounded min / max read per field
  function numericBounds(f) {
    const k = `${f.db}.${f.table}.${f.column}`;
    if (!rangeBounds.has(k)) {
      const ref = (agg) => ({ db: f.db, table: f.table, column: f.column, agg });
      rangeBounds.set(k, api.query({ from: { db: f.db, table: f.table }, joins: [], rowDimensions: [], columnDimensions: [], measures: [ref("min"), ref("max")], filters: [], limit: 1 })
        .then((r) => { const [min, max] = (r.rows?.[0]?.values ?? []).map(Number); return Number.isFinite(min) && Number.isFinite(max) && max > min ? { min, max } : null; })
        .catch(() => { rangeBounds.delete(k); return null; }));
    }
    return rangeBounds.get(k);
  }
  const quickList = (s) => [...s.filters.map((f) => ({ f, src: s.filters })), ...sharedFilters.map((f) => ({ f, src: sharedFilters }))].filter(({ f }) => quickMode(f));
  function renderQuickFilters(dash, s) {
    const host = document.getElementById("ws-qfilters");
    if (!host) return;
    const list = quickList(s);
    const els = list.map(({ f, src }) => {
      const mode = quickMode(f), sig = stateSig(f, mode, nameOf(f)), cached = qfCards.get(f);
      if (cached && cached.sig === sig && cached.sheet === s.id) return cached.el;
      const card = quickCard(dash, s, f, src, mode);
      qfCards.set(f, { el: card, sig, sheet: s.id });
      return card;
    });
    if (els.length !== host.children.length || els.some((e, i) => host.children[i] !== e)) host.replaceChildren(...els); // untouched controls are not moved (a move drops the focus)
    toggle(host, els.length > 0);
  }
  // A control writes its patch onto the filter, records the signature it will draw next time (so the render that follows keeps its DOM), and commits.
  const assignPatch = (f, patch) => { for (const [k, v] of Object.entries(patch ?? {})) { if (v === undefined) delete f[k]; else f[k] = v; } };
  function quickApply(dash, s, f, patch, keepDom = true) {
    assignPatch(f, patch);
    const cached = qfCards.get(f);
    if (cached && keepDom) cached.sig = stateSig(f, quickMode(f), nameOf(f));
    commit(dash, s);
  }
  function quickCard(dash, s, f, src, mode) {
    const card = el("div", "ws-qf");
    const head = el("div", "ws-qf__head");
    const label = nameOf(f);
    head.append(el("span", "ws-qf__name", label));
    const more = iconButton("more", `Options for the ${label} control`);
    more.setAttribute("aria-haspopup", "menu"); more.setAttribute("aria-expanded", "false");
    more.addEventListener("click", () => {
      const r = more.getBoundingClientRect();
      more.setAttribute("aria-expanded", "true");
      openContextMenu({ x: r.right, y: r.bottom + 4, label: `Options for the ${label} control`, returnFocus: () => more, onClose: () => more.setAttribute("aria-expanded", "false"),
        entries: () => [
          ...modesFor(f).map((m) => ({ type: "radio", label: QUICK_LABELS[m], checked: m === quickMode(f), onSelect: () => { f.card = { mode: m }; assignPatch(f, modePatch(f, m)); qfCards.delete(f); commit(dash, s); } })),
          { type: "sep" },
          { type: "item", label: "Edit filter…", onSelect: () => openFilterDialog(dash, s, f, src) },
          { type: "item", label: "Hide control", onSelect: () => { delete f.card; qfCards.delete(f); commit(dash, s); } },
        ] });
    });
    head.append(more);
    card.append(head, quickBody(dash, s, f, mode));
    return card;
  }
  function quickBody(dash, s, f, mode) {
    const name = nameOf(f), mode_ = memberMode(f) ?? "keep";
    const write = (patch) => quickApply(dash, s, f, patch);
    if (mode === "wildcard") {
      const i = el("input", "input ws-qf__text"); i.type = "search"; i.placeholder = "Search"; i.maxLength = LIMITS.filterValue;
      i.value = ["contains", "startsWith", "endsWith"].includes(f.op) ? f.value ?? "" : "";
      i.setAttribute("aria-label", `Text to match in ${name}`);
      i.addEventListener("change", () => write(wildcardPatch(f, i.value)));
      return i;
    }
    if (mode === "slider" || mode === "range") return quickRange(dash, s, f, mode);
    if (mode === "multi-list") {
      const wrap = memberList(f, mode_, memberValues(f), (next) => write({ ...tickPatch(mode_, next), value: undefined }));
      wrap.classList.add("ws-qf__members");
      return wrap;
    }
    const box = el("div", "ws-qf__body");
    const note = (t) => box.replaceChildren(el("span", "ws-note", t));
    note("Loading…");
    distinctOf(f).then((vals) => {
      const members = vals.map((v) => (v == null ? "" : String(v)));
      const aliases = metaOf(f).memberAliases;
      const memberText = (v) => (v === "" ? "—" : aliasOf(aliases, v) ?? v);
      if (mode === "single-dropdown") {
        const sel = el("select", "select select--light ws-qf__select");
        sel.setAttribute("aria-label", `Value of ${name}`);
        sel.add(new Option("(All)", ""));
        for (const v of members.slice(0, DISTINCT_SHOWN)) sel.add(new Option(memberText(v), v));
        const own = f.op === "=" ? String(f.value ?? "") : "";
        if (own && !members.includes(own)) sel.add(new Option(own, own));
        sel.value = own;
        sel.addEventListener("change", () => write(singlePatch(sel.value)));
        box.replaceChildren(sel);
      } else if (mode === "single-list") {
        const list = el("div", "ws-fcard__list"); list.setAttribute("role", "radiogroup"); list.setAttribute("aria-label", `Value of ${name}`);
        const own = f.op === "=" ? String(f.value ?? "") : "";
        const group = `qf-${Math.random().toString(36).slice(2, 8)}`;
        for (const v of ["(All)", ...members.slice(0, DISTINCT_SHOWN)]) {
          const val = v === "(All)" ? "" : v;
          const row = el("label", "ws-fcard__item");
          const r = el("input"); r.type = "radio"; r.name = group; r.checked = val === own;
          r.addEventListener("change", () => { if (r.checked) write(singlePatch(val)); });
          row.append(r, el("span", null, v === "(All)" ? v : memberText(v)));
          list.append(row);
        }
        box.replaceChildren(list);
      } else { // multi-dropdown: a button that opens the checklist under it
        const det = el("details", "ws-qf__dd");
        const sum = el("summary", "ws-qf__sum", "");
        const panel = memberList(f, mode_, memberValues(f), (next) => { write({ ...tickPatch(mode_, next), value: undefined }); sum.textContent = quickSummary(mode_, next); });
        panel.classList.add("ws-qf__panel");
        sum.textContent = quickSummary(mode_, memberValues(f));
        const place = () => { // under the button, in viewport coordinates (`fixed`, so the row's overflow never clips it)
          const r = sum.getBoundingClientRect();
          panel.style.left = `${r.left}px`; panel.style.top = `${r.bottom + 4}px`; panel.style.width = `${Math.max(r.width, 192)}px`; // 4px = --s1, 192px = 8 × --s6: what the stylesheet's min-width holds
        };
        const away = () => { det.open = false; };
        det.addEventListener("toggle", () => {
          const host = document.getElementById("ws-qfilters");
          if (det.open) { place(); host?.addEventListener("scroll", away, { once: true }); panel.querySelector("input")?.focus({ preventScroll: true }); }
          else host?.removeEventListener("scroll", away);
        });
        det.addEventListener("keydown", (e) => { if (e.key === "Escape" && det.open) { e.preventDefault(); e.stopPropagation(); det.open = false; sum.focus(); } });
        det.append(sum, panel);
        box.replaceChildren(det);
      }
    }).catch(() => note("(couldn't load values)"));
    return box;
  }
  const quickSummary = (mode, values) => (values.length === 0 ? "(All)" : `${mode === "exclude" ? "Not " : ""}${values.length === 1 ? values[0] || "—" : `${values.length} selected`}`);
  // A range: From / To boxes for any field; a numeric one also gets a slider over the field's own min and max (one bounded read, no filters).
  function quickRange(dash, s, f, mode) {
    const name = nameOf(f), wrap = el("div", "ws-qf__body");
    const [lo0, hi0] = f.op === "between" && Array.isArray(f.values) ? f.values : ["", ""];
    const box = el("span", "ws-pill__range");
    const mk = (ph, aria, v) => { const i = el("input", "input ws-pill__val"); i.placeholder = ph; i.value = v ?? ""; i.maxLength = LIMITS.filterValue; if (f.category === "numeric") i.inputMode = "decimal"; i.setAttribute("aria-label", `${aria} value of ${name}`); return i; };
    const lo = mk("From", "From", lo0), hi = mk("To", "To", hi0);
    const send = () => quickApply(dash, s, f, rangePatch(lo.value, hi.value), false); // an edit of the boxes redraws, so a bad bound is marked by the dialog and the readout follows
    lo.addEventListener("change", send); hi.addEventListener("change", send);
    box.append(lo, el("span", "ws-pill__range-sep", "–"), hi);
    wrap.append(box);
    const chk = checkFilter(pv(f));
    if (chk.state === "invalid") { wrap.append(el("span", "ws-fcard__warn", chk.error)); }
    if (mode === "slider" && f.category === "numeric" && typeof f.calc !== "string") {
      numericBounds(f).then((b) => {
        if (!b) return; // no range to drag over (a calculation, a source with no catalog table, an empty or constant column): the From / To boxes remain
        const step = sliderStep(b), decimals = Math.max(0, -Math.floor(Math.log10(step)));
        const fmt = (v) => String(Number(Number(v).toFixed(decimals)));
        const clamp = (v, d) => (Number.isFinite(Number(v)) && String(v).trim() !== "" ? Math.min(b.max, Math.max(b.min, Number(v))) : d);
        const slider = el("span", "ws-pill__slider");
        const mkr = (value, aria) => { const r = el("input", "ws-pill__slider-input"); r.type = "range"; r.min = b.min; r.max = b.max; r.step = step; r.value = value; r.setAttribute("aria-label", `${aria} slider of ${name}`); return r; };
        const a = mkr(clamp(lo0, b.min), "From"), z = mkr(clamp(hi0, b.max), "To");
        let timer = null;
        const sync = (moved) => { if (Number(a.value) > Number(z.value)) (moved === a ? z : a).value = moved.value; lo.value = fmt(a.value); hi.value = fmt(z.value); };
        for (const r of [a, z]) { r.addEventListener("input", () => sync(r)); r.addEventListener("change", () => { sync(r); clearTimeout(timer); timer = setTimeout(send, 500); }); } // a burst of arrow keys is one query
        slider.append(a, z);
        wrap.append(slider);
      });
    }
    return wrap;
  }
  // The filter's dialog (D195, D196, D199): Tableau's tabs over the one editor each tab needs — General (the values as checkboxes), Wildcard, Condition, Top, Range, Special …; an excluded mark shows its words.
  // A filter on an aggregated measure (`opts.measure`) opens its own editor here too. Every edit still applies at once (the chart is a live preview), but the dialog is a transaction: Apply keeps what is
  // there so far, OK keeps it and closes, Cancel / ✕ / Esc put the filter back as it was at the last Apply (a filter a drop has just made goes altogether), Reset empties it.
  // Only this dialog can change the filter while it is open (it is modal), so a list ticks itself in place (memberList's sync) and the other editors are rebuilt after each commit (refreshFilterDialog).
  function openFilterDialog(dash, s, f, src, opts = {}) {
    closeFilterDialog(false);
    const label = opts.measure ?? (f.op === "notmark" ? "Excluded mark" : nameOf(f));
    const dlg = el("dialog", "dialog fdialog");
    const head = el("div", "fdialog__head");
    const title = el("h3", "ws-toolpanel__title");
    title.id = "fdialog-title";
    title.append(icon("filter"), ` ${label}`);
    if (src === sharedFilters) title.append(" ", el("span", "ws-pill__badge", "Shared"));
    dlg.setAttribute("aria-labelledby", title.id);
    const close = iconButton("close", "Close");
    head.append(title, close);
    const body = el("div", "fdialog__body");
    const summary = el("dl", "fdialog__summary");
    const foot = el("div", "dialog__foot fdialog__foot");
    const resetBtn = makeButton("Reset", "btn btn--quiet fdialog__reset"), ok = makeButton("OK", "btn btn--primary"), cancel = makeButton("Cancel", "btn"), apply = makeButton("Apply", "btn");
    foot.append(resetBtn, ok, cancel, apply);
    dlg.append(head, body, foot);
    // The transaction: what the filter (or, for a measure filter, its `having`) was at the last Apply.
    const view = () => (opts.measure ? { having: f.having ?? null } : f);
    let saved = snapshot(view());
    const revert = () => {
      if (!opts.measure) { restore(f, saved); return; }
      if (saved.having == null) delete f.having; else f.having = JSON.parse(JSON.stringify(saved.having));
    };
    const sync = () => {
      apply.disabled = !changed(view(), saved);
      resetBtn.hidden = f.op === "notmark" || Boolean(opts.measure); // an excluded mark has nothing to empty; a measure filter's Reset would be Remove (no confirm, rule 12): its own Clear is in the editor
      const shown = !opts.measure && f.op !== "notmark";
      summary.hidden = !shown;
      if (shown) fillSummary(summary, f);
    };
    const fill = () => {
      body.replaceChildren();
      if (opts.measure) { body.append(havingEditor(dash, s, f, opts.measure)); return; }
      if (f.op === "notmark") { body.append(el("span", null, markExcludeWords(f.marks ?? []))); return; } // every value of the mark, together
      const tabs = tabsOf(f), active = tabOf(f, tabs) ?? tabs[0];
      if (filterDlg) filterDlg.key = shapeKey(f);
      body.append(tabBar(dash, s, f, tabs, active), filterPanel(dash, s, f, active), summary);
      sync();
    };
    filterDlg = { f, dlg, body, fill, sync, s, key: null, source: "list", measure: Boolean(opts.measure) };
    const finish = () => closeFilterDialog(true);
    const leave = () => { // Cancel, ✕, Esc: the last Apply comes back; a filter made by the drop that opened this dialog is taken off again
      if (opts.created) {
        const i = s.filters.indexOf(f);
        closeFilterDialog(false);
        if (i >= 0) { s.filters.splice(i, 1); commit(dash, s); }
        return;
      }
      const dirty = changed(view(), saved);
      closeFilterDialog(true);
      if (dirty) { revert(); commit(dash, s); }
    };
    close.addEventListener("click", leave);
    cancel.addEventListener("click", leave);
    ok.addEventListener("click", finish);
    apply.addEventListener("click", () => { saved = snapshot(view()); opts.created = false; sync(); });
    resetBtn.addEventListener("click", () => {
      resetFilter(f);
      if (filterDlg) filterDlg.source = "list";
      commit(dash, s);
      filterDlg?.fill();
    });
    dlg.addEventListener("cancel", (e) => { e.preventDefault(); leave(); });
    document.body.append(dlg);
    fill();
    sync();
    openDialog(dlg);
    (dlg.querySelector(".ws-fcard__search, .ws-ftab.is-active, input, select") ?? ok).focus({ preventScroll: true });
  }
  function closeFilterDialog(refocus) {
    if (!filterDlg) return;
    const { f, dlg } = filterDlg;
    filterDlg = null;
    closeDialog(dlg);
    if (refocus) cardButtons.get(f)?.focus({ preventScroll: true });
  }
  // After every render: the dialog follows its filter. A list syncs itself in place; the other editors are rebuilt (an invalid value is marked on its box) and the focus goes back to the same control.
  function refreshFilterDialog(s) {
    if (!filterDlg) return;
    const { f, body, fill, measure, key, sync } = filterDlg;
    const gone = measure ? !([...s.columns, ...s.rows].includes(f) && f.having) : !s.filters.includes(f) && !sharedFilters.includes(f);
    if (gone) { closeFilterDialog(false); return; }
    sync();
    if (!measure && f.op !== "notmark" && key === shapeKey(f) && inPlace(f)) return; // same tab, same list: it ticked itself
    const controls = () => [...body.querySelectorAll("input, select, button")];
    const at = controls().indexOf(document.activeElement);
    fill();
    if (at >= 0) controls()[at]?.focus({ preventScroll: true });
  }
  // The card's menu (D190): a ⋯ button that opens, under it, Include values / Exclude values (a member list), Apply on every dashboard (a filter on a plain column) and Remove filter.
  function cardMenu(dash, s, f, i, src) {
    const name = f.op === "notmark" ? "the excluded mark" : nameOf(f);
    const b = iconButton("more", `Options for ${name}`);
    b.classList.add("ws-fcard__menu");
    b.setAttribute("aria-haspopup", "menu"); b.setAttribute("aria-expanded", "false");
    const setMode = (mode) => { Object.assign(f, tickPatch(mode, memberValues(f))); delete f.value; commit(dash, s); }; // the selected members stay selected: only Include / Exclude changes
    const entries = () => {
      const mode = memberMode(f), out = [];
      if (mode) out.push({ type: "radio", label: "Include values", checked: mode === "keep", onSelect: () => setMode("keep") }, { type: "radio", label: "Exclude values", checked: mode === "exclude", onSelect: () => setMode("exclude") }, { type: "sep" });
      if (f.op !== "notmark") { // every operator the field's type allows (D194): the same list `tabsFor` groups into the dialog's tabs (a unit test pins that they are one set), so the two never drift
        const ops = opsFor(f.category, { calc: isCalcPill(f) });
        for (const v of ops.includes(f.op) ? ops : [...ops, f.op]) out.push({ type: "radio", label: OP_LABELS[v] ?? v, checked: v === f.op, onSelect: () => { setFilterOp(s, f, v); commit(dash, s); } });
        out.push({ type: "sep" });
      }
      if (canShow(f)) out.push({ type: "check", label: "Show filter", checked: Boolean(f.card), onSelect: () => { // Tableau's Show Filter: also draw it as a control above the chart (D198)
        if (f.card) { delete f.card; qfCards.delete(f); } else { const m = defaultMode(f); f.card = { mode: m }; assignPatch(f, modePatch(f, m)); }
        commit(dash, s);
      } }, { type: "sep" });
      if (f.op !== "notmark" && !isCalcPill(f)) out.push({ type: "check", label: "Apply on every dashboard", checked: src === sharedFilters, onSelect: () => toggleShared(dash, s, f, src, i) }, { type: "sep" });
      out.push({ type: "item", label: "Remove filter", onSelect: () => { src.splice(i, 1); commit(dash, s); } });
      return out;
    };
    b.addEventListener("click", () => {
      const r = b.getBoundingClientRect();
      b.setAttribute("aria-expanded", "true");
      openContextMenu({ x: r.right, y: r.bottom + 4, entries, label: `Options for ${name}`, returnFocus: () => b, onClose: () => b.setAttribute("aria-expanded", "false") });
    });
    return b;
  }
  // A list filter's card body: a search box over the column's distinct values and the list (bounded, cached; 200 shown), as in Tableau's filter card. A checked member is a SELECTED one in both modes (D190):
  // Include shows only the selected members, Exclude removes them and draws them struck through; "(All)" is the row that is checked while nothing is selected, and clicking it clears the selection.
  // A tick edits the filter in place: Include stays an `in`, Exclude a `not in` (a single `=` / `!=` becomes the list).
  function checklist(dash, s, f) {
    return memberList(f, memberMode(f), memberValues(f), (next) => { Object.assign(f, tickPatch(memberMode(f), next)); delete f.value; commit(dash, s); });
  }
  const searchOf = new WeakMap(); // a filter's search text: in memory only, kept across the rebuild every tick causes
  // Keep only / Exclude on the selected mark (D188): the mark becomes ordinary saved filters (a member checklist per text / whole-number key, folded into the field's existing list), the selection and
  // its card go, and the new filter's card opens in the Filters flyout. Nothing is half-applied: a view holds at most LIMITS.filters of them, and a value no filter can hold is refused with a toast.
  function applySelection(dash, s, action, sel = s.selection) {
    const r = selectionFilters(sel, action, s.filters, categoryOf, LIMITS.filters);
    if (!r.ok) { toast(r.error, "info"); return; }
    s.filters.splice(0, s.filters.length, ...r.filters);
    s.selection = null; legendFocus = null;
    openTool = "filters";
    commit(dash, s);
  }
  function memberList(f, mode, values, onValues) {
    const wrap = el("div", "ws-fcard__members");
    const search = el("input", "input ws-fcard__search");
    search.type = "search"; search.placeholder = "Search"; search.value = searchOf.get(f) ?? "";
    search.setAttribute("aria-label", `Search the values of ${nameOf(f)}`);
    const box = el("div", "ws-fcard__list");
    wrap.append(search, box);
    box.append(el("span", "ws-note", "Loading…"));
    const rows = []; // { row, label, raw, cb, text, val }
    let allBox = null;
    const sync = () => { // tick state, strike-through and (All) follow `values`, in place: the dialog is not rebuilt after each tick, so a second tick starts from the first
      if (allBox) allBox.checked = isAll(values);
      for (const r of rows) { r.cb.checked = !r.cb.disabled && isTicked(mode, values, r.val); r.text.classList.toggle("ws-fcard__struck", mode === "exclude" && r.cb.checked); }
    };
    let complete = false; // the whole list is on the screen (not cut at 200): only then can "All" select every value
    wrap.pickAll = (on) => { // the dialog's All / None: All ticks every value (Exclude: out), None clears the selection. False when the list is cut, so the caller can say so.
      if (on && !complete) return false;
      values = on ? rows.filter((r) => !r.cb.disabled).map((r) => r.val) : [];
      onValues(values); sync();
      return true;
    };
    const none = el("span", "ws-note", "No values match."); none.hidden = true;
    const applySearch = () => {
      let any = false;
      for (const r of rows) { r.row.hidden = !matchesSearch(r.label, r.raw, search.value); if (!r.row.hidden) any = true; }
      none.hidden = any || !rows.length;
    };
    search.addEventListener("input", () => { searchOf.set(f, search.value); applySearch(); });
    distinctOf(f).then((vals) => {
      box.replaceChildren();
      const aliases = metaOf(f).memberAliases;
      const shown = vals.slice(0, DISTINCT_SHOWN), seen = new Set(shown.map((v) => (v == null ? "" : String(v))));
      const members = [...shown, ...values.filter((v) => !seen.has(v))]; // the filter's own values past the first 200 (or not among the members) still show, so its state is never hidden
      const all = el("label", "ws-fcard__item ws-fcard__all");
      allBox = el("input"); allBox.type = "checkbox"; allBox.checked = isAll(values);
      allBox.addEventListener("change", () => { if (!allBox.checked) { allBox.checked = true; return; } values = []; onValues(values); sync(); }); // nothing to clear when it is already checked
      all.append(allBox, el("span", null, "(All)"));
      box.append(all);
      for (const v of members) {
        const val = v == null ? "" : String(v);
        const row = el("label", "ws-fcard__item");
        const cb = el("input"); cb.type = "checkbox"; cb.checked = isTicked(mode, values, val);
        if (mode === "exclude" && v === null) { cb.disabled = true; cb.checked = false; row.title = "Exclude keeps the rows that have no value"; } // the server's `not in` never drops them, so the box can't say they are out
        cb.addEventListener("change", () => { values = withTicked(mode, values, val, cb.checked); onValues(values); sync(); });
        const lab = aliasOf(aliases, v); // show the label; the raw value stays the filter value (and the tooltip / secondary text)
        const text = v == null ? "—" : lab ?? String(v);
        const textEl = el("span", mode === "exclude" && cb.checked ? "ws-fcard__struck" : null, text); // Exclude: a ticked member reads struck through, a mark beyond colour
        row.append(cb, textEl);
        if (lab !== undefined) { row.title = String(v); row.append(el("span", "ws-fcard__raw", String(v))); }
        box.append(row);
        rows.push({ row, label: text, raw: val, cb, text: textEl, val });
      }
      box.append(none);
      complete = vals.length <= DISTINCT_SHOWN && values.every((v) => seen.has(v));
      if (vals.length > DISTINCT_SHOWN) box.append(el("span", "ws-note", "Showing the first 200 values — search covers these."));
      if (!vals.length) box.append(el("span", "ws-note", "(no values)"));
      applySearch();
    }).catch(() => box.replaceChildren(el("span", "ws-note", "(couldn't load values)")));
    return wrap;
  }

  // Fill an `in`-filter multi-select from the column's distinct values (bounded, cached), preselecting
  // whatever is already chosen. Failures degrade to a disabled note rather than an error.
  async function populateDistinct(sel, f) {
    sel.append(new Option("Loading…", ""));
    let note = null; // "first 200" cap note, placed beside the select once it is in the DOM
    try {
      const vals = await distinctOf(f);
      sel.replaceChildren();
      const chosen = new Set(f.values ?? []);
      for (const v of vals.slice(0, DISTINCT_SHOWN)) {
        const lab = aliasOf(metaOf(f).memberAliases, v); // the option shows the label, its value (and title) stay raw
        const opt = new Option(v == null ? "—" : lab ?? String(v), v == null ? "" : String(v));
        if (lab !== undefined) opt.title = String(v);
        if (chosen.has(opt.value)) opt.selected = true;
        sel.add(opt);
      }
      if (!vals.length) sel.append(new Option("(no values)", ""));
      if (vals.length > DISTINCT_SHOWN) note = el("p", "ws-note", "Showing the first 200 values — more exist.");
    } catch {
      sel.replaceChildren(new Option("(couldn't load values)", ""));
    }
    if (note && sel.parentNode) sel.parentNode.append(note);
  }
  const DISTINCT_SHOWN = 200, DISTINCT_FETCH = DISTINCT_SHOWN + 1; // ask for one extra to know whether more exist
  const distinctCache = new Map();
  // A filter's members: a plain column's distinct values, or a calculated field's — its groups from a one-dimension query, in the
  // same bounded shape (the calculation is compiled by the server; nothing is evaluated here).
  async function distinctOf(f) {
    if (!isCalcPill(f)) return distinctFor(f.db, f.table, f.column);
    const plan = buildPlan({ ...emptySheet(), chartType: "table", rows: [{ calc: f.calc, db: "", table: "", column: f.column, category: f.category, role: "dimension" }] }, null);
    if (!plan) throw new Error("not plannable");
    const k = `calc:${JSON.stringify([plan.from, plan.joins, plan.rowDimensions])}`;
    if (!distinctCache.has(k)) {
      try { distinctCache.set(k, distinctMembers(await api.query({ from: plan.from, ...(plan.source ? { source: plan.source } : {}), ...(plan.sources ? { sources: plan.sources } : {}), joins: plan.joins, rowDimensions: plan.rowDimensions, columnDimensions: [], measures: [], filters: [], limit: DISTINCT_FETCH, sort: { column: "k0", desc: false } }))); }
      catch (e) { distinctCache.delete(k); throw e; }
    }
    return distinctCache.get(k);
  }
  async function distinctFor(db, table, column) {
    const k = `${db}.${table}.${column}`;
    if (!distinctCache.has(k)) {
      try {
        const source = sourceOfTable(entities, db, table); // a union / unpivot has no catalog table to ask: its members come from a one-dimension query
        const sql = customSqlOf(entities, db, table); // so does a card with custom SQL: its own query, not the catalog table
        distinctCache.set(k, source ? distinctMembers(await api.query(distinctPlan(source, column, DISTINCT_FETCH)))
          : sql ? distinctMembers(await api.query(distinctPlanSql(db, table, sql, column, DISTINCT_FETCH))) : await api.distinct(db, table, column, DISTINCT_FETCH));
      }
      catch (e) { distinctCache.delete(k); throw e; }
    }
    return distinctCache.get(k);
  }
  // Chart-type picker (one control; Show Me folded in): the current type's icon + name; its menu is a two-column grid of every
  // type. A type the sheet's fields can't draw is dimmed with the reason as its tooltip, the best fit carries the Show Me icon, and
  // picking one sets the type (one commit); Columns / Rows stay where they are.
  function chartTypePicker(dash, s) {
    const wrap = el("div", "menu ws-pick ws-pick--chart");
    const btn = el("button", "ws-pick__btn"); btn.type = "button";
    btn.title = "Chart type";
    btn.setAttribute("aria-label", `Chart type: ${chartLabel(s.chartType)}`);
    btn.append(icon(chartIcon(s.chartType)), el("span", "ws-pick__text", chartLabel(s.chartType)), caret());
    const list = el("div", "menu__list menu__list--start ws-charttypes");
    list.setAttribute("role", "menu"); list.setAttribute("aria-label", "Chart type"); list.hidden = true;
    const empty = !s.columns.length && !s.rows.length; // a drill level alone isn't "fields to suggest for"
    const options = showMeOptions(CHART_TYPES.map(([id]) => id), (type) => showMeCounts(s, type));
    for (const [v, lbl] of CHART_TYPES) {
      const o = options.find((x) => x.id === v);
      const item = radioItem(chartIcon(v), lbl, v === s.chartType, () => {
        if (s.chartType === v) return;
        s.chartType = v;
        commit(dash, s);
        focusPicker("ws-pick--chart");
      });
      item.dataset.type = v;
      if (o?.issue) { item.classList.add("is-unfit"); item.title = o.issue; }
      else if (o?.recommended && !empty) {
        const star = icon("show-me", { size: 14 }); star.classList.add("ws-charttypes__best");
        item.title = "Best fit for these fields"; item.insertBefore(star, item.querySelector(".menu__check"));
      }
      list.append(item);
    }
    wrap.append(btn, list);
    wireMenu(btn, list, { signal: headerAbort.signal });
    return wrap;
  }

  // Drop a field onto Columns/Rows. Default role from type (numeric → measure with sum, else
  // dimension); the pill's convert button can change it. Not allowed twice on the same shelf.
  function addField(dash, shelfKey, f) {
    const list = dash.sheet[shelfKey];
    if (list.some((x) => sameField(x, f))) return;
    const entry = slotEntry(f);
    entry.role = isCalcPill(f) ? f.role : defaultRole(f.column, f.category); // identifier-like numbers start as dimensions (D96)
    if (!allowed(dash, shelfKey, f, entry.role)) return;
    if (entry.role === "measure") entry.agg = isCalcPill(f) ? f.agg : defaultAgg(f);
    if (entry.agg === undefined) delete entry.agg;
    list.push(entry);
    normaliseShelf(dash.sheet, shelfKey); // keep dimensions ahead of measures
    commit(dash, dash.sheet);
  }
  // The stored shape of a dropped field. A calculated field carries its calc id, role and agg through unchanged.
  const slotEntry = (f) => (isCalcPill(f)
    ? { calc: f.calc, db: "", table: "", column: f.column, category: f.category, ...(f.role ? { role: f.role } : {}), ...(f.agg ? { agg: f.agg } : {}) }
    : { db: f.db, table: f.table, column: f.column, category: f.category });
  // A field's default aggregation (its setting when the column supports it, else sum).
  function defaultAgg(f) {
    const a = metaOf(f).agg;
    return a && aggsFor(f.category).includes(a) ? a : "sum";
  }
  // Refuse a drop that would break a shelf or view cap, telling the user why (same style as the filter cap).
  function allowed(dash, slot, f, role) {
    const r = checkAdd(dash.sheet, slot, f, role);
    if (!r.ok) toast(r.error, "info");
    return r.ok;
  }
  function addFilter(dash, f) {
    const refused = refusal(f, "filter");
    if (refused) { toast(refused, "info"); return; }
    if (dash.sheet.filters.length >= LIMITS.filters) { toast(`A view can have at most ${LIMITS.filters} filters.`, "info"); return; }
    if (isCalcPill(f)) { // row-level only (D82): an aggregate calculation is named and refused
      const problem = filterCalcProblem(f, calcFieldCtx());
      if (problem) { toast(problem, "info"); return; }
      dash.sheet.filters.push(newCalcFilter(f));
    } else dash.sheet.filters.push(newFilter(f)); // a text dimension starts as an "in" list
    const made = dash.sheet.filters[dash.sheet.filters.length - 1];
    commit(dash, dash.sheet);
    openFilterDialog(dash, dash.sheet, made, dash.sheet.filters, { created: true }); // what to filter out is not decided by the drop (D199): the dialog asks, and Cancel takes the new filter off again
  }
  // Drop a field onto Color. Categorical fields are discrete (group-bys → coloured series; up to three, a mark's colour is its combination of members);
  // a numeric field is continuous (gradient — see colorMode/planMeasures) and replaces them all, as a dimension replaces a measure.
  function addColor(dash, f) {
    if (!allowed(dash, "color", f, isCalcPill(f) ? f.role : "dimension")) return;
    const entry = isCalcPill(f) ? { ...slotEntry(f), role: f.role } : { ...slotEntry(f), role: "dimension" };
    dash.sheet.color = addColourField(dash.sheet.color, entry).list;
    commit(dash, dash.sheet);
  }

  // --- encodings toolbar (redesign 2) --------------------------------------
  // All non-Columns/Rows encodings live in one compact icon+text toolbar. Each entry is a "tool": a
  // button that (a) is a drop target for a field, and (b) toggles a small editor panel showing/removing
  // its current field(s). Which tools stay visible vs. in "More" is decided by toolbar-rules.js.
  // Everything still feeds the SAME bounded query (planDims/planMeasures) — no new query shape.
  function buildTools(dash, s) {
    const m = s.marks ?? (s.marks = defaultMarks());
    const colorFields = s.color ?? (s.color = []);
    const drillLevels = s.drill?.levels ?? [];
    const one = (field, clear) => (field ? [markPill(field, clear)] : []); // single-field pill list
    const tools = [
      { key: "color", icon: "color", label: "Color", count: colorFields.length,
        pills: colorFields.map((f, i) => colorPill(dash, s, f, i)), onDrop: (f) => addColor(dash, f),
        hint: "Drop fields — categorical (up to 3, combined) = colour series, numeric = gradient",
        editor: openTool === "color" ? colourEditor(dash, s) : null, // the palette and effects, like Tableau's Color button
        note: colorFields.length && colorMode(s) === "discrete" && !COLOR_USES.has(s.chartType)
          ? "A categorical Colour field splits Bar, Line, Area, Stacked, Scatter, Pie, Donut, Gantt and Table — or drop a numeric field for a gradient."
          : colorMode(s) === "discrete" && colorFields.length > 1 && !MULTI_COLOUR_TYPES.has(s.chartType) && COLOR_USES.has(s.chartType)
            ? "A Gantt or Table splits by the first Colour field only." : null },
      { key: "size", icon: "size", label: "Size", count: m.size ? 1 : 0,
        pills: one(m.size, () => { m.size = null; commit(dash, s); }), onDrop: (f) => addSize(dash, f),
        hint: "Drop a measure to size the marks by value, or a dimension to give each member a step: scatter bubbles, bar, Gantt bar and line thickness, area markers, treemap area, Text / Table font size",
        editor: openTool === "size" ? tileEditor(dash, s, "size") : null,
        note: s.chartType === "gantt" && m.size && isSizeDimension(m.size) ? sizeChannel("gantt", shelfMeasureCount(s), true).note : null },
      { key: "label", icon: "label", label: "Label", count: m.label ? 1 : 0,
        pills: one(m.label, () => { m.label = null; commit(dash, s); }), onDrop: (f) => addMarkSingle(dash, "label", f),
        hint: "Drop a field to write its value on each mark", editor: openTool === "label" ? tileEditor(dash, s, "label") : null },
      { key: "detail", icon: "detail", label: "Detail", count: (m.detail ?? []).length,
        pills: (m.detail ?? []).map((f, i) => markPill(f, () => { m.detail.splice(i, 1); commit(dash, s); })), onDrop: (f) => addMarkList(dash, "detail", f),
        hint: "Drop dimensions to add mark granularity (no visual channel)" },
      { key: "tooltip", icon: "tooltip", label: "Tooltip", count: (m.tooltip ?? []).length,
        pills: (m.tooltip ?? []).map((f, i) => markPill(f, () => { m.tooltip.splice(i, 1); commit(dash, s); })), onDrop: (f) => addMarkList(dash, "tooltip", f),
        hint: "Drop fields to list in each mark's tooltip", editor: openTool === "tooltip" ? tileEditor(dash, s, "tooltip") : null,
        noSlot: true }, // the flyout is the Edit tooltip button alone: no drop row (the tile itself still takes a dropped field)
      { key: "shape", icon: "shape", label: "Shape", count: m.shape ? 1 : 0,
        pills: one(m.shape, () => { m.shape = null; commit(dash, s); }), onDrop: (f) => addShape(dash, f),
        hint: "Drop a categorical field for per-value point symbols, or a measure to bin its values into symbols (scatter)",
        editor: openTool === "shape" ? tileEditor(dash, s, "shape") : null,
        note: m.shape && !shapeChannel(s.chartType, !isShapeDimension(m.shape)).ok ? shapeChannel(s.chartType, !isShapeDimension(m.shape)).note : null },
      { key: "path", icon: "path", label: "Path", count: m.path ? 1 : 0,
        pills: one(m.path, () => { m.path = null; commit(dash, s); }), onDrop: (f) => addMarkSingle(dash, "path", f),
        hint: "Drop a field to order a line/area's vertices", editor: openTool === "path" ? tileEditor(dash, s, "path") : null },
      { key: "angle", icon: "angle", label: "Angle", count: m.angle ? 1 : 0,
        pills: one(m.angle, () => { m.angle = null; commit(dash, s); }), onDrop: (f) => addAngle(dash, f),
        hint: "A radial magnitude — pie already maps its measure to angle" },
      { key: "filters", icon: "filter", label: "Filters", count: s.filters.length + sharedFilters.length + measureFilters(s).length,
        pills: [...s.filters.map((f, i) => filterPill(dash, s, f, i, s.filters)),
          ...sharedFilters.map((f, i) => filterPill(dash, s, f, i, sharedFilters)),
          ...measureFilters(s).map((m) => measureFilterPill(dash, s, m)),
          ],
        onDrop: (f) => addFilter(dash, f),
        hint: "Drop a field to filter the view by it — share a filter (link button) to apply it on every dashboard",
        note: sharedNote(s), editor: filtersInFly(s) ? filterCards(dash, s) : null },
      { key: "period", icon: "calendar", label: "Dates", count: s.period ? 1 : 0,
        pills: s.period ? [markPill(s.period, () => { s.period = null; commit(dash, s); })] : [],
        onDrop: (f) => setPeriod(dash, f), editor: openTool === "period" ? tileEditor(dash, s, "period") : null,
        hint: "Drop a date field to limit the view to a range — and compare it with another period" },
      { key: "drill", icon: "drill", label: "Drill", count: drillLevels.length,
        pills: drillLevels.map((f, i) => drillLevelPill(dash, s, f, i)), onDrop: (f) => addDrillLevel(dash, f),
        hint: "Drop ≥2 same-table fields to build a drill hierarchy (year → quarter → month), or use one from the Hierarchies dialog",
        note: drillLevels.length === 1 ? "Add another same-table field to drill." : null },
      { key: "pages", icon: "pages", label: "Pages", count: s.pages ? 1 : 0,
        pills: s.pages ? [pagesPill(dash, s)] : [], onDrop: (f) => addPages(dash, f),
        hint: "Drop a dimension to step/animate the view through its members", editor: openTool === "pages" ? tileEditor(dash, s, "pages") : null },
    ];
    // For the editor flyout: whether a slot takes several fields.
    const multi = new Set(["color", "detail", "tooltip", "filters", "drill"]);
    const inputs = flyoutInputs(s); // a tile whose flyout has a control for this chart type is not quiet (marks-flyout-model.js)
    return tools.map((t) => ({ ...t, multi: multi.has(t.key), controls: flyoutSections(t.key, inputs).length > 0 }));
  }

  // A toolbar button: icon + short text, a count badge when it holds field(s), and drop-target + click.
  function toolButton(dash, s, tool) {
    const set = tool.count > 0;
    const btn = el("button", `ws-tool${openTool === tool.key ? " is-active" : ""}${set ? " is-set" : ""}`);
    btn.type = "button";
    btn.setAttribute("aria-pressed", String(openTool === tool.key));
    btn.setAttribute("aria-expanded", String(openTool === tool.key));
    btn.setAttribute("aria-controls", "ws-toolfly");
    btn.dataset.tool = tool.key;
    btn.setAttribute("aria-label", `${tool.label}${set ? ` (${tool.count} field${tool.count > 1 ? "s" : ""})` : " (empty)"}`);
    btn.title = tool.hint || tool.label;
    btn.append(icon(tool.icon), el("span", "ws-tool__text", tool.label));
    if (set) btn.append(el("span", "ws-tool__badge", String(tool.count)));
    btn.addEventListener("click", () => { openTool = openTool === tool.key ? null : tool.key; focusFly = openTool !== null; choicesFor = null; calcFor = null; formatOpen = false; renderShelves(); });
    btn.addEventListener("dragover", (e) => { if (hasField(e)) { e.preventDefault(); btn.classList.add("is-over"); } });
    btn.addEventListener("dragleave", () => btn.classList.remove("is-over"));
    btn.addEventListener("drop", (e) => {
      btn.classList.remove("is-over");
      const f = readField(e);
      if (f) { e.preventDefault(); openTool = tool.key; choicesFor = null; calcFor = null; tool.onDrop(f); } // set open BEFORE onDrop's commit re-renders
    });
    return btn;
  }

  // The Filters flyout shows the filter cards (values, bounds, checklists) under its pills, so they stay editable while it is open.
  const filtersInFly = (s) => openTool === "filters" && !calcFor && !choicesFor;
  // The editor panel for the open tool: its title, the field pills it holds over a drop zone, then its own editor / note.
  function toolPanel(dash, s, tool) {
    if (tool.key === "tooltip" && tipFly?.sheet === s && tipFly.panel) return tipFly.panel; // the same nodes, so the editor inside is never detached (its caret and selection survive a commit)
    const panel = el("div", "ws-toolpanel");
    panel.tabIndex = -1;
    panel.setAttribute("role", "group");
    const head = el("div", "ws-toolpanel__head");
    const title = el("span", "ws-toolpanel__title");
    title.id = `ws-toolpanel-${tool.key}`;
    panel.setAttribute("aria-labelledby", title.id);
    title.append(icon(tool.icon), ` ${tool.label}`);
    head.append(title);
    const close = iconButton("close", "Close editor");
    close.addEventListener("click", () => closeFly());
    head.append(close);
    panel.append(head);
    if (tool.noSlot) { if (tool.editor) panel.append(tool.editor); if (tool.key === "tooltip" && tipFly?.sheet === s) tipFly.panel = panel; return panel; } // no field slot: the editor is the whole flyout
    if (tool.key === "filters" && tool.editor) { // the filter cards already list every filter (each with its own menu), so the pills' slot would repeat them: the cards are the flyout, and the whole panel takes a dropped field
      wireFieldDrop(panel, tool.onDrop);
      panel.append(tool.editor);
      if (tool.note) panel.append(el("span", "ws-shelf__note", tool.note));
      return panel;
    }
    const zone = el("div", "ws-toolpanel__zone"); // the dashed drop target holds the pills only (none, no zone)
    for (const p of tool.pills) zone.append(p);
    const slot = slotSection(tool.pills.length ? zone : addFieldRow(tool)); // before a drop the slot is the Drop Field Here row (a target only, no list, D156); once it holds a field, only the pills' zone
    wireFieldDrop(slot, tool.onDrop); // the whole slot takes the drop, so an empty one still does
    if (tool.editor?.classList.contains("ws-flyedit")) firstSection(tool.editor, tool.label).prepend(slot); // the field is what the tile works from: it opens the first section, not an extra one
    else panel.append(slot);
    if (tool.editor) panel.append(tool.editor);
    if (tool.note) panel.append(el("span", "ws-shelf__note", tool.note));
    return panel;
  }
  // The slot: one section of the flyout, either the Drop Field Here row (nothing held yet) or the drop zone holding the pills (never both). The whole slot takes the drop either way.
  function slotSection(...nodes) { const sec = el("div", "ws-toolpanel__slot"); sec.append(...nodes); return sec; }
  // "Drop Field Here": a quiet, non-interactive row, shown only while the tool holds no field, that says where a dragged field lands (the slot's drop handler, wireFieldDrop, does the work).
  // There is no list to pick from: fields come from the field pane by drag and drop only (D156).
  function addFieldRow(tool) {
    const row = el("div", "ws-addfield");
    row.append(el("span", null, "Drop Field Here"));
    return row;
  }
  // Show (or clear) the flyout and put it level with its slot.
  function mountFly(panel) {
    if (!panel) { toolFly.hidden = true; toolFly.replaceChildren(); return; }
    toolFly.id = "ws-toolfly";
    toolFly.classList.toggle("ws-toolfly--wide", openTool === "tooltip"); // the Tooltip editor's toolbar and text need more than the 320px the other tiles' controls do
    if (toolFly.firstElementChild !== panel || toolFly.childElementCount !== 1) toolFly.replaceChildren(panel); // the kept Tooltip panel stays attached: re-attaching it would drop the editor's focus
    toolFly.hidden = false;
    placeFly();
    if (focusFly) { focusFly = false; if (tipFly?.panel === panel) tipFly.editor.focus(); else panel.focus({ preventScroll: true }); }
  }
  // Right of the field pane, level with the open slot but below the shelves, kept inside the worksheet. Reads layout, so it also runs on scroll / resize.
  function placeFly() {
    if (toolFly.hidden) return;
    const host = worksheetEl.getBoundingClientRect();
    const tile = marksGrid.querySelector(".ws-tool.is-active");
    const paneShown = !fieldsEl.hidden && tile?.offsetParent;
    const left = (paneShown ? fieldsEl.getBoundingClientRect().right : host.left) - host.left + 8;
    const wanted = paneShown ? tile.getBoundingClientRect().top - host.top : 8;
    const belowShelves = shelvesEl.getBoundingClientRect().bottom - host.top + 8; // Columns and Rows stay uncovered: they are drop targets too
    const top = Math.max(8, Math.min(Math.max(wanted, belowShelves), host.height - toolFly.offsetHeight - 8));
    toolFly.style.maxWidth = `${Math.max(240, host.width - left - 8)}px`; // never past the worksheet's right edge: the wider Tooltip flyout would otherwise run off a narrow window
    toolFly.style.left = `${left}px`;
    toolFly.style.top = `${top}px`;
  }
  function closeFly({ refocus = true } = {}) {
    tipFly?.editor.flush({ final: true }); // the last typing is committed first (an invalid draft is reverted, with a toast, when the editor is dropped: disposeTipFly)
    const key = openTool;
    openTool = null; focusFly = false; flyFocus = null;
    renderShelves();
    if (refocus) marksGrid.querySelector(`.ws-tool[data-tool="${key}"]`)?.focus({ preventScroll: true });
  }
  // It floats over the chart's corner, so pressing the chart itself puts it away (the press still reaches the chart). The field pane,
  // shelves and the panel are left alone: that is where fields are dragged from and to.
  document.addEventListener("pointerdown", (e) => { if (!toolFly.hidden && chartEl.contains(e.target)) closeFly({ refocus: false }); });
  toolFly.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !e.defaultPrevented && !e.target.closest?.("select, input, textarea")) { e.preventDefault(); e.stopPropagation(); closeFly(); }
  });
  fieldsEl.addEventListener("scroll", placeFly, { passive: true });
  toolFly.addEventListener("scroll", placeFly, { passive: true }); // the flyout's size can change as it scrolls
  window.addEventListener("resize", placeFly);
  new ResizeObserver(placeFly).observe(toolFly);
  new ResizeObserver(placeFly).observe(fieldsEl);

  // --- Tooltip text ---------------------------------------------
  // The fields the last drawn chart offers ([{ name, sample }]) — the Edit tooltip modal's Insert menu and live preview.
  // Keyed by sheet and cleared at the start of each drawing (worksheet-render.js), so it only ever holds the drawn view's fields.
  let tooltipCatState = { sheet: null, list: [] };
  const setTooltipCat = (sheet, list) => { tooltipCatState = { sheet, list }; };
  // The fields the last drawn chart offers a label template (Label flyout → Text): the same shape as the tooltip's, kept apart because a chart the tooltip template cannot reach (a colour split) still has labels.
  let labelCatState = { sheet: null, list: [] };
  const setLabelCat = (sheet, list) => { labelCatState = { sheet, list }; };
  // Label flyout → Text: the template in a field (typed, or built in the editor behind "…"); empty keeps the automatic text. `store(key, value)` commits.
  function labelTextControl(dash, s, f, store) {
    const wrap = el("div", "ws-fmt-field ws-fmt-text");
    wrap.append(el("span", "ws-fmt-label", "Text"));
    const row = el("div", "ws-fmt-text__row");
    const inp = el("input", "input ws-fmt-input ws-fmt-text__input");
    inp.type = "text"; inp.value = labelTextOf(f) ?? ""; inp.placeholder = "<Value>"; inp.maxLength = LIMITS.labelText; inp.setAttribute("aria-label", "Label text");
    let ticked = false; // a live tick applied something: a refused release puts the kept text back on the chart too
    const frames = liveFrames((text) => { const r = cleanLabelText(text); if (r.ok) { store("labelText", r.value); ticked = true; } }); // the label follows the typing; an invalid text waits for the release
    inp.addEventListener("input", () => frames.push(inp.value));
    inp.addEventListener("change", () => {
      frames.cancel();
      const r = cleanLabelText(inp.value);
      if (!r.ok) { toast(r.error, "danger"); inp.value = labelTextOf(f) ?? ""; if (ticked) { ticked = false; store("labelText", labelTextOf(f) ?? null); } return; } // the redraw puts the kept text back
      store("labelText", r.value);
    });
    const dots = el("button", "btn btn--ghost ws-fmt-dots", "\u2026"); dots.type = "button";
    dots.setAttribute("aria-label", "Edit label text"); dots.title = "Edit label text\u2026";
    dots.addEventListener("click", () => openLabelTextDialog({
      text: labelTextOf(f) ?? "", fields: labelCatState.sheet === s ? labelCatState.list : [],
      onClose: () => document.querySelector('[data-fly-ctl="labelText"] .ws-fmt-dots')?.focus(),
      onApply: (text) => { const r = cleanLabelText(text); if (r.ok) store("labelText", r.value); },
    }));
    row.append(inp, dots);
    wrap.append(row);
    return wrap;
  }
  // The Tooltip flyout is the whole Edit Tooltip editor (tooltip-editor.js: text and its formatting, the preview, the behaviour, the field formats, the card's fields), committing live.
  // A commit re-renders the worksheet and so rebuilds the flyout, which would drop the caret, the selection, an open Insert list and the undo steps: so the editor is built once per
  // sheet and its panel is kept in place (renderShelves reuses it, mountFly does not re-attach it) for as long as the Tooltip flyout stays open on that sheet.
  let tipFly = null; // { sheet, dash, editor, panel }
  function disposeTipFly() { // every way out of the Tooltip flyout ends here: an invalid draft that was never committed is reverted, and says so
    if (!tipFly) return;
    const t = tipFly; tipFly = null;
    const why = t.editor.unsaved();
    t.editor.destroy();
    if (why) toast(`Tooltip text not saved: ${why}`);
  }
  function tooltipFly(dash, s) {
    if (tipFly && tipFly.sheet === s) { tipFly.dash = dash; tipFly.editor.sync(); return tipFly; }
    disposeTipFly();
    const t = { sheet: s, dash, editor: null, panel: null };
    t.editor = createTooltipEditor({
      section: flySection,
      state: () => { // read each time: the Format panel, a drop on the tile and the chart's drawing all change these under the editor
        const sh = t.sheet, inputs = gateInputs(sh);
        return {
          text: sh.tooltipText ?? "", style: sh.tooltipStyle ?? null, formats: sh.tooltipFormats ?? null, format: sh.format ?? {},
          fields: tooltipCatState.sheet === sh ? tooltipCatState.list : [],
          behaviour: CHART_LIKE.has(sh.chartType) ? { type: sh.chartType, gate: buttonGate(inputs), note: buttonNote(inputs) } : null,
          markFields: (sh.marks?.tooltip ?? []).map((f) => nameOf(f)),
        };
      },
      commit: (patch) => applyTooltip(t.dash, t.sheet, patch),
    });
    tipFly = t;
    return t;
  }
  // One group of the editor at a time: the text group (text, styles, field formats), the whole next Format, or one Tooltip-card field to drop. An unchanged group changes nothing: no redraw, no dirty workbook.
  function applyTooltip(dash, s, p) {
    const same = (a, z) => JSON.stringify(a ?? null) === JSON.stringify(z ?? null);
    let changed = false;
    if ("text" in p) {
      const t = checkTooltipText(p.text), st = checkTooltipStyle(p.style, t.value ?? undefined), fm = checkTooltipFormats(p.formats);
      if (!t.ok || !st.ok || !fm.ok) return;
      const nextStyle = t.value ? st.value : null, nextFormats = t.value ? fm.value : null;
      if (!(t.value === (s.tooltipText ?? null) && same(nextStyle, s.tooltipStyle) && same(nextFormats, s.tooltipFormats))) {
        s.tooltipText = t.value;
        if (t.value && nextStyle) s.tooltipStyle = nextStyle; else delete s.tooltipStyle;
        if (nextFormats) s.tooltipFormats = nextFormats; else delete s.tooltipFormats;
        changed = true;
      }
    }
    if (p.format && !same(p.format, s.format ?? {})) { s.format = p.format; changed = true; }
    for (const i of [...(p.dropMarkFields ?? [])].sort((x, y) => y - x)) { s.marks?.tooltip?.splice(i, 1); changed = true; }
    if (changed) commit(dash, s);
  }

  // --- Member colours ---------------------------------------------
  // The members the last drawn chart colours by a discrete field ({ field, members: [{ name, raw }] }), keyed
  // by sheet and cleared at the start of each drawing. "Edit member colours…" opens a dialog (member-colours-dialog.js) that
  // stages the picks; Save stores them as validated #rrggbb in sheet.memberColors (Dashboard/colour-model.js) with one commit.
  let memberState = { sheet: null, field: null, members: [] };
  let memberRedraw = null;
  const setMemberState = (sheet, field, members) => { memberState = { sheet, field, members }; memberRedraw?.(); };
  function memberColourEditor(dash, s) {
    const box = el("div", "ws-memcol");
    const btn = el("button", "btn btn--ghost ws-memcol__open", "Edit member colours\u2026"); btn.type = "button";
    const draw = () => {
      if (!box.isConnected && btn.dataset.drawn) return;
      btn.dataset.drawn = "1";
      const st = memberState.sheet === s ? memberState : { field: null, members: [] };
      btn.disabled = !st.field;
      btn.title = st.field ? "" : "Colour by a field (Colour shelf, Pie slices) to colour its members";
    };
    btn.addEventListener("click", () => {
      const st = memberState.sheet === s ? memberState : null;
      if (!st?.field) return;
      openMemberColoursDialog({
        fieldKey: fieldColorKey(st.field), members: st.members.map((m) => ({ name: m.name, raw: m.raw })), current: s.memberColors ?? {}, palettes,
        onClose: () => { // the commit rebuilds the flyout (after this returns): find the new button then, not the old node
          const back = () => document.querySelector(".ws-memcol__open")?.focus({ preventScroll: true });
          back(); requestAnimationFrame(back);
        },
        onSave: (map, nextPalettes) => {
          if (JSON.stringify(nextPalettes) !== JSON.stringify(palettes)) setPalettes(nextPalettes); // imported / removed palettes: workbook data, no chart redraw
          if (JSON.stringify(map) === JSON.stringify(s.memberColors ?? {})) return;
          s.memberColors = map; commit(dash, s);
        },
      });
    });
    box.append(btn);
    memberRedraw = draw;
    draw();
    return box;
  }

  // --- The Color flyout's controls ----------------------------------
  // What Format held for colour (the continuous scale, Reverse palette, member colours, Opacity, Border thickness, Line markers) is the Color tile's flyout,
  // like Tableau's Color button. Which controls show is colour-flyout-model.js; every control keeps its stored key and its commit.
  // A commit rebuilds the flyout (worksheet:changed → renderShelves), so the control last changed is remembered and focused again.
  let flyFocus = null;
  let limitsOpen = false;
  let flyFocusSub = null; // which part of a control with several (Font: family, size, bold) changed: its aria-label
  function restoreFlyFocus() {
    if (!flyFocus || !openTool) return;
    const key = flyFocus, sub = flyFocusSub; flyFocus = null; flyFocusSub = null;
    const within = (q) => toolFly.querySelector(q.split(",").map((x) => `[data-fly-ctl="${key}"] ${x.trim()}`).join(", ")); // every alternative scoped to this control
    const target = (sub && within(`[aria-label="${CSS.escape(sub)}"]`)) || within('select, input, .ws-swatch[aria-pressed="true"], .ws-fmt-tile[aria-pressed="true"]');
    target?.focus({ preventScroll: true });
  }
  // The pieces every Marks flyout is made of (Color's, and each tile's own controls; the keys come from marks-flyout-model.js / colour-flyout-model.js).
  // flyCtl remembers which control changed (capture: before the control's own handler rebuilds the flyout); flySection is one hairline-divided section
  // with an aria-label, and a visible heading only when `heading` asks for one (its controls do not name it); flyEditor is the editor's root (null when no section has a control,
  // so the flyout is the slot alone). A heading tells sections apart, so a flyout left with one section shows none: the title band names it.
  function flyCtl(key, node) {
    node.dataset.flyCtl = key;
    for (const x of node.querySelectorAll("select, input")) x.addEventListener("change", () => { flyFocus = key; flyFocusSub = x.getAttribute("aria-label"); }, true);
    for (const x of node.querySelectorAll('button.ws-swatch[aria-pressed="false"], button.ws-fmt-tile[aria-pressed="false"]')) x.addEventListener("click", () => { flyFocus = key; flyFocusSub = null; }, true);
    for (const x of node.querySelectorAll("button.ws-fmt-bold, button.ws-fmt-step")) x.addEventListener("click", () => { flyFocus = key; flyFocusSub = x.getAttribute("aria-label"); }, true);
    return node;
  }
  function flySection(label, nodes = [], heading = false) {
    const group = el("div", "ws-flyedit__group");
    group.setAttribute("role", "group"); group.setAttribute("aria-label", label);
    group.dataset.section = label;
    if (heading) { const h = el("div", "ws-flyedit__heading", label); h.setAttribute("aria-hidden", "true"); group.append(h); } // the group's aria-label names it for a screen reader
    group.append(...nodes);
    return group;
  }
  function flyEditor(sections, extraClass = "") {
    const root = el("div", `ws-flyedit${extraClass ? ` ${extraClass}` : ""}`);
    for (const s of sections) if (s?.childElementCount) root.append(s);
    if (root.childElementCount < 2) for (const h of root.querySelectorAll(".ws-flyedit__heading")) h.remove(); // one section: nothing to tell apart from
    return root.childElementCount ? root : null;
  }
  // The first section of a flyout editor (the one the field slot opens), made when the editor has none under that label.
  function firstSection(root, label) {
    let group = root.querySelector(":scope > .ws-flyedit__group");
    if (!group) { group = flySection(label); root.prepend(group); }
    return group;
  }
  // The inputs marks-flyout-model.js reads, from the worksheet: what each tile's flyout may show for this chart type and what the tile holds.
  function flyoutInputs(s) {
    const f = s.format ?? {}, isChart = CHART_LIKE.has(s.chartType);
    const labelCtx = labelContext(s);
    return {
      chartType: s.chartType, isChart,
      heatmapCircle: f.heatmapShape === "circle",
      sizeEdit: Boolean(s.marks?.size && SIZE_SCALE_TYPES.has(s.chartType) && sizeChannel(s.chartType, shelfMeasureCount(s), isSizeDimension(s.marks.size)).ok), // Edit Sizes: only while the chart draws the Size it holds
      shapeBins: Boolean(shapeMeasureOf(s)),
      memberShapes: SCATTER_TYPES.has(s.chartType) && Boolean(s.marks?.shape) && isShapeDimension(s.marks.shape), // a measure on Shape has bins, not members
      labelsDrawn: labelCtx.drawn,
      labelChart: isChart && LABEL_TYPES.has(s.chartType), // the chart type draws labels: the Label controls are offered, and sit disabled until a label is drawn
      labelMarks: isChart && labelModesFor({ ...labelCtx, drawn: true }).length > 1,
      labelPosition: isChart && labelPositionsFor({ ...labelCtx, drawn: true }).length > 0,
      lineKeys: linesTakeStyle(s.chartType) ? lineKeysFor(s) : [],
      pagesSet: Boolean(s.pages),
      periodSet: Boolean(s.period),
      compare: Boolean(s.period && s.period.compare !== "none"),
    };
  }

  // Each tile's own controls (marks-flyout-model.js decides which show for this chart type): what Format held for Size, Shape, Label, Tooltip, Path and Dates.
  // Every control keeps its stored key and its commit; only where it lives changed (D155). Returns a flyout editor, or null when the tile has none (the slot alone).
  function tileEditor(dash, s, key) {
    if (key === "tooltip") return tooltipFly(dash, s).editor.root; // the whole editor, kept in place across renders (tooltipFly)
    const sections = flyoutSections(key, flyoutInputs(s));
    if (!sections.length) return null;
    const f = s.format ?? (s.format = defaultFormat());
    const set = (patch) => { s.format = { ...f, ...patch }; commit(dash, s); };
    const replaceFormat = (next) => { s.format = next; commit(dash, s); };
    const wired = (prefix, wire) => { const tmp = el("div"); wire(tmp); return [...tmp.children].map((n, i) => flyCtl(`${prefix}:${i}`, n)); }; // the helpers that append their own controls to a panel
    const labelCtx = labelContext(s);
    const storeLabel = (key, value) => { s.format = { ...f }; if (value) s.format[key] = value; else delete s.format[key]; commit(dash, s); }; // the stored shape holds only what differs from the default
    const gated = (node) => { // a control that does nothing until a label is drawn is disabled, with its reason on hover
      if (labelCtx.drawn) return node;
      for (const x of node.querySelectorAll("select, input, button")) x.disabled = true;
      node.classList.add("is-disabled"); node.title = "Turn on Show mark labels (or add a Label field) first";
      return node;
    };
    const build = {
      markerSize: () => [flyCtl("markerSize", fmtMeter(sizeMeterLabel(s.chartType), sizeMeterStops(s.chartType), f.markerSize ?? MARKER_SIZE_AUTO, (v) => { // the leftmost stop is Automatic (a heatmap: circles only)
        const px = Number(v);
        s.format = { ...f };
        if (px === MARKER_SIZE_AUTO) s.format.markerSize = null; else s.format.markerSize = px;
        commit(dash, s);
      }))],
      editSizes: () => sizesEditor(f, s, (next) => { // Edit Sizes: the stored shape holds only what differs from the default
        const { value } = cleanSizeScale(next);
        s.format = { ...f };
        if (value) s.format.sizeScale = value; else delete s.format.sizeScale;
        commit(dash, s);
      }).map((n, i) => flyCtl(`editSizes:${i}`, n)),
      markerShape: () => [flyCtl("markerShape", fmtSelect("Marker shape", MARKER_SHAPE_CHOICES, f.markerShape ?? "circle", (v) => set({ markerShape: v })))],
      shapeBins: () => [flyCtl("shapeBins", fmtSelect("Shape bins", Array.from({ length: SHAPE_BINS_MAX - SHAPE_BINS_MIN + 1 }, (_, i) => [SHAPE_BINS_MIN + i, String(SHAPE_BINS_MIN + i)]), shapeBinsOf(f), (v) => { // equal-width bins of the Shape measure
        const { value } = cleanShapeBins(Number(v));
        s.format = { ...f };
        if (value != null) s.format.shapeBins = value; else delete s.format.shapeBins;
        commit(dash, s);
      }))],
      memberShapes: () => [memberShapeEditor(dash, s)],
      dataLabels: () => [flyCtl("dataLabels", fmtCheck("Show mark labels", f.dataLabels, (v) => set({ dataLabels: v })))],
      labelHover: () => [gated(flyCtl("labelHover", fmtCheck("Show label on hover only", labelMarksOf(f) === "highlighted", (v) => { // the same state as Marks to Label → Highlighted: only the hovered mark carries its label
        const { value } = cleanLabelMarks(v ? "highlighted" : "all");
        s.format = { ...f };
        if (value) s.format.labelMarks = value; else delete s.format.labelMarks;
        commit(dash, s);
      })))],
      // The rest of the Label card sits disabled (never hidden) until a label is drawn: Show mark labels on, or a Label field.
      labelText: () => [gated(flyCtl("labelText", labelTextControl(dash, s, f, storeLabel)))],
      labelFont: () => [gated(flyCtl("labelFont", labelFontControl(f, (patch) => { // family, size and bold, each stored only off its default
        const r = cleanLabelFont({ ...labelFontOf(f), ...patch });
        s.format = { ...f };
        if (r.ok && r.value) s.format.labelFont = r.value; else delete s.format.labelFont;
        commit(dash, s);
      })))],
      labelAlign: () => [gated(flyCtl("labelAlign", fmtSelect("Alignment", LABEL_ALIGN_CHOICES, labelAlignOf(f), (v) => storeLabel("labelAlign", cleanLabelAlign(v).value))))],
      labelMarks: () => [gated(flyCtl("labelMarks", fmtTiles("Marks to Label", LABEL_TILE_ORDER.map((m) => LABEL_MARK_CHOICES.find(([v]) => v === m)).filter(([v]) => labelModesFor({ ...labelCtx, drawn: true }).includes(v)), effectiveLabelMode(labelMarksOf(f), { ...labelCtx, drawn: true }), (v) => { // which marks carry their label
        const { value } = cleanLabelMarks(v);
        s.format = { ...f };
        if (value) s.format.labelMarks = value; else delete s.format.labelMarks;
        commit(dash, s);
      })))],
      labelPosition: () => [gated(flyCtl("labelPosition", fmtSelect("Position", LABEL_POSITION_CHOICES, labelPositionOf(f), (v) => { // where a line's or point's label sits
        const { value } = cleanLabelPosition(v);
        s.format = { ...f };
        if (value) s.format.labelPosition = value; else delete s.format.labelPosition;
        commit(dash, s);
      })))],
      labelOverlap: () => [gated(flyCtl("labelOverlap", fmtCheck("Allow labels to overlap other marks", labelOverlapOf(f), (v) => { // off (the default, D178) hides a label that would sit on another
        const { value } = cleanLabelOverlap(v);
        s.format = { ...f };
        if (value === true) s.format.labelOverlap = true; else delete s.format.labelOverlap;
        commit(dash, s);
      })))],
      pageSpeed: () => { // how fast Play steps; Play itself stays on the worksheet's page control
        const pick = fmtSelect("Speed", PAGE_SPEEDS, pageSpeedOf(s.pages), (v) => {
          const { value } = cleanPageSpeed(v);
          if (value) s.pages.speed = value; else delete s.pages.speed; // in place: ensurePagesMembers tells a still-current load by this object's identity
          if (pageTimer) { stopPaging(); } // a running Play restarts at the new pace on the next press
          commit(dash, s);
        });
        if (prefersReducedMotion()) { const i = pick.querySelector("select"); i.disabled = true; pick.title = "Play is off while your system asks for reduced motion, so Speed does nothing."; }
        return [flyCtl("pageSpeed", pick)];
      },
      lineStyle: () => [flyCtl("lineStyle", fmtSelect("Line style", LINE_STYLE_CHOICES, f.lineStyle ?? "straight", (v) => set({ lineStyle: v })))],
      linePattern: () => wired("linePattern", (tmp) => wireLineControls(tmp, s, fmtSelect, replaceFormat, ["linePattern"])), // says why when it does nothing
      period: () => [periodEditor(dash, s)],
      fallGood: () => [flyCtl("fallGood", fmtCheck("A fall is good", f.downIsGood, (v) => set({ downIsGood: v })))],
    };
    return flyEditor(sections.map(({ label, keys, heading }) => flySection(label, keys.flatMap((k) => build[k]()), heading)));
  }
  function colourEditor(dash, s) {
    panelScale = null; // set below when the flyout shows the colour-scale controls
    const f = s.format ?? (s.format = defaultFormat());
    const set = (patch) => { s.format = { ...f, ...patch }; commit(dash, s); };
    const without = (key, value) => { s.format = { ...f }; if (value != null && value !== false) s.format[key] = value; else delete s.format[key]; commit(dash, s); }; // the stored shape holds only what differs from the default
    const mode = colorMode(s);
    const scaleOn = colourScaleShown(s.chartType, mode);
    if (scaleOn) panelScale = f.colorScale === "auto" ? drawnScale.get(s) ?? "sequential" : f.colorScale; // Automatic: whichever the data made it
    const groups = colourFlyoutGroups({
      chartType: s.chartType, isChart: CHART_LIKE.has(s.chartType), mode,
      borderOn: borderWidthOf(f.markBorder) > 0, scale: panelScale, steps: Boolean(f.colorSteps),
    });
    const range = (key, other, label) => flyCtl(key, fmtNumber(label, f[key], "auto", (v) => {
      const err = colourRangeError(...(key === "colorMin" ? [v, f[other]] : [f[other], v]));
      if (err) { if (!isLive()) { toast(err, "danger"); set({ [key]: f[key] }); } return; } // redraw puts the kept value back (mid-typing: nothing applied yet)
      set({ [key]: v });
    }, { live: true }));
    const lineMarkers = () => { const tmp = el("div"); wireLineControls(tmp, s, fmtSelect, (next) => { s.format = next; commit(dash, s); }, ["lineMarkers"]); return tmp.firstElementChild ? flyCtl("lineMarkers", tmp.firstElementChild) : null; };
    const limits = () => { // start / end (or the centre of a diverging scale), closed until asked for
      const box = el("details", "ws-colourfly__limits"); box.open = limitsOpen;
      box.addEventListener("toggle", () => { limitsOpen = box.open; });
      const sum = el("summary"); sum.append(icon("chevron", { size: 14 }), el("span", null, "Limits")); // a chevron, like the field pane's group heads: the text alone would not say it opens
      box.append(sum);
      const body = el("div", "ws-colourfly__limitsbody");
      if (panelScale === "diverging") body.append(flyCtl("colorCentre", fmtNumber("Colour centre", f.colorCentre, "auto", (v) => { // cool above, warm below; no pins (the ends follow the centre)
        const err = colourCentreError(v);
        if (err) { if (!isLive()) { toast(err, "danger"); set({ colorCentre: f.colorCentre }); } return; }
        set({ colorCentre: v });
      }, { live: true })));
      else body.append(range("colorMin", "colorMax", "Colour from"), range("colorMax", "colorMin", "Colour to"));
      box.append(body);
      return box;
    };
    const build = {
      opacity: () => flyCtl("opacity", fmtMeter("Opacity", OPACITY_STOPS, f.markOpacity ?? 100, (v) => without("markOpacity", cleanMarkOpacity(Number(v)).value))), // blank at 100 %
      border: () => flyCtl("border", fmtMeter("Border thickness", MARK_BORDER_STOPS, borderWidthOf(f.markBorder), (px) => set({ markBorder: storedBorder(Number(px)) }))), // "none" at 0, else the px
      borderColour: () => flyCtl("borderColour", fmtSwatches("Border colour", MARK_BORDER_COLOUR_CHOICES, f.markBorderColor ?? "muted", (v) => set({ markBorderColor: v }))),
      lineMarkers,
      scale: () => flyCtl("scale", fmtSelect("Colour scale", SCALE_CHOICES.map(([v, t]) => [v, v === "auto" ? `${t} · ${panelScale === "diverging" ? "Diverging" : "Low → high"}` : t]), f.colorScale ?? "sequential", (v) => set({ colorScale: v }))), // Automatic names what the data made it
      steps: () => flyCtl("steps", fmtSelect("Steps", STEP_CHOICES, f.colorSteps ?? 0, (v) => set({ colorSteps: Number(v) }))),
      ramp: () => flyCtl("ramp", fmtSelect("Colour ramp", RAMP_CHOICES, f.colorRamp ?? "brand", (v) => set({ colorRamp: v }))),
      pair: () => flyCtl("pair", fmtSelect("Diverging colours", DIV_PAIR_CHOICES, f.colorPair ?? "default", (v) => set({ colorPair: v }))),
      fullRange: () => flyCtl("fullRange", fmtCheck("Use full colour range", f.colorFullRange === true, (v) => without("colorFullRange", v || null))), // off = symmetric about the centre; on = each side its own span
      limits,
      members: () => memberColourEditor(dash, s),
    };
    return flyEditor(
      [["Color", groups.colour], ["Opacity", groups.opacity], ["Effects", groups.effects]].map(([label, keys]) => flySection(label, keys.map((k) => build[k]()).filter(Boolean))),
      "ws-colourfly", // a table has nothing here: pills only, no stray divider
    );
  }
  // --- Member shapes ------------------------------------------------
  // The Shape members the last drawn chart gave a symbol ({ field, members: [{ name, raw }] }), kept like the member colours. "Edit shapes…" opens the Edit Shape dialog
  // (shape-dialog.js): a symbol per member from a palette, staged in a draft; OK stores validated shape keys in sheet.memberShapes (Dashboard/shape-model.js) with one commit.
  let shapeState = { sheet: null, field: null, members: [] };
  let shapeRedraw = null;
  const setShapeState = (sheet, field, members) => { shapeState = { sheet, field, members }; shapeRedraw?.(); };
  function memberShapeEditor(dash, s) {
    const box = el("div", "ws-memshape");
    const btn = el("button", "btn btn--ghost ws-memshape__open", "Edit shapes\u2026"); btn.type = "button";
    const draw = () => {
      if (!box.isConnected && btn.dataset.drawn) return;
      btn.dataset.drawn = "1";
      const st = shapeState.sheet === s ? shapeState : { field: null, members: [] };
      btn.disabled = !st.field;
      btn.title = st.field ? "" : "Add a second measure (X and Y) to a point chart to give its Shape members a symbol";
    };
    btn.addEventListener("click", () => {
      const st = shapeState.sheet === s ? shapeState : null;
      if (!st?.field) return;
      openShapeDialog({
        fieldKey: fieldColorKey(st.field), members: st.members.map((m) => ({ name: m.name, raw: m.raw })), current: s.memberShapes ?? {},
        onClose: () => { // the commit rebuilds the flyout (after this returns): find the new button then, not the old node
          const back = () => document.querySelector(".ws-memshape__open")?.focus({ preventScroll: true });
          back(); requestAnimationFrame(back);
        },
        onSave: (map) => {
          if (JSON.stringify(map) === JSON.stringify(s.memberShapes ?? {})) return;
          if (Object.keys(map).length) s.memberShapes = map; else delete s.memberShapes; // the key stays off the sheet when none is set
          commit(dash, s);
        },
      });
    });
    box.append(btn);
    shapeRedraw = draw;
    draw();
    return box;
  }

  // --- Date range & comparison ---------------------------------------
  function setPeriod(dash, f) {
    const refused = refusal(f, "period");
    if (refused) { toast(refused, "info"); return; }
    if (f.category !== "temporal") { toast("Date range needs a date or date-time field.", "info"); return; }
    const period = newPeriod(f);
    dash.sheet.period = period;
    latestChecked.add(dash.id); // the read below is this sheet's re-read
    commit(dash, dash.sheet);
    // Count the relative range from the field's latest day (one bounded read), not from today — so older data isn't emptied.
    readLatest(dash, f);
  }
  // Read the field's latest day and keep it on the period (one bounded read). A failed read leaves the saved day as the fallback.
  function readLatest(dash, f) {
    api.latest(f.db, f.table, f.column).then((r) => {
      const next = refreshedLatest(dash.sheet.period, f, r?.latest); // null: replaced, removed, another field or unchanged
      if (!next) return;
      dash.sheet.period = next;
      commit(dash, dash.sheet);
    }).catch(() => { /* no read: the range counts from the saved day, or today, and the panel says so */ });
  }
  // The Date range editor: preset (or custom days), comparison (or custom days), and the resolved ranges.
  function periodEditor(dash, s) {
    const p = s.period;
    const set = (patch) => { s.period = { ...p, ...patch }; commit(dash, s); };
    const box = el("div", "ws-period");
    const row = el("div", "ws-period__row");
    row.append(fmtSelect("Range", PRESET_CHOICES, p.preset, (v) => set({ preset: v })));
    if (p.preset === "custom") row.append(dayInput("From", p.from, (v) => set({ from: v })), dayInput("To", p.to, (v) => set({ to: v })));
    if (p.preset !== "custom" && p.latest) row.append(fmtSelect("Count from", [["latest", "Latest data"], ["today", "Today"]], p.anchor === "latest" ? "latest" : "today", (v) => set({ anchor: v })));
    row.append(fmtSelect("Compare to", COMPARE_CHOICES, p.compare, (v) => set({ compare: v })));
    if (p.compare === "custom")
      row.append(dayInput("From", p.compareFrom, (v) => set({ compareFrom: v })), dayInput("To", p.compareTo, (v) => set({ compareTo: v })));
    box.append(row);
    const range = resolveRange(p);
    const cmp = compareRange(p, range);
    const summary = !range ? "Pick both days — From on or before To."
      : p.compare === "custom" && !cmp ? `${rangeLabel(range)} · pick both comparison days.`
      : `${rangeLabel(range)}${cmp ? ` vs ${rangeLabel(cmp)}` : ""}`;
    box.append(el("span", `ws-shelf__note${range ? "" : " ws-shelf__note--warn"}`, summary));
    const from = anchorLabel(p);
    if (range && from) box.append(el("span", "ws-shelf__note", from));
    if (cmp && !COMPARE_TYPES.has(s.chartType))
      box.append(el("span", "ws-shelf__note", "The comparison shows on Bar, Line, Area and KPI; this chart uses the range only."));
    return box;
  }
  function dayInput(labelText, value, onChange) {
    const wrap = el("label", "ws-fmt-field");
    wrap.append(el("span", "ws-fmt-label", labelText));
    const inp = el("input", "input ws-fmt-input");
    inp.type = "date";
    inp.value = value ?? "";
    inp.addEventListener("change", () => onChange(inp.value || null));
    wrap.append(inp);
    return wrap;
  }
  // Wire a zone as a field-only drop target (no pill reorder). Shared by the tool panel.
  function wireFieldDrop(zone, onDrop) {
    zone.addEventListener("dragover", (e) => { if (hasField(e)) { e.preventDefault(); zone.classList.add("is-over"); } });
    zone.addEventListener("dragleave", () => zone.classList.remove("is-over"));
    zone.addEventListener("drop", (e) => { zone.classList.remove("is-over"); const f = readField(e); if (f) { e.preventDefault(); onDrop(f); } });
  }
  // A marks-encoding pill: table.column + a remove button, tinted as a marks pill.
  function markPill(f, remove) {
    const p = pill(nameOf(f), remove);
    p.classList.add("ws-pill--mark");
    return markMissing(p, f);
  }
  // Size takes one field: a measure scales the mark by value, a dimension gives each member a step (sheet-plan.js `isSizeDimension`).
  function addSize(dash, f) {
    if (!allowed(dash, "size", f, isCalcPill(f) ? f.role : undefined)) return;
    const m = dash.sheet.marks ?? (dash.sheet.marks = defaultMarks());
    m.size = isCalcPill(f) ? slotEntry(f) : f.category === "numeric" ? { ...slotEntry(f), agg: "sum" } : slotEntry(f);
    commit(dash, dash.sheet);
  }
  // Label holds one field of any kind (numeric → its aggregate; categorical → its grouped value).
  function addMarkSingle(dash, key, f) {
    if (!allowed(dash, key, f)) return;
    const m = dash.sheet.marks ?? (dash.sheet.marks = defaultMarks());
    m[key] = isCalcPill(f) ? slotEntry(f) : { ...slotEntry(f), ...(f.category === "numeric" ? { agg: "sum" } : {}) };
    commit(dash, dash.sheet);
  }
  // Detail / Tooltip hold a list of fields (no duplicates). Detail adds group-by granularity.
  function addMarkList(dash, key, f) {
    const m = dash.sheet.marks ?? (dash.sheet.marks = defaultMarks());
    const list = m[key] ?? (m[key] = []);
    if (list.some((x) => sameField(x, f))) return;
    if (!allowed(dash, key, f)) return;
    list.push(isCalcPill(f) ? slotEntry(f) : { ...slotEntry(f), ...(f.category === "numeric" ? { agg: "sum" } : {}) });
    commit(dash, dash.sheet);
  }
  // Shape takes one field: a categorical one gives each member its own symbol; a measure has its values binned into symbols (Format → Shape bins).
  function addShape(dash, f) {
    const refused = refusal(f, "shape");
    if (refused) { toast(refused, "info"); return; }
    if (!allowed(dash, "shape", f)) return;
    const m = dash.sheet.marks ?? (dash.sheet.marks = defaultMarks());
    m.shape = { db: f.db, table: f.table, column: f.column, category: f.category, ...(f.category === "numeric" ? { agg: "sum" } : {}) };
    commit(dash, dash.sheet);
  }
  // Angle takes one NUMERIC field (a radial magnitude — pie already maps its measure to angle).
  function addAngle(dash, f) {
    const refused = refusal(f, "angle");
    if (refused) { toast(refused, "info"); return; }
    if (f.category !== "numeric") { toast("Angle needs a numeric field (it drives a radial magnitude).", "info"); return; }
    const m = dash.sheet.marks ?? (dash.sheet.marks = defaultMarks());
    m.angle = { db: f.db, table: f.table, column: f.column, category: f.category, agg: "sum" };
    commit(dash, dash.sheet);
  }

  // --- Pages shelf ---------------------------------------------------
  // One dimension whose members the view steps/animates through, one at a time. Each page is a
  // bound-parameter `=` filter on the current member (the path); members come from the bounded
  // distinct-values query (shared with the `in` filter). Autoplay is suppressed under reduced-motion.
  function addPages(dash, f) {
    const refused = refusal(f, "pages");
    if (refused) { toast(refused, "info"); return; }
    stopPaging();
    dash.sheet.pages = { db: f.db, table: f.table, column: f.column, category: f.category, index: 0 };
    commit(dash, dash.sheet);
  }
  function pagesPill(dash, s) {
    const remove = () => { stopPaging(); s.pages = null; commit(dash, s); };
    const p = pill(`${s.pages.table}.${s.pages.column}`, remove);
    p.classList.add("ws-pill--mark");
    return p;
  }
  // Load the member list once (bounded, cached), store it on the pages state, then re-render/re-run so
  // the page filter applies. Failures leave members = [] (the control shows a note; view stays unfiltered).
  async function ensurePagesMembers(dash, s) {
    const p = s.pages;
    if (!p || Array.isArray(p.members)) return;
    p.members = []; // in-flight guard against re-entry
    try {
      const vals = await distinctFor(p.db, p.table, p.column);
      if (dash.sheet.pages === p) {
        p.more = vals.length > DISTINCT_SHOWN;
        p.members = vals.slice(0, DISTINCT_SHOWN); p.index = Math.min(p.index ?? 0, Math.max(0, p.members.length - 1)); commit(dash, s);
      }
    } catch (err) { p.loadError = `Couldn't load members: ${err.message}`; if (dash.sheet.pages === p) commit(dash, s); }
  }
  // The page control: current member + count, ◀ ▶ step (wrapping), and Play/Pause. Play is omitted
  // under prefers-reduced-motion (done-when: no autoplay when reduced motion is set).
  const prefersReducedMotion = () => Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  function pagesControl(dash, s) {
    const p = s.pages;
    const wrap = el("div", "ws-pages");
    wrap.append(el("span", "ws-pages__icon", "▤"), el("span", "ws-select__label", `Page: ${p.column}`));
    if (!Array.isArray(p.members)) { wrap.append(el("span", "ws-shelf__hint", "loading members…")); ensurePagesMembers(dash, s); return wrap; }
    if (!p.members.length) { wrap.append(el("span", "ws-shelf__hint", p.loadError ?? "couldn't load members")); return wrap; }

    const n = p.members.length;
    const idx = Math.max(0, Math.min(p.index ?? 0, n - 1));
    const cur = p.members[idx];
    const step = (d) => { stopPaging(); p.index = (idx + d + n) % n; commit(dash, s); };
    const prev = makeButton("◀", "ws-pages__btn"); prev.setAttribute("aria-label", "Previous page"); prev.addEventListener("click", () => step(-1));
    const next = makeButton("▶", "ws-pages__btn"); next.setAttribute("aria-label", "Next page"); next.addEventListener("click", () => step(1));
    wrap.append(prev, el("span", "ws-pages__member", `${cur == null ? "—" : cur}  ·  ${idx + 1}/${n}`), next);
    if (p.more) wrap.append(el("p", "ws-note", "Showing the first 200 values — more exist."));

    if (!prefersReducedMotion()) {
      const playing = Boolean(pageTimer);
      const play = makeButton(playing ? "❚❚ Pause" : "▶ Play", `ws-pages__btn${playing ? " is-active" : ""}`);
      play.setAttribute("aria-pressed", String(playing));
      play.addEventListener("click", () => {
        if (pageTimer) { stopPaging(); commit(dash, s); return; }
        pageTimer = setInterval(() => {
          const pg = dash.sheet.pages;
          if (!pg || !Array.isArray(pg.members) || !pg.members.length) { stopPaging(); return; }
          pg.index = ((pg.index ?? 0) + 1) % pg.members.length;
          commit(dash, s);
        }, pageIntervalMs(p));
        commit(dash, s);
      });
      wrap.append(play);
    }
    return wrap;
  }
  // Every edit goes through commit() → worksheet:changed → renderShelves + runChart (a live tick of a Marks control, isLive(): runChart only, so the flyout stays put — D174).
  const commit = (dash, sheet) => updateSheet(dash.id, sheet, { live: isLive() });
  // The Y axis's width, dragged on the chart (D193): a whole px saved in the sheet's format, or null for automatic (the key is dropped).
  // The active worksheet's own sheet (the view draws from a pruned copy) and a full redraw, not a live tick: the Format panel is rebuilt, so its next change starts from the new format.
  const setAxisWidth = (_drawn, px) => {
    const dash = activeWorksheet();
    if (!dash || !isWorksheetActive() || (px !== null && axisWidthOf({ yAxisWidth: px }) === null)) return;
    const f = { ...dash.sheet.format };
    if (px === null) delete f.yAxisWidth; else f.yAxisWidth = px;
    dash.sheet.format = f;
    updateSheet(dash.id, dash.sheet);
  };

  // A legend click highlights that item (a second click clears it); on a legend that lists a dimension's members
  // (`field` + `raw`) it also selects the member, so the selection bar offers Keep only / Exclude (the click-to-filter path).
  function legendClick({ sheet, field, name, raw, bucketed }) {
    const dash = activeWorksheet();
    const again = legendFocus === name;
    legendFocus = again ? null : name;
    if (field && !isCalcPill(field) && dash && raw !== undefined && raw !== null && bucketed === null) { // a calculated field can't be click-filtered; the legend still highlights
      if (again) sheet.selection = null;
      else {
        const fmtCat = makeCategoryFormatter(sheet.format ?? defaultFormat());
        sheet.selection = { db: field.db, table: field.table, column: field.column, value: raw,
          label: `${nameOf(field)} = ${labelOf(metaOf(field), raw, fmtCat)}`, kind: compareKind(field, raw) }; // the kind makes a text / whole-number legend member a list filter like a mark's (D188)
      }
      commit(dash, sheet);
    } else {
      focusSeries(chartEl, legendFocus, sheet.chartType);
    }
  }

  // The click selection (D192). A plain click selects that mark (a highlight with its bar) or, on the one mark already selected, clears it; clicking another mark of a several-mark selection
  // makes it the only one. Ctrl / Cmd / Shift adds the mark, or takes it out when it is already in (marks of other key columns replace the selection). Keep only / Exclude are chosen from
  // the selection bar and become saved filters (D188). A plain click also pins the tooltip in Responsive mode; adding a mark does not.
  function toggleSelection(dimField, rawValue, info = null) {
    const dash = activeWorksheet();
    if (!dash) return;
    const refused = refusal(dimField, "selection");
    if (refused) { toast(refused, "info"); return; }
    const s = dash.sheet;
    const cur = s.selection;
    const next = markSelection(dimField, rawValue, s, info);
    if (info?.add && cur) {
      const r = toggleMark(cur, next);
      if (r.full) { toast(`A selection holds at most ${SELECTION_MARKS_MAX} marks.`, "info"); return; }
      s.selection = r.selection;
    } else if (cur && isOnlyMark(cur, next)) { // the same mark again clears it (the same value on another row of a two-key mark is another mark)
      s.selection = null;
    } else {
      s.selection = next;
      tooltipPin = { db: dimField.db, table: dimField.table, column: dimField.column, value: rawValue, at: Date.now() }; // Responsive tooltips: the redraw this commit causes pins this mark's tooltip
    }
    commit(dash, s);
  }

  // The selection a click (or a tooltip command) makes on one mark: the same shape the selection chip reads.
  function markSelection(dimField, rawValue, s, info = null) {
    const fmtCat = makeCategoryFormatter(s.format ?? defaultFormat());
    const textOf = (f, raw) => labelOf(metaOf(f), raw, fmtCat);
    const others = (info?.marks ?? []).map((m) => ({ db: m.field.db, table: m.field.table, column: m.field.column, name: nameOf(m.field), value: m.raw, text: textOf(m.field, m.raw), kind: compareKind(m.field, m.raw) }));
    return makeSelection({ db: dimField.db, table: dimField.table, column: dimField.column, value: rawValue, kind: compareKind(dimField, rawValue) }, nameOf(dimField), textOf(dimField, rawValue), others); // the bar names every key of the mark, at the click (D180)
  }
  // How a calculation can compare a mark key's value (a text or whole-number key becomes a member list, anything else a plain `=` / `!=`, D188): text, a whole number, true / false — else null.
  function compareKind(f, raw) {
    const kind = groupKind(categoryOf(f.db, f.table, f.column), columnType(f.db, f.table, f.column)), v = String(raw);
    return (kind === "number" && !/^(0|-?[1-9]\d*)$/.test(v)) || (kind === "boolean" && !/^(true|false|0|1)$/i.test(v)) ? null : kind;
  }

  // The tooltip's command buttons (Format → Command buttons) run the selection card's own actions on the hovered mark: Keep only / Exclude save it as filters and clear any
  // selection, like the card's own (D188); View data reads its rows without changing the selection.
  function tooltipCommand(cmd, dimField, rawValue) {
    const dash = activeWorksheet();
    if (!dash) return;
    const refused = refusal(dimField, "selection");
    if (refused) { toast(refused, "info"); return; }
    const s = dash.sheet;
    if (cmd === "data") { viewData(dash, { ...s, selection: markSelection(dimField, rawValue, s) }, true); return; }
    if (cmd !== "keep" && cmd !== "exclude") return;
    applySelection(dash, s, cmd, markSelection(dimField, rawValue, s));
  }

  // One-shot: the mark a click just selected, handed to the next drawing (it pins that mark's tooltip in Responsive mode) and then forgotten, so a later redraw
  // (a Format edit, returning to the tab) never re-opens a tooltip. A pin nobody drew within a few seconds is stale.
  function takeTooltipPin() {
    const p = tooltipPin;
    tooltipPin = null;
    return p && Date.now() - p.at < 3000 ? p : null;
  }

  // The Format card's editor: pick a measure, then its scale / bars and rules.
  // Format → Columns: one column's own alignment and width (a header's resize handle sets the same width).
  function columnEditor(s) {
    const list = tableColumnList(s);
    const box = el("div", "ws-cf");
    box.append(el("span", "ws-fmt-label ws-cf__title", "Columns"));
    if (!list.length) { box.append(el("span", "ws-shelf__note", "Add a field to format its column.")); return box; }
    if (!list.some((c) => c.key === colFormat)) colFormat = list[0].key;
    const key = colFormat, look = columnLook(s.format?.tableCols, key);
    const row = el("div", "ws-cf__row");
    row.append(fmtSelect("Column", list.map((c) => [c.key, c.label]), key, (v) => { colFormat = v; renderShelves(); }),
      fmtSelect("Align", COL_ALIGN_CHOICES, look.align ?? "auto", (v) => setColumn(key, { align: v === "auto" ? null : v })),
      fmtNumber("Width (px)", look.width, "auto", (v) => {
        const err = v == null ? null : columnWidthError(v);
        if (err) { toast(err, "danger"); return false; }
        setColumn(key, { width: v });
      }));
    if (look.align || look.width) {
      const reset = makeButton("Reset column", "btn");
      reset.addEventListener("click", () => setColumn(key, { align: null, width: null }));
      row.append(reset);
    }
    box.append(row);
    return box;
  }

  // Format → Edit Sizes: the smallest and largest mark as a percent of the chart's size range, Sizes vary (Automatic / By range / From zero), a typed
  // Start / End value, Reversed (size-scale-model.js). Each control says why when it does nothing: a dimension's members are steps (no Sizes vary, no
  // typed ends); From zero starts at zero (no Start; Reversed is not offered, as in Tableau).
  function sizesEditor(f, s, save) {
    const cur = sizeScaleOf(f), stored = f.sizeScale ?? {};
    const pctField = (label, key, value) => fmtNumber(label, value, key === "smallest" ? "0" : "100", (v) => {
      const next = { smallest: cur.smallest, largest: cur.largest, [key]: v == null ? (key === "smallest" ? 0 : 100) : v };
      const bad = sizeRangeError(next.smallest, next.largest);
      if (bad) { liveRefuse(bad); return false; }
      save({ ...stored, ...next });
    }, { live: true });
    const isDim = isSizeDimension(s.marks.size);
    const vary = sizeVary(cur), zeroDefault = ZERO_BASED_TYPES.has(s.chartType), inZero = (cur.fromZero ?? zeroDefault) === true;
    const mode = fmtSelect("Sizes vary", VARY_CHOICES, vary, (v) => {
      const bad = sizeVaryError(v);
      if (bad) { toast(bad, "danger"); return; }
      save(setSizeVary(stored, v, zeroDefault));
    });
    const endField = (label, key, value) => fmtNumber(label, value, "auto", (v) => {
      const r = sizeEndsEdit(stored, zeroDefault, key, v);
      if (r.error) { liveRefuse(r.error); return false; }
      save(r.value);
    }, { live: true });
    const start = endField("Start value", "start", stored.start), end = endField("End value", "end", stored.end);
    const reversed = fmtCheck("Reversed", cur.reversed, (v) => save({ ...stored, reversed: v }));
    const off = (field, why) => { const i = field.querySelector("input,select"); i.disabled = true; field.title = why; };
    if (isDim) {
      off(mode, "Sizes vary applies to a measure; a dimension's members are steps.");
      off(start, "Start and End values apply to a measure; a dimension's members are steps."); off(end, "Start and End values apply to a measure; a dimension's members are steps.");
    } else if (inZero) {
      off(start, cur.fromZero === true ? "From zero starts at zero, so there is no start value. Pick By range to set one." : "Automatic starts these marks at zero. Pick By range to set a start value.");
      if (cur.fromZero === true) off(reversed, cur.reversed ? "Reversed is not available under From zero, but this sheet was saved with it and still draws reversed. Pick By range or Automatic to turn it off."
        : "Reversed is not available under From zero. Pick By range or Automatic to reverse the sizes.");
    }
    return [pctField("Smallest size (%)", "smallest", f.sizeScale?.smallest), pctField("Largest size (%)", "largest", f.sizeScale?.largest), mode, start, end, reversed];
  }

  function conditionalEditor(dash, s) {
    const f = s.format;
    const mplan = tableMeasures(s); // a Size measure is not a cell value
    const box = el("div", "ws-cf");
    box.append(el("span", "ws-fmt-label ws-cf__title", "Conditional formatting"));
    if (!mplan.length) { box.append(el("span", "ws-shelf__note", "Add a measure to format its cells.")); return box; }
    const opts = mplan.map((e) => [measureKey(e), `${aggWord(e.agg, e.field.p)} ${e.field.column}`]);
    if (!opts.some(([k]) => k === cfMeasure)) cfMeasure = opts[0][0];
    const all = f.conditional ?? {};
    const cfg = { ...emptyRule(), ...(all[cfMeasure] ?? {}) };
    const save = (patch) => {
      s.format = { ...f, conditional: nextConditional(all, cfMeasure, cfg, patch) };
      commit(dash, s);
    };
    const row = el("div", "ws-cf__row");
    row.append(fmtSelect("Measure", opts, cfMeasure, (v) => { cfMeasure = v; renderShelves(); }));
    row.append(fmtSelect("Cells", CF_MODE_CHOICES, cfg.mode, (v) => save({ mode: v })));
    if (cfg.mode === "scale") {
      row.append(fmtSelect("Scale", CF_SCALE_CHOICES, cfg.scale, (v) => save({ scale: v })));
      if (cfg.scale === "diverging")
        row.append(fmtNumber("Midpoint", cfg.mid, "auto", (v) => save({ mid: v })));
    }
    box.append(row);
    // Include totals: the grand-total column, subtotal rows and grand-total row wear this measure's colours too (and count toward the scale's range).
    const pd = planDims(s), onLeft = s.rows.some((f) => roleOf(f) === "measure") && !s.columns.some((f) => roleOf(f) === "measure");
    const gate = totalsGate(cfg, s.analytics?.totals, { combinable: totalCombinable(mplan.find((e) => measureKey(e) === cfMeasure)),
      drawn: totalsDrawn(s.analytics?.totals, { rd: pd.rowDims.length, cd: pd.colDims.length, measureOnLeft: onLeft }) });
    const incl = fmtCheck("Include totals", cfg.totals === true, (v) => save({ totals: v }));
    incl.classList.add("ws-cf__totals");
    if (!gate.enabled) { const cb = incl.querySelector("input"); cb.disabled = true; cb.setAttribute("aria-description", gate.reason); incl.title = gate.reason; } // the reason is the tooltip and the description, like the tooltip controls (D121)
    box.append(incl);
    const msg = gate.enabled ? (gate.note ?? (cfg.totals === true && (cfg.mode === "scale" || cfg.mode === "bars") ? TOTALS_NOTE : null)) : null; // visible text only for a hint that helps while it is on
    if (msg) { const n = el("span", "ws-shelf__note ws-cf__totals-note", msg); n.setAttribute("role", "note"); box.append(n); }
    cfg.rules.forEach((r, i) => {
      const rr = el("div", "ws-cf__row ws-cf__rule");
      const setRule = (patch) => save({ rules: cfg.rules.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
      rr.append(fmtSelect(`Rule ${i + 1}: value`, CF_OP_CHOICES, r.op, (v) => setRule({ op: v })),
        fmtNumber("", r.value, "type a value", (v) => { if (v != null) setRule({ value: v }); }),
        fmtSelect("show as", CF_TONE_CHOICES, r.tone, (v) => setRule({ tone: v })));
      const del = iconButton("close", `Remove rule ${i + 1}`);
      del.addEventListener("click", () => save({ rules: cfg.rules.filter((_, j) => j !== i) }));
      rr.append(del);
      box.append(rr);
    });
    if (cfg.rules.length < CF_MAX_RULES) {
      const add = makeButton("+ Add rule", "btn ws-cf__add");
      add.addEventListener("click", () => save({ rules: [...cfg.rules, newRule()] }));
      box.append(add);
    }
    return box;
  }
  // The sheet's link action — a label and an https:// template with {value}. Blank template = none.
  function linkActionEditor(dash, s) {
    const a = s.urlAction ?? { label: "", template: "" };
    const box = el("div", "ws-cf ws-link");
    box.append(el("span", "ws-fmt-label ws-cf__title", "Link action"));
    const row = el("div", "ws-cf__row");
    const labelF = fmtText("Label", a.label || null, (v) => {
      if (!s.urlAction) return; // a label alone does nothing until there is a link
      s.urlAction = { ...s.urlAction, label: (v ?? "").slice(0, MAX_LABEL) || "Open link" }; commit(dash, s);
    });
    labelF.querySelector("input").maxLength = MAX_LABEL;
    labelF.querySelector("input").placeholder = "Open link";
    const tplF = fmtText("Link", a.template || null, (v) => {
      if (v == null) { s.urlAction = null; commit(dash, s); return; }
      const err = templateError(v);
      if (err) { fieldError(tplF.querySelector("input"), err); return; }
      s.urlAction = { label: s.urlAction?.label || labelF.querySelector("input").value.trim() || "Open link", template: v };
      commit(dash, s);
    });
    const tplIn = tplF.querySelector("input");
    tplIn.maxLength = MAX_TEMPLATE; tplIn.placeholder = "URL, e.g. https://example.com/item/{value}"; tplIn.classList.add("ws-link__tpl");
    tplIn.inputMode = "url"; tplIn.spellcheck = false;
    row.append(labelF, tplF);
    box.append(row, el("span", "ws-shelf__note", "Click a mark, then use the link on the selection bar. {value} becomes the clicked value; only https:// links open, in a new tab."));
    return box;
  }

  // The sheet's parameter action — which parameter a click on a mark can set. "None" removes it.
  function paramActionEditor(dash, s) {
    const box = el("div", "ws-cf ws-link");
    box.append(el("span", "ws-fmt-label ws-cf__title", "Parameter action"));
    const row = el("div", "ws-cf__row");
    const choice = s.paramAction && parameters.some((p) => p.id === s.paramAction.param) ? s.paramAction.param : "";
    row.append(fmtSelect("Set", [["", "None"], ...parameters.map((p) => [p.id, p.name])], choice, (v) => {
      s.paramAction = v ? { param: v } : null; commit(dash, s);
    }));
    box.append(row);
    if (!parameters.length) box.append(el("span", "ws-shelf__note", "Add a parameter from Workbook → Parameters… first."));
    return box;
  }

  // A number field for the Format card: blank → null; a non-number toasts and keeps the old value.
  // `live` (Marks controls only, whose settings redraw from the cache): a value that parses is applied as it is typed, quietly — a half-typed one waits for the release (`change`), which refuses it as before.
  function fmtNumber(labelText, value, placeholder, onChange, { live = false } = {}) {
    const wrap = el("label", "ws-fmt-field");
    if (labelText) wrap.append(el("span", "ws-fmt-label", labelText));
    const inp = el("input", "input ws-fmt-input ws-cf__num");
    inp.type = "text"; inp.inputMode = "decimal";
    inp.value = value == null ? "" : String(value);
    inp.placeholder = placeholder.charAt(0).toUpperCase() + placeholder.slice(1);
    if (!labelText) inp.setAttribute("aria-label", "Threshold");
    let ticked = false; // a live tick applied something since this field was built: a refused release must put that back too, not only the text
    const frames = live ? liveFrames((raw) => { const r = raw ? number(raw) : { ok: true, value: null }; if (r.ok) { onChange(r.value); ticked = true; } }) : null; // the input keeps its text whatever the tick does
    if (live) inp.addEventListener("input", () => frames.push(inp.value.trim()));
    const revert = () => { inp.value = value == null ? "" : String(value); if (ticked) { ticked = false; onChange(value ?? null); } }; // the stored value back in the field and, once a tick changed it, on the chart
    inp.addEventListener("change", () => {
      frames?.cancel();
      const raw = inp.value.trim();
      if (!raw) { if (onChange(null) === false) revert(); return; }
      const r = number(raw);
      if (!r.ok) { toast(r.error, "danger"); revert(); return; }
      if (onChange(r.value) === false) revert(); // a refused value goes back to the stored one
    });
    wrap.append(inp);
    return wrap;
  }

  function uniqueTables() {
    const seen = new Set(), out = [];
    const held = new Set(heldOutCards(entities, relationships).map((c) => c.id)); // a table with no relationship can't feed a worksheet
    for (const e of entities.values()) {
      if (held.has(e.id)) continue;
      const k = keyOf(e.db, e.table);
      if (!seen.has(k)) { seen.add(k); out.push({ db: e.db, table: e.table }); }
    }
    return out;
  }
  async function columnsFor(db, table) {
    const k = keyOf(db, table);
    if (!columnsCache.has(k)) {
      try {
        const source = sourceOfTable(entities, db, table); // a union / unpivot: its columns come from the source, not the catalog
        const sql = customSqlOf(entities, db, table); // custom SQL: the columns the query returns
        columnsCache.set(k, source ? (await api.sourceColumns(wireSource(source))).columns
          : sql ? (await api.sourceColumns(sqlWire(db, table, sql))).columns : await api.columns(db, table));
      }
      catch { columnsCache.set(k, []); }
    }
    return columnsCache.get(k);
  }
  function iconButton(glyph, label) {
    const b = el("button", "iconbtn"); b.append(PATHS[glyph] ? icon(glyph) : glyph); b.type = "button"; b.setAttribute("aria-label", label);
    return b;
  }
}

// --- DnD + DOM helpers ------------------------------------------------------
function hasField(e) { return e.dataTransfer && Array.from(e.dataTransfer.types).includes(FIELD_MIME); }
function readField(e) {
  const raw = e.dataTransfer?.getData(FIELD_MIME);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}
// A pill-reorder drag carries { shelf, index } under its own MIME, distinct from a new field dragged
// from the field pane (FIELD_MIME), so a shelf can tell "reorder an existing pill" from "add a field".
const PILL_MIME = "application/x-ch-pill";
function hasPill(e) { return e.dataTransfer && Array.from(e.dataTransfer.types).includes(PILL_MIME); }
function readPill(e) {
  const raw = e.dataTransfer?.getData(PILL_MIME);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}


// --- export helpers ---------------------------------------------------
// Trigger a browser download of a Blob, cleaning up the object URL afterwards.
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
// A safe file base name from the dashboard name (fallback "worksheet").
function exportBaseName(dash) {
  const raw = (dash?.name || "worksheet").trim().toLowerCase();
  return raw.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "worksheet";
}

function localStorageOrNull() { try { return localStorage; } catch { return null; } }
function select(options, selected, className, label) {
  const sel = el("select", `select select--light ${className ?? ""}`.trim());
  if (label) sel.setAttribute("aria-label", label); // accessible name (a11y — no visible <label>)
  for (const o of options) { const opt = new Option(o, o); if (o === selected) opt.selected = true; sel.add(opt); }
  return sel;
}

// --- format-panel controls. Each wraps its control in a <label> so the visible text is the
// control's accessible name. `options` is [value, text] pairs; `current` matches by string value. ---
// The Currency format's symbol: a short list, or "Custom…" with a 1-3 character box. a stored symbol (up to 8 characters, as before) is kept and shown as custom.
function currencyPicker(f, set) {
  const wrap = el("span", "ws-currency");
  const sym = f.currencySymbol ?? DEFAULT_CURRENCY;
  const choice = currencyChoice(sym);
  wrap.append(fmtSelect("Symbol", CURRENCY_CHOICES, choice, (v) => { if (v === "custom") set({ currencySymbol: customSeed(sym) }); else set({ currencySymbol: v }); }));
  if (choice === "custom") {
    const box = fmtText("Custom", sym, (v) => {
      const err = v === sym ? null : currencyError(v ?? ""); // an existing longer symbol stays until edited
      if (err) { toast(err, "danger"); set({ currencySymbol: sym }); return; } // redraw puts the kept symbol back
      set({ currencySymbol: v });
    });
    const inp = box.querySelector("input"); inp.maxLength = Math.max(8, sym.length); // never cuts an existing symbol; a new one over 3 is refused with a message
    inp.classList.add("ws-currency__input"); inp.setAttribute("aria-label", "Custom currency symbol, up to 3 characters");
    wrap.append(box);
  }
  return wrap;
}
const customSeed = (sym) => (currencyChoice(sym) === "custom" ? sym : "¤"); // picking Custom… starts from a neutral sign the user then types over
function fmtSelect(labelText, options, current, onPick) {
  const wrap = el("label", "ws-fmt-field");
  wrap.append(el("span", "ws-fmt-label", labelText));
  const sel = el("select", "select select--light ws-fmt-select");
  for (const [val, text] of options) {
    const opt = new Option(text, String(val));
    if (String(val) === String(current)) opt.selected = true;
    sel.add(opt);
  }
  sel.title = sel.selectedOptions[0]?.text ?? ""; // the full choice on hover when the closed select clips it
  sel.addEventListener("change", () => onPick(sel.value));
  wrap.append(sel);
  return wrap;
}
// A colour picker: one swatch per choice, [value, name] each, filled from the theme's own colour variable (never a hex), so it follows the theme as the drawn
// colour does. A div, not a label: a label would forward a click on its text to the first swatch. A button group, the chosen swatch is aria-pressed and carries a tick.
function fmtSwatches(labelText, options, current, onPick) {
  const wrap = el("div", "ws-fmt-field ws-fmt-swatches"); wrap.setAttribute("role", "group");
  const lab = el("span", "ws-fmt-label", labelText); lab.id = `ws-swg-${++swatchGroupSeq}`; wrap.setAttribute("aria-labelledby", lab.id);
  const row = el("span", "ws-swatches");
  for (const [val, text] of options) {
    const on = String(val) === String(current);
    const b = el("button", `ws-swatch ws-swatch--${val}`, on ? "\u2713" : ""); b.type = "button"; b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", text); b.title = text;
    if (!on) b.addEventListener("click", () => onPick(String(val)));
    row.append(b);
  }
  wrap.append(lab, row);
  return wrap;
}
let swatchGroupSeq = 0;
// Live apply (D174, Core/live.js): a Marks control being dragged or typed in repaints the chart on every tick, through the control's own onPick with isLive() true, so
// commit() marks the change live and the worksheet view redraws the chart without rebuilding the flyout (a rebuild would drop the drag, the caret and the focus). The
// release (`change`) commits for real, as before. A tick that is not valid yet (half-typed) is dropped without a word.
const liveRefuse = (message) => { if (!isLive()) toast(message, "danger"); }; // a refusal says so on a real commit; mid-typing it is silent (the value is simply not applied yet)
// A slider drawn as a progress bar with its value read out, for a setting with even steps. `stops` is [[value, readout]] ascending with one
// step between them; the readout follows the thumb and the chart follows it live (`input`), the release commits (`change`; a commit rebuilds the flyout).
function fmtMeter(labelText, stops, current, onPick) {
  const wrap = el("label", "ws-fmt-field ws-meter");
  const head = el("span", "ws-meter__head");
  const out = el("output", "ws-meter__value");
  head.append(el("span", "ws-fmt-label", labelText), out);
  const bar = el("input", "ws-meter__input"); bar.type = "range";
  const first = stops[0][0], last = stops[stops.length - 1][0];
  bar.min = first; bar.max = last; bar.step = stops[1][0] - first; bar.value = current;
  bar.setAttribute("aria-label", labelText);
  const paint = () => {
    const text = stops.find(([v]) => String(v) === bar.value)?.[1] ?? bar.value;
    out.textContent = text;
    bar.setAttribute("aria-valuetext", text);
    bar.style.setProperty("--fill", `${((bar.value - first) / (last - first)) * 100}%`);
  };
  const frames = liveFrames(onPick);
  bar.addEventListener("input", () => { paint(); frames.push(bar.value); });
  bar.addEventListener("change", () => { frames.cancel(); onPick(bar.value); });
  paint();
  wrap.append(head, bar);
  return wrap;
}
// A group of toggle tiles, [value, label] each, the chosen one aria-pressed and carrying a tick (never colour alone): Marks to Label.
function fmtTiles(labelText, options, current, onPick) {
  const wrap = el("div", "ws-fmt-field ws-fmt-tiles"); wrap.setAttribute("role", "group"); wrap.setAttribute("aria-label", labelText);
  for (const [val, text] of options) {
    const on = String(val) === String(current);
    const b = el("button", "btn ws-fmt-tile"); b.type = "button"; b.setAttribute("aria-pressed", String(on)); // a filled button like every other (buttons.css: no borders)
    if (on) b.append(icon("check", { size: 14 }));
    b.append(el("span", null, text));
    b.addEventListener("click", () => { if (!on) onPick(val); });
    wrap.append(b);
  }
  return wrap;
}
// Label flyout → Font: family, size (any whole px, typed or stepped with the arrows; empty = Automatic) and bold in one row. `onPatch({ family?, size?, bold? })` commits the change.
function labelFontControl(f, onPatch) {
  const cur = labelFontOf(f);
  const wrap = el("div", "ws-fmt-field ws-fmt-font"); wrap.setAttribute("role", "group"); wrap.setAttribute("aria-label", "Font");
  wrap.append(el("span", "ws-fmt-label", "Font"));
  const row = el("div", "ws-fmt-font__row");
  const pick = (label, groups, value, pickIt, cls = "") => { // `groups`: [{ label, choices: [[value, text] …] }]; a group with a label is an optgroup
    const sel = el("select", `select select--light ws-fmt-select${cls ? ` ${cls}` : ""}`); sel.setAttribute("aria-label", label);
    for (const g of groups) {
      const into = g.label ? sel.appendChild(Object.assign(document.createElement("optgroup"), { label: g.label })) : sel;
      for (const [v, t] of g.choices) { const o = new Option(t, String(v)); if (String(v) === String(value)) o.selected = true; into.append(o); }
    }
    sel.title = sel.selectedOptions[0]?.text ?? ""; // the full name on hover when the closed select clips it
    sel.addEventListener("change", () => pickIt(sel.value));
    return sel;
  };
  // Size: a number field (empty = Automatic) with an up and a down arrow; the arrows start from the size a label draws at when it is Automatic.
  const size = el("div", "ws-fmt-size");
  const sizeIn = el("input", "input ws-fmt-input ws-fmt-size__input"); sizeIn.type = "number"; sizeIn.inputMode = "numeric";
  sizeIn.min = String(LIMITS.labelFontMin); sizeIn.max = String(LIMITS.labelFontMax); sizeIn.step = "1";
  sizeIn.placeholder = "Auto"; sizeIn.title = "Font size (px); empty keeps the automatic size"; sizeIn.setAttribute("aria-label", "Font size");
  sizeIn.value = cur.size == null ? "" : String(cur.size);
  let sizeTicked = false; // a live tick applied a size: a refused release puts the kept size back on the chart too
  const sizeFrames = liveFrames((raw) => { // the size follows the typing (and the spinner); one out of range waits for the release, which refuses it
    if (cleanLabelFont({ ...cur, size: raw === "" ? null : Number(raw) }).ok) { onPatch({ size: raw === "" ? null : Number(raw) }); sizeTicked = true; }
  });
  sizeIn.addEventListener("input", () => sizeFrames.push(sizeIn.value.trim()));
  sizeIn.addEventListener("change", () => {
    sizeFrames.cancel();
    const raw = sizeIn.value.trim();
    const r = cleanLabelFont({ ...cur, size: raw === "" ? null : Number(raw) });
    if (!r.ok) { toast(r.error, "danger"); sizeIn.value = cur.size == null ? "" : String(cur.size); if (sizeTicked) { sizeTicked = false; onPatch({ size: cur.size }); } return; } // out of range is refused, never clamped
    onPatch({ size: raw === "" ? null : Number(raw) });
  });
  const stepBtn = (name, glyph, delta, disabled) => {
    const b = el("button", "btn ws-fmt-step"); b.type = "button"; b.append(icon(glyph, { size: 20 }));
    b.setAttribute("aria-label", name); b.title = name; b.disabled = disabled;
    b.addEventListener("click", () => onPatch({ size: (cur.size ?? LABEL_FONT_AUTO_SIZE) + delta }));
    return b;
  };
  const atMax = cur.size != null && cur.size >= LIMITS.labelFontMax, atMin = cur.size != null && cur.size <= LIMITS.labelFontMin;
  size.append(sizeIn, stepBtn("Increase font size", "chevron-up", 1, atMax), stepBtn("Decrease font size", "chevron", -1, atMin));
  const bold = el("button", "btn btn--ghost ws-fmt-bold", "B"); bold.type = "button";
  bold.setAttribute("aria-label", "Bold"); bold.title = "Bold"; bold.setAttribute("aria-pressed", String(cur.bold));
  bold.addEventListener("click", () => onPatch({ bold: !cur.bold }));
  row.append(
    pick("Font family", LABEL_FONT_GROUPS, cur.family, (v) => onPatch({ family: v }), "ws-fmt-font__family"),
    size,
    bold,
  );
  wrap.append(row);
  return wrap;
}
function fmtCheck(labelText, checked, onToggle) {
  const wrap = el("label", "ws-fmt-field ws-fmt-check");
  const cb = el("input"); cb.type = "checkbox"; cb.checked = !!checked;
  cb.addEventListener("change", () => onToggle(cb.checked));
  wrap.append(cb, el("span", "ws-fmt-label", labelText));
  return wrap;
}
function fmtText(labelText, value, onChange) {
  const wrap = el("label", "ws-fmt-field");
  wrap.append(el("span", "ws-fmt-label", labelText));
  const inp = el("input", "input ws-fmt-input");
  inp.type = "text";
  inp.value = value ?? "";
  inp.placeholder = "Auto"; inp.maxLength = LIMITS.axisTitle;
  inp.addEventListener("change", () => onChange(inp.value.trim() || null));
  wrap.append(inp);
  return wrap;
}
