---
components: [src/DashboardBuilder/Features/Core/validate.js]
---
# Worksheet filters

Filter cards: column + operator + bound typed value, calculated fields as filters, parameters and shared filters. Part of the worksheet encodings ([worksheet-encodings.md](worksheet-encodings.md)); base worksheet: [worksheet.md](worksheet.md).

## Filters

Each Filters pill is a column + operator + value. A new filter on a **text** field starts as an `in` value list; any other field starts as `=` (`filter-hints.js`). A filter left empty (`=` with no value, `in` with none picked) filters nothing and is **kept** on reload, whichever operator it has.

- **Case miss:** a text `=` whose value matches a loaded member only by case says "No member 'shipped' — did you mean 'Shipped'?" in its editor (members already loaded; the SQL stays case-sensitive).
- **Excluding each other:** two applied filters on one field (`=`, `in`, `not in`) that cannot both be true warn on both filter cards (warning icon + the sentence, [D194](../../decisions/decisions-filters.md#d194--the-filters-flyout-has-no-slot-once-it-holds-a-filter-the-cards-are-the-flyout-and-carry-what-the-pills-did)) and in the line under the view: "These two filters on orders.status exclude each other."
- **Empty result:** when filters, a date range, pages or a drill level are in play the chart says "No rows match the filters."; otherwise "No data for these fields."
- **Top N** outside 1–1000 is refused (not applied) with "Top N must be 1–1000." on the pill. A measure filter's badge groups thousands ("≥ 1,000,000").
- **Keep only / Exclude** (the selection bar or a tooltip command) save the mark as **ordinary filters** and clear the selection ([D188](../../decisions/decisions-filters.md#d188--keep-only--exclude-save-ordinary-filters-the-selection-and-its-card-go-the-filter-cards-fold)): there is no Selected mark pill or card, and removing the filter here never brings the selection bar back. The Filters flyout opens on the result.
- **Filter cards and their dialog** ([D187](../../decisions/decisions-filters.md), D188, [D195](../../decisions/decisions-filters.md#d195--a-filter-card-is-its-name-alone-its-dialog-holds-the-values-and-the-operator)): the Filters flyout is one clickable card per filter, the field's name alone; clicking it opens that filter's dialog, which holds the **full list of distinct values** (200 shown, "more exist" past that) as checkboxes under a search box and an **(All)** row, ticked = selected, scrolling inside, or (for any other filter) the operator beside its value box. A **⋯ menu** ends the card ([D190](../../decisions/decisions-filters.md#d190--the-filters-flyout-follows-tableaus-filter-card-selected-members-are-ticked-all-search-and-a-card-menu)).
- **The flyout's rows** ([D195](../../decisions/decisions-filters.md#d195--a-filter-card-is-its-name-alone-its-dialog-holds-the-values-and-the-operator); this replaces the pill lines of D181 / D185): each filter is one row, its field name in bold and nothing else (no operator, no values); a shared filter carries **Shared**, one that isn't applied the warning icon.
- The ⋯ menu on a filter card (operators, share, remove) opens under its button, over the flyout (D194).
 Every value is a **bound typed parameter** ([golden rule 3](../../development/coding-standards.md#3-bind-every-value-bound-every-result)).

| Operator | Control | Binding |
|---|---|---|
| `= != > >= < <=` | single value, ≤ 1000 characters | bound as the **column's type** (below) |
| `in` | checkbox list (in the filter's dialog) from a **bounded distinct-values** query (`GET …/columns/{col}/distinct`; the editor asks for 201 and shows 200) | `Array(Float64)` / `Array(String)` / `Array(UInt8)` by type; ≤ 500 values |
| `not in` (Exclude) | the same list as `in` (cards: the ticked members are the excluded ones, struck through, D190) | `(col NOT IN {p:Array(…)} OR isNull(col))` — same arrays and ≤ 500 limit. **Rows where the column is NULL are kept** (a bare `NOT IN` would drop them, three-valued logic). Single-value `!=` still drops NULLs |
| `between` | two bounds, From ≤ To | two typed parameters |
| `contains` / `starts with` / `ends with` (P30, text fields) | text, ≤ 1000 characters | bound `String`: `positionCaseInsensitiveUTF8(col, p) > 0` / `startsWith(lowerUTF8(col), lowerUTF8(p))` / `endsWith(…)` — case-insensitive, no LIKE pattern, nothing to escape |
| `in the` — relative date (P30, D197, date fields) | a sentence — Last / This / Next / To date, a count, a unit (day … year) — or a preset (last 7 / 28 / 30 / 90 days, this / last month, quarter, year) | resolved in the browser to a bound `between` over whole days (`serverFilter`); weeks start Monday |
| `is null` / `is not null` (`isnull` / `notnull`, Special tab, D196) | none — a value sent with one is a 400 | `isNull(col)` / `isNotNull(col)` |
| `condition` — by field (D196) | a shelf measure, a comparison (`> >= < <= = !=`), a number | `col IN (SELECT col … same joins + other filters … GROUP BY col HAVING <agg> <cmp> {n:Float64})` — column and measure catalog-validated, aggregation whitelisted, the number a bound `Float64` |
| `in` / `not in` with a **date part** (D197) | year, quarter, month, day of week (Mon = 1), hour; the numbers ticked | `toYear(col) IN {p:Array(Float64)}` … via `DatePartExpression`; values range-checked |
| `top` — top-N (P30, dimensions) | top / bottom, n (1–1000), by a shelf measure | `col IN (SELECT col … same joins + other filters … GROUP BY col ORDER BY agg DESC LIMIT n)` — column and measure catalog-validated, aggregation whitelisted, n a validated integer |

**Values are parsed by the column's category** (`filterValue` / `range` in `Core/validate.js`, mirrored by the server's `FilterValues.Coerce`):

| Category | Accepted |
|---|---|
| number | plain decimal or exponent (`12`, `-3.5`, `1e3`) — not `1,000`, `0x10`, `NaN` |
| date / datetime | ISO `YYYY-MM-DD` or `YYYY-MM-DD HH:MM:SS` (`T` allowed, seconds optional). A `Date` / `Date32` column rejects a time part |
| boolean | `true`, `false`, `1`, `0` |
| text | any |
| compound / other | can't be filtered |

### Calculated fields as filters

A **row-level calculated field** dropped on Filters is a filter on its value ([D82](../../decisions/decisions-filters.md#d82--a-calculated-field-is-a-row-filter-applied-before-grouping)): the same pill, operators (not `top`, and not `in the` for a date) and bound typed values, coerced by the calculation's type. Members for `in` / `not in` come from a one-dimension query of the calculation (≤ 200 shown). It is a `WHERE` condition, so rows are filtered **before** grouping, ranking and table calculations. An **aggregate** calculation is refused (toast and 400). It can't be shared. The **box plot** applies it like any chart (a worksheet-shaped request). The **histogram** and **View data** read one table, so they apply it only when every field it reads is on that table ([D91](../../decisions/decisions-filters.md#d91--a-calculated-filter-on-a-single-table-read-reads-that-table-only)); one that reads another table is counted in the histogram's notice and named in the View data dialog.

### Invalid and empty filters

- **A value that doesn't fit** makes its card **invalid** (dashed outline, warning icon, the reason in its tooltip). The reason shows inline in the filter's value editor, in its dialog: "'abc' is not a number for column amount."
- **An inverted range** says "From must be less than or equal to To".
- **An invalid filter is not applied** — it is never sent.
- **An empty `in` / `not in` or a blank filter** is a no-op (never `IN ()`). A half-filled range is invalid.
- **A long distinct list:** with more than 200 values the editor says "Showing the first 200 values — more exist."
- **Scope and caps:** filters are worksheet-scoped unless **shared**. At most **8** user filters; the server accepts up to 20 per query.

### Parameters (P32)

- **Binding a filter.** A scalar, text-match or top-N filter's **{ }** button binds its value to a workbook parameter of the field's type: number for numeric fields and top-N counts, date for dates, text for text. The value editor becomes a parameter picker. **{ }** again unbinds it, keeping the current value.
- **At plan time** the bound value is filled in (`withParamValue`) and sent as an ordinary bound filter value.
- **Controls above the filter cards.** Every parameter a sheet uses gets a control: its filters, the shared filters, Format → Top N, calculated fields (each parameter a calculated pill reads as `[@Name]`), a bound reference line, a bound band end, a bound forecast and a bound moving-average window.
  - A list → a select. A number range → a slider + box; the slider moves by the parameter's **step size** when it has one. Otherwise a typed input.
  - A value outside the allowed ones is refused with the reason.
  - A change re-runs the view (and every dashboard widget).
- **The Parameters dialog's number range** has min, max and an optional **step size** (a positive number; empty is none; saved and shown again on edit).
- **Deleting** a parameter always asks once (`confirmDestructive`), naming the calculations that read it.
- **Reference line:** Analytics → Reference line **Constant** can follow a number parameter instead of a typed value (`analytics.ref.param`). A deleted parameter falls back to the line's own value.
- **Forecast steps:** Analytics → **Forecast** (line / area) offers each number parameter as `Parameter: Name` after the fixed 3 / 6 / 12 (`analytics.forecastParam`). The value must be a whole number 0–24 (0 = none); anything else (a fraction, out of range, a deleted or non-number parameter) falls back to the typed steps, never clamped (`effectiveForecast`).
- **Moving-average window:** the table-calculation editor's **Window** offers the same `Parameter: Name` choices (`tableCalc.windowParam`). The value must be a whole number 2–30, else the typed window applies (`effectiveWindow`); the typed number stays saved. Both bindings appear in the delete-confirmation list, are cleared when the parameter is deleted, and are unlinked when a saved workbook names a missing parameter.
- **Band ends:** a typed Band's **from** and **to** can each follow a number parameter (`analytics.band.fromParam` / `toParam`; the ends swap if they cross, equal ends draw nothing). Deleting a parameter (Parameters dialog) first asks once, listing every reader it will unlink; it then clears every reference a worksheet or shared filter holds to it (filters, Top N, reference line, band ends, parameter action) — each keeps its own typed value, so results may change. Unbinding a band end keeps the parameter's current value as the typed number, and opening a workbook drops a saved link whose parameter is missing — ids are reused after a reopen, so a stale one would otherwise bind to an unrelated new parameter.

### Filter on a measure (T03-27, [D84](../../decisions/decisions-filters.md#d84--a-filter-on-an-aggregated-measure-having-keeps-groups-after-grouping))

A row filter cuts rows before grouping; a **measure filter** cuts whole groups after their value is worked out — "only regions whose total sales are at least 1000".

- **Add it:** right-click (or the keyboard context-menu key on) a measure pill on Rows / Columns → **Keep groups where *sum amount*** → pick the condition (`equals`, `is not`, `is greater than`, `is at least`, `is less than`, `is at most`, `is between`) and type the number (two for between). **Clear** removes it. Tab reaches the condition and the number; each has an accessible name.
- **See it:** the pill gets a badge with a funnel icon and the condition (`≥ 1000`, `10 – 30`); the info line under the view says it in words with its grain — "Showing only groups where sum amount is at least 1000, per region." (no dimensions: "Showing only the total when …"). A number that isn't one is marked in the popup, the badge reads "not applied" with a warning icon, and nothing is sent for it.
- **How it composes:** `WHERE` → Top-N → group → measure filter → sort → cap or page. The cap and the table's "of N rows" count only passing groups; a Top-N ranks first, so it may show fewer than N; several measure filters are `AND`ed (at most 10); a measure filter drops the Other bucket (the request would be rejected with it). The popover *How this is computed* names it at the Aggregates stage.
- **Which measures:** the Rows / Columns shelf measures (plain or calculated, any aggregation). Not Size / Colour / Label measures; not applied to a histogram or box plot (the line says so: a box plot has no measure). Saved with the workbook on the pill (`having`).
- **Range slider** ([D87](../../decisions/decisions-filters.md#d87--the-measure-filter-range-slider-reads-its-span-from-the-drawn-result)): with **is between** chosen and numbers in the drawn result, two sliders (From, To; each named) sit above the boxes over the measure's span. Dragging fills the boxes, releasing applies after a short pause; the thumbs never cross. The span is the widest seen for that measure (same field, aggregation and grouping) on that sheet, so narrowing doesn't shrink the track; a new aggregation or grouping starts afresh and is forgotten on **Clear**. No numbers drawn, or all equal: no slider, the boxes still work.
- **Not yet:** a filter on a measure that isn't on the view, a filter shared across dashboards, and one on a Top-N ranking measure.

### The filter modal (D200)

A drop on the Filters tile or flyout, and a click on a card, open **one modal**, `dialog.fdialog.fmodal`, titled **Filter [orders.region]** ([D200](../../decisions/decisions-filters.md#d200--the-filter-modal-replaces-the-tabbed-dialog-a-draft-with-the-fields-parts-applied-together); it replaces the tabbed, live-edit dialog of D196 / D197 / D199). It is a **draft**: nothing reaches the sheet until **Apply** or **OK**. The footer is **Reset** (left; empties the draft) and **OK** · **Cancel** · **Apply**. **Cancel**, ✕ and Esc just close. **Apply** keeps what is chosen and stays (disabled until the draft differs); **OK** applies and closes. A drop **makes no filter** until it is applied; dropping a field that already has a filter opens that filter.

| Field | Tabs | How they combine |
|---|---|---|
| Text, boolean, anything else (categorical) | **General** · **Wildcard** · **Condition** · **Top** (a calculation: General and Wildcard only) | **All together** (AND): a list, a wildcard, a condition and a top-N can all be set |
| Number | **Range of values** · **At least** · **At most** · **Special** | **Only the active tab** applies |
| Date | the same four tabs; the boxes are **Starting point** / **Ending point** | the active tab only |

- **General:** a row of three radios — **Select from list** (the field's distinct values as checkboxes: no search box and no "(All)" row; 200 shown, a note past that, golden rule 3), **Custom value list** (a box, one value per line, trimmed, repeats dropped) and **Use all** (the list shown but out of use) — then **All** · **None** on the left and **Exclude** on the right. Nothing selected means every value, so **None** on an Include list still shows everything. **All** is refused (a line in the modal, not a toast: it would sit under the backdrop) when the list is cut at 200.
- **Wildcard:** contains / starts with / ends with and the text (case-insensitive, bound). **Condition:** a shelf measure, a comparison (`= ≠ > ≥ < ≤`) and a number. **Top:** Top / Bottom, N (1–1000) and the measure to rank by. **A part with nothing typed is off**; with no measure on the view, Condition and Top say so and cannot be set.
- **Number / date:** **Range of values** is a minimum and a maximum (both, or neither); **At least** and **At most** one box each; **Special** is **All values** / **Null values** / **Non-null values**. A date is typed `YYYY-MM-DD` (no picker).
- **Summary** (a text field only), under the tabs: **Field / Selection / Wildcard / Condition / Limit**, defaults All / All / None / None, each following the draft as it is typed.
- **A bad value names itself** (an icon and a sentence under the tabs, from the same `checkFilter` the planner uses) and turns OK and Apply off. **Limits** are checked at Apply against the result: 8 filters a view, 4 shared; every active part counts as one.
- **Under the hood** each part is an **ordinary filter** (`in`, `contains`, `condition`, `top`, `between`, `>=` …) on the field, so the planner, the workbook file and the server see nothing new; an existing part is **rewritten in place** (its card, Show-filter control and share flag live on the object), a new one is pushed, one switched off is taken out. If everything is off on a field that had a filter, one empty filter stays so the card does not vanish. `filter-modal-model.js` holds all of it (pure).
- **Condition and Top** read the field's other filters: the ranking subquery runs over the rows the field's non-ranking filters keep (`RankedCondition`), so "Top 3" with a list of regions is the top 3 **of those regions**. A Condition and a Top on one field are two independent rankings, and a row must pass both.
- **Filters the modal does not edit** — a second `in`, a text `between` / `>` / null test, a date `relative` or date part, a number `=` / `in` / `>`, a filter bound to a parameter — stay and are listed under the tabs as "Also: …" with **Remove** (taken off at Apply). They can no longer be created, only kept or removed.
- A **measure filter** (`having`) and an **excluded mark** keep a small dialog of their own, live as before, closed with **OK**.

### Filters on the chart (Show filter, D198)

A filter's card ⋯ menu has **Show filter**: the filter is also drawn as a control above the chart (`#ws-qfilters`) — **Multiple Values (List / Dropdown)**, **Single Value (List / Dropdown)**, **Wildcard Match**, **Range of Values**, or for a number **Range of Values (Slider)** over the field's own min and max. It is the same filter as the card and the dialog; the control's ⋯ menu changes the mode, opens **Edit filter…** or **Hide control**. A top-N, by-field, relative-date, null-test, excluded-mark or parameter-bound filter has no control. Worksheet only (no Board tile).

### Filter cards (P30, D200)

- The **Filters flyout** holds **one card per field** (D200): the field's list, wildcard, condition, top-N and range are the parts of one filter and share a card; the shared ones carry **Shared**. There is no strip of cards above the chart; a filter the user chooses to **Show** is drawn as a *control* above it, D198 — the Filters tile's pills are how filters show beside it ([D189](../../decisions/decisions-filters.md#d189--exclude-on-a-mark-of-several-values-is-one-excluded-mark-filter-the-strip-of-filter-cards-above-the-chart-is-gone)).
- A card is a tile of the field's name, a Shared badge and, when a part is not applied, the warning icon with the reason in its tooltip. **Clicking it opens the modal** (above). Two parts that exclude each other (D194) are flagged on the card.
- The **⋯ menu** on a card: **Include values** / **Exclude values** (the General list part, when there is one), **Show filter** (D198), **Apply on every dashboard** (moves every part of the field), **Remove filter** (takes every part). There are no operator radios: the tabs are the way to choose how a field is filtered.
- An **excluded mark** (Exclude on a mark of several values) is one card, **Excluded mark**; its dialog names every key; the card's menu removes it.
- Once a filter exists the flyout shows only the cards, no `.ws-toolpanel__slot` of pills ([D194](../../decisions/decisions-filters.md#d194--the-filters-flyout-has-no-slot-once-it-holds-a-filter-the-cards-are-the-flyout-and-carry-what-the-pills-did)); a field dropped on the flyout or the tile opens the modal.

### Shared filters (P40)

- **Sharing.** A filter's **Apply on every dashboard** tick (in its card's ⋯ menu) moves it to the workbook's shared list (`sharedFilters`, at most **4**). Unticking moves it back to this dashboard.
- **Everywhere at once.** A shared filter shows on every dashboard's Filters tool with a **Shared** badge; editing it anywhere changes it everywhere.
- **Applied only where its table is already in the view** — it never forces a join. Where it isn't, the tool and the chart card's info line say so ("customers.country: shared, but not applied here — its table isn't in this view.").
- The histogram doesn't apply shared filters; a box plot does, like any chart.

### Histogram

A single-table view. It applies the filters that sit on its own table and shows a notice counting the rest ("2 filters on other tables or calculated fields don't apply to a histogram"). A box plot takes every filter of the worksheet (including Top-N and calculated filters) through its worksheet-shaped request.
