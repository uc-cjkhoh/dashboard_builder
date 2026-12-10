import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRelative, relativeRange, resolveRelative, relativeValue, relativeWords, isRelativeValue, REL_UNITS } from "../../src/DashboardBuilder/Features/Dashboard/period-model.js";
import { checkFilter } from "../../src/DashboardBuilder/Features/Dashboard/filter-rules.js";
import { filterSummary } from "../../src/DashboardBuilder/Features/Dashboard/pill-options.js";

const THU = new Date(2026, 11, 10); // Thursday 10 Dec 2026
const r = (v, t = THU) => relativeRange(v, t);

test("Last N: the N complete units before the current one", () => {
  assert.deepEqual(r("last:3:month"), { from: "2026-09-01", to: "2026-11-30" });
  assert.deepEqual(r("last:1:quarter"), { from: "2026-07-01", to: "2026-09-30" });
  assert.deepEqual(r("last:7:day"), { from: "2026-12-03", to: "2026-12-09" });
  assert.deepEqual(r("last:1:week"), { from: "2026-11-30", to: "2026-12-06" });
  assert.deepEqual(r("last:2:year"), { from: "2024-01-01", to: "2025-12-31" });
});
test("This: the current unit, start to end", () => {
  assert.deepEqual(r("this:1:year"), { from: "2026-01-01", to: "2026-12-31" });
  assert.deepEqual(r("this:1:week"), { from: "2026-12-07", to: "2026-12-13" }); // Monday first
  assert.deepEqual(r("this:1:day"), { from: "2026-12-10", to: "2026-12-10" });
  assert.deepEqual(r("this:1:quarter"), { from: "2026-10-01", to: "2026-12-31" });
});
test("To date: the start of the current unit through today", () => {
  assert.deepEqual(r("todate:1:month"), { from: "2026-12-01", to: "2026-12-10" });
  assert.deepEqual(r("todate:1:year"), { from: "2026-01-01", to: "2026-12-10" });
  assert.deepEqual(r("todate:1:week"), { from: "2026-12-07", to: "2026-12-10" });
});
test("Next N: the N units after the current one", () => {
  assert.deepEqual(r("next:2:week"), { from: "2026-12-14", to: "2026-12-27" });
  assert.deepEqual(r("next:1:day"), { from: "2026-12-11", to: "2026-12-11" });
  assert.deepEqual(r("next:1:month"), { from: "2027-01-01", to: "2027-01-31" });
});
test("units cross year ends and leap days", () => {
  assert.deepEqual(r("last:1:month", new Date(2026, 0, 5)), { from: "2025-12-01", to: "2025-12-31" });
  assert.deepEqual(r("next:1:month", new Date(2028, 0, 31)), { from: "2028-02-01", to: "2028-02-29" });
  assert.deepEqual(r("last:1:quarter", new Date(2026, 1, 1)), { from: "2025-10-01", to: "2025-12-31" });
});
test("only well-formed sentences resolve", () => {
  for (const bad of ["last:0:day", "last:1000:day", "this:2:year", "todate:3:day", "last:x:day", "last:1:hour", "yesterday", "", null, "last7", "custom"]) assert.equal(r(bad), null, String(bad));
  assert.equal(parseRelative("last:999:day").n, 999);
});
test("a preset still resolves from today; custom is not a relative filter", () => {
  assert.deepEqual(resolveRelative("last7", THU), { from: "2026-12-04", to: "2026-12-10" });
  assert.deepEqual(resolveRelative("thisMonth", THU), { from: "2026-12-01", to: "2026-12-10" });
  assert.equal(resolveRelative("custom", THU), null);
  assert.deepEqual(resolveRelative("next:1:day", THU), { from: "2026-12-11", to: "2026-12-11" });
  assert.ok(isRelativeValue("last30") && isRelativeValue("last:3:month") && !isRelativeValue("custom") && !isRelativeValue("nope"));
});
test("relativeValue: this and to date always carry 1", () => {
  assert.equal(relativeValue("last", 3, "month"), "last:3:month");
  assert.equal(relativeValue("this", 9, "year"), "this:1:year");
  assert.equal(relativeValue("todate", 4, "week"), "todate:1:week");
  assert.deepEqual(REL_UNITS.map((u) => u[0]), ["day", "week", "month", "quarter", "year"]);
});
test("in words", () => {
  assert.equal(relativeWords("last:3:month"), "last 3 months");
  assert.equal(relativeWords("last:1:month"), "last month");
  assert.equal(relativeWords("this:1:year"), "this year");
  assert.equal(relativeWords("todate:1:year"), "year to date");
  assert.equal(relativeWords("next:2:week"), "next 2 weeks");
  assert.equal(relativeWords("last30"), "last 30 days");
});
test("a relative filter holds a preset or a sentence, on a date field", () => {
  const f = { db: "d", table: "t", column: "c", category: "temporal", op: "relative" };
  assert.equal(checkFilter({ ...f, value: "last:3:month" }).state, "ok");
  assert.equal(checkFilter({ ...f, value: "last30" }).state, "ok");
  assert.equal(checkFilter({ ...f, value: "" }).state, "empty");
  assert.equal(checkFilter({ ...f, value: "last:0:month" }).state, "invalid");
  assert.equal(checkFilter({ ...f, value: "custom" }).state, "invalid");
  assert.equal(filterSummary({ ...f, value: "last:3:month" }), "last 3 months");
  assert.equal(filterSummary({ ...f, value: "lastMonth" }), "last month");
});
