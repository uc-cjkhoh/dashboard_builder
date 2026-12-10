// Period comparison — pure, DOM-free (unit-tested in tests/js/period-model.test.mjs).
// A worksheet's `period` limits the view to a date range on one date/time field and, optionally, runs the
// same query over a comparison range (previous period, same period last year, or custom). Ranges are
// whole days, inclusive, in the app time zone's calendar; they reach the server as one bound `between` filter.
import { PERIOD_PRESETS, PERIOD_COMPARES } from "../Core/sheet-schema.js";
import { todayIn } from "../Core/timezone.js";

/** Range presets, in menu order. */
export const PRESET_CHOICES = [
  ["last7", "Last 7 days"], ["last28", "Last 28 days"], ["last30", "Last 30 days"], ["last90", "Last 90 days"],
  ["thisMonth", "This month"], ["lastMonth", "Last month"], ["thisQuarter", "This quarter"],
  ["lastQuarter", "Last quarter"], ["thisYear", "This year"], ["lastYear", "Last year"], ["custom", "Custom"],
];
/** Comparison choices, in menu order. */
export const COMPARE_CHOICES = [
  ["none", "No comparison"], ["previous", "Previous period"], ["lastYear", "Same period last year"], ["custom", "Custom"],
];
/** Chart types that draw the comparison (others still apply the range). */
export const COMPARE_TYPES = new Set(["bar", "line", "area", "kpi"]);

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const DAY = 86400000;
// Calendar dates as UTC midnights, so day arithmetic never trips over DST.
const d = (y, m, day) => new Date(Date.UTC(y, m, day));
const iso = (t) => t.toISOString().slice(0, 10);
const parse = (s) => (ISO.test(s ?? "") ? new Date(`${s}T00:00:00Z`) : null);
const addDays = (t, n) => new Date(t.getTime() + n * DAY);
// Shift by whole years, clamping 29 Feb to 28 Feb.
function addYears(t, n) {
  const y = t.getUTCFullYear() + n, m = t.getUTCMonth(), day = t.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return d(y, m, Math.min(day, last));
}

/** A new period on a date field: the last 30 days against the previous 30, counted from the data's latest day
 *  (`latest`, read once from the column) — "today" would empty a chart of older data. */
export function newPeriod(field) {
  return { db: field.db, table: field.table, column: field.column, category: field.category,
    preset: "last30", from: null, to: null, compare: "previous", compareFrom: null, compareTo: null, anchor: "latest", latest: null };
}
/** The period with the column's latest day recorded (ignored unless it is a YYYY-MM-DD day). */
export const withLatest = (period, day) => ({ ...period, latest: ISO.test(day ?? "") ? day : null });
/** The period with a freshly read latest day, or null when nothing changes (not anchored to the data, another field, no day, same day). */
export function refreshedLatest(period, field, day) {
  if (!period || period.anchor !== "latest" || !ISO.test(day ?? "")) return null;
  if (period.db !== field.db || period.table !== field.table || period.column !== field.column) return null;
  return period.latest === day ? null : withLatest(period, day);
}
const anchorDay = (p) => (p.anchor === "latest" ? parse(p.latest) : null);
/** What a relative range counts from, for the panel; null for a custom range (it counts from nothing). */
export function anchorLabel(p) {
  if (!p || p.preset === "custom") return null;
  const a = anchorDay(p);
  return a ? `Counting from the latest data, ${a.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}` : "Counting from today";
}

/**
 * The period's range as inclusive ISO days { from, to }, or null when a custom range is incomplete or
 * inverted. `today` is the app time zone's calendar date (Core/timezone.js; a Date whose local getters read it).
 */
export function resolveRange(period, today = todayIn()) {
  if (!period || !PERIOD_PRESETS.has(period.preset)) return null;
  const t = anchorDay(period) ?? d(today.getFullYear(), today.getMonth(), today.getDate());
  const y = t.getUTCFullYear(), m = t.getUTCMonth(), q = Math.floor(m / 3) * 3;
  const span = (from, to) => ({ from: iso(from), to: iso(to) });
  switch (period.preset) {
    case "last7": return span(addDays(t, -6), t);
    case "last28": return span(addDays(t, -27), t);
    case "last30": return span(addDays(t, -29), t);
    case "last90": return span(addDays(t, -89), t);
    case "thisMonth": return span(d(y, m, 1), t);
    case "lastMonth": return span(d(y, m - 1, 1), d(y, m, 0));
    case "thisQuarter": return span(d(y, q, 1), t);
    case "lastQuarter": return span(d(y, q - 3, 1), d(y, q, 0));
    case "thisYear": return span(d(y, 0, 1), t);
    case "lastYear": return span(d(y - 1, 0, 1), d(y - 1, 11, 31));
    default: return customRange(period.from, period.to);
  }
}

function customRange(from, to) {
  const a = parse(from), b = parse(to);
  return a && b && a <= b ? { from, to } : null;
}

/**
 * The comparison range for `range`, or null (none / incomplete custom). "previous" is the same number of
 * days immediately before; "lastYear" is the same days a year earlier.
 */
export function compareRange(period, range) {
  if (!period || !range || !PERIOD_COMPARES.has(period.compare) || period.compare === "none") return null;
  const a = parse(range.from), b = parse(range.to);
  if (period.compare === "previous") {
    const days = Math.round((b - a) / DAY) + 1;
    return { from: iso(addDays(a, -days)), to: iso(addDays(a, -1)) };
  }
  if (period.compare === "lastYear") return { from: iso(addYears(a, -1)), to: iso(addYears(b, -1)) };
  return customRange(period.compareFrom, period.compareTo);
}

/**
 * The bound `between` filter for a range on the period's field. A Date column takes days; a DateTime
 * column takes the first and last second of those days.
 */
export function rangeFilter(period, range, dateOnly) {
  return {
    db: period.db, table: period.table, column: period.column, category: "temporal", op: "between",
    values: dateOnly ? [range.from, range.to] : [`${range.from} 00:00:00`, `${range.to} 23:59:59`],
  };
}

/** "1 Sep – 30 Sep 2026" (the year once when both ends share it). */
export function rangeLabel(range) {
  if (!range) return "";
  const f = parse(range.from), t = parse(range.to);
  const opts = { day: "numeric", month: "short", timeZone: "UTC" };
  const sameYear = f.getUTCFullYear() === t.getUTCFullYear();
  const a = f.toLocaleDateString("en-GB", sameYear ? opts : { ...opts, year: "numeric" });
  const b = t.toLocaleDateString("en-GB", { ...opts, year: "numeric" });
  return `${a} – ${b}`;
}

/** Name of the comparison, for legends and tiles. */
export const compareName = (compare) =>
  compare === "previous" ? "previous period" : compare === "lastYear" ? "same period last year" : "comparison";

/**
 * Change from `prev` to `cur`: { delta, pct (null when prev is 0 / missing), dir: up | down | flat }.
 */
export function changeOf(cur, prev) {
  const num = (v) => (v == null || v === "" ? NaN : Number(v)); // a missing value is not zero
  const c = num(cur), p = num(prev);
  if (!Number.isFinite(c) || !Number.isFinite(p)) return { delta: null, pct: null, dir: "flat" };
  const delta = c - p;
  return { delta, pct: p === 0 ? null : (delta / Math.abs(p)) * 100, dir: delta > 0 ? "up" : delta < 0 ? "down" : "flat" };
}

/** Whether a change is good, bad or neutral, given whether a fall is the good direction. */
export const toneOf = (dir, downIsGood = false) =>
  dir === "flat" ? "neutral" : (dir === "up") !== Boolean(downIsGood) ? "good" : "bad";

/** "+12.4%" / "−3.0%" / "n/a" (U+2212 minus, so the sign reads as a sign). */
export function pctText(pct) {
  if (pct == null || !Number.isFinite(pct)) return "n/a";
  const s = Math.abs(pct).toFixed(1);
  return pct > 0 ? `+${s}%` : pct < 0 ? `−${s}%` : "0.0%";
}

/**
 * Comparison values lined up with the current rows. When the first group key is the period's own date
 * field the two ranges can't share keys, so they line up by position (day 1 with day 1); otherwise by
 * the full key tuple (e.g. the same country). Missing → null.
 */
export function alignCompare(curRows, prevRows, byPosition) {
  if (byPosition) return curRows.map((_, i) => prevRows[i] ?? null);
  const map = new Map(prevRows.map((r) => [JSON.stringify(r.keys), r]));
  return curRows.map((r) => map.get(JSON.stringify(r.keys)) ?? null);
}

/** Progress toward a target: { pct, met } or null without a usable target. */
export function targetProgress(value, target) {
  const v = Number(value), t = Number(target);
  if (target == null || !Number.isFinite(t) || t === 0 || !Number.isFinite(v)) return null;
  const pct = (v / t) * 100;
  return { pct, met: pct >= 100 };
}

// --- Relative dates (Tableau's Relative dates tab; D197) -------------------------------------------------------------------
// A relative-date FILTER keeps `value` as a preset (the ten above, the original shape) or a sentence `kind:n:unit`:
//   last:N:unit  the N complete units before the current one       ("Last 3 months")
//   this:1:unit  the current unit, start to end                     ("This year")
//   next:N:unit  the N units after the current one                  ("Next 2 weeks")
//   todate:1:unit  the start of the current unit through today      ("Year to date")
// A unit is a day, a week (Monday first), a month, a quarter or a year, counted on the app time zone's calendar (or, in a period, from the data's latest day).
export const REL_KINDS = Object.freeze([["last", "Last"], ["this", "This"], ["next", "Next"], ["todate", "To date"]]);
export const REL_UNITS = Object.freeze([["day", "days"], ["week", "weeks"], ["month", "months"], ["quarter", "quarters"], ["year", "years"]]);
export const REL_MAX = 999;
const REL = /^(last|this|next|todate):(\d{1,3}):(day|week|month|quarter|year)$/;
/** `kind:n:unit` as { kind, n, unit }, or null when it isn't one (n is 1–999; "this" and "todate" carry 1). */
export function parseRelative(value) {
  const m = REL.exec(String(value ?? ""));
  if (!m) return null;
  const n = Number(m[2]);
  if (n < 1 || n > REL_MAX || ((m[1] === "this" || m[1] === "todate") && n !== 1)) return null;
  return { kind: m[1], n, unit: m[3] };
}
export const relativeValue = (kind, n, unit) => `${kind}:${kind === "this" || kind === "todate" ? 1 : n}:${unit}`;
const unitStart = (t, unit) => {
  const y = t.getUTCFullYear(), m = t.getUTCMonth();
  return unit === "day" ? t : unit === "week" ? addDays(t, -((t.getUTCDay() + 6) % 7)) : unit === "month" ? d(y, m, 1) : unit === "quarter" ? d(y, Math.floor(m / 3) * 3, 1) : d(y, 0, 1);
};
const unitAdd = (start, unit, n) => {
  const y = start.getUTCFullYear(), m = start.getUTCMonth();
  return unit === "day" ? addDays(start, n) : unit === "week" ? addDays(start, 7 * n) : unit === "month" ? d(y, m + n, 1) : unit === "quarter" ? d(y, m + 3 * n, 1) : d(y + n, 0, 1);
};
/** The inclusive ISO days { from, to } of a `kind:n:unit` sentence around `today` (a Date whose local getters read the calendar date), or null when it isn't one. */
export function relativeRange(value, today = todayIn()) {
  const r = parseRelative(value);
  if (!r) return null;
  const t = d(today.getFullYear(), today.getMonth(), today.getDate());
  const start = unitStart(t, r.unit);
  const span = (from, to) => ({ from: iso(from), to: iso(to) });
  switch (r.kind) {
    case "this": return span(start, addDays(unitAdd(start, r.unit, 1), -1));
    case "todate": return span(start, t);
    case "last": return span(unitAdd(start, r.unit, -r.n), addDays(start, -1));
    default: return span(unitAdd(start, r.unit, 1), addDays(unitAdd(start, r.unit, 1 + r.n), -1)); // next
  }
}
/** A relative filter's range: a preset (counted back from today) or a sentence. */
export function resolveRelative(value, today = todayIn()) {
  if (PERIOD_PRESETS.has(value) && value !== "custom") return resolveRange({ preset: value }, today);
  return relativeRange(value, today);
}
export const isRelativeValue = (value) => (PERIOD_PRESETS.has(value) && value !== "custom") || parseRelative(value) !== null;
/** A relative filter's value in words: "last 7 days", "last 3 months", "this year", "year to date", "next 2 weeks". */
export function relativeWords(value) {
  const preset = PRESET_CHOICES.find(([v]) => v === value && v !== "custom");
  if (preset) return preset[1].toLowerCase();
  const r = parseRelative(value);
  if (!r) return String(value ?? "");
  const unit = r.n === 1 ? r.unit : REL_UNITS.find(([u]) => u === r.unit)[1];
  return r.kind === "this" ? `this ${r.unit}` : r.kind === "todate" ? `${r.unit} to date` : `${r.kind} ${r.n === 1 ? "" : `${r.n} `}${unit}`.replace("  ", " ");
}
