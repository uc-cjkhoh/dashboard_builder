import { test } from "node:test";
import assert from "node:assert/strict";
import { QUICK_MODES, QUICK_LABELS, canShow, modesFor, defaultMode, quickMode, modePatch, singlePatch, wildcardPatch, rangePatch, stateSig } from "../../src/DashboardBuilder/Features/Dashboard/quick-filter-model.js";
import { checkFilter } from "../../src/DashboardBuilder/Features/Dashboard/filter-rules.js";
import { cleanFilters } from "../../src/DashboardBuilder/Features/Workbook/workbook-model.js";

const base = { db: "d", table: "t", column: "c" };
const f = (o) => ({ ...base, category: "text", op: "in", values: ["a"], ...o });
const apply = (flt, patch) => { const x = { ...flt }; for (const [k, v] of Object.entries(patch ?? {})) { if (v === undefined) delete x[k]; else x[k] = v; } return x; };

test("Tableau's names for the modes", () => {
  assert.equal(QUICK_LABELS["multi-list"], "Multiple Values (List)");
  assert.equal(QUICK_LABELS["single-dropdown"], "Single Value (Dropdown)");
  assert.equal(QUICK_LABELS.wildcard, "Wildcard Match");
  assert.deepEqual(Object.keys(QUICK_LABELS).sort(), [...QUICK_MODES].sort());
});
test("only a plain filter can be drawn as a control", () => {
  assert.ok(canShow(f()));
  for (const o of [{ op: "notmark" }, { op: "top" }, { op: "condition" }, { op: "relative" }, { op: "isnull" }, { op: "notnull" }, { param: "p1" }]) assert.ok(!canShow(f(o)), JSON.stringify(o));
});
test("a field offers the modes that fit it: a slider for a number, Wildcard for text, never a slider for a calculation", () => {
  assert.deepEqual(modesFor(f({ category: "numeric" })).slice(0, 2), ["slider", "range"]);
  assert.ok(!modesFor(f({ category: "numeric", calc: "calc1" })).includes("slider"));
  assert.ok(modesFor(f()).includes("wildcard") && !modesFor(f({ category: "numeric" })).includes("wildcard") && !modesFor(f({ category: "temporal" })).includes("wildcard"));
  for (const c of ["text", "numeric", "temporal", "boolean", "other"]) assert.ok(modesFor(f({ category: c })).length >= 4, c);
});
test("the mode a filter first opens in follows its own operator", () => {
  assert.equal(defaultMode(f()), "multi-list");
  assert.equal(defaultMode(f({ op: "notin" })), "multi-list");
  assert.equal(defaultMode(f({ op: "contains", value: "x", values: undefined })), "wildcard");
  assert.equal(defaultMode(f({ op: "=", value: "a", values: undefined })), "single-list");
  assert.equal(defaultMode(f({ category: "numeric", op: "between", values: ["1", "2"] })), "slider");
  assert.equal(defaultMode(f({ category: "temporal", op: "between", values: ["a", "b"] })), "range");
  assert.equal(defaultMode(f({ category: "numeric", op: ">", value: "1", values: undefined })), "slider"); // the field's first
});
test("quickMode: null unless shown; an unknown or unfit mode falls back", () => {
  assert.equal(quickMode(f()), null);
  assert.equal(quickMode(f({ card: { mode: "single-dropdown" } })), "single-dropdown");
  assert.equal(quickMode(f({ card: { mode: "slider" } })), "multi-list"); // text has no slider
  assert.equal(quickMode(f({ card: { mode: "nope" } })), "multi-list");
  assert.equal(quickMode(f({ op: "top", card: { mode: "multi-list" } })), null);
});
test("choosing a mode writes the operator it needs, and leaves a fitting filter alone", () => {
  assert.equal(modePatch(f(), "multi-list"), null);
  assert.equal(modePatch(f({ op: "notin" }), "multi-dropdown"), null);
  assert.deepEqual(modePatch(f({ op: "contains", value: "x", values: undefined }), "multi-list"), { op: "in", values: [], value: undefined });
  assert.deepEqual(modePatch(f({ values: ["a"] }), "single-list"), { op: "=", value: "a", values: undefined }); // one selected member carries over
  assert.deepEqual(modePatch(f({ values: ["a", "b"] }), "single-list"), { op: "=", value: "", values: undefined }); // several: start again
  assert.equal(modePatch(f({ op: "=", value: "a", values: undefined }), "single-dropdown"), null);
  assert.deepEqual(modePatch(f(), "wildcard"), { op: "contains", value: "", values: undefined });
  assert.equal(modePatch(f({ op: "startsWith", value: "a", values: undefined }), "wildcard"), null);
  assert.deepEqual(modePatch(f({ category: "numeric", op: "=", value: "5", values: undefined }), "slider"), { op: "between", values: ["", ""], value: undefined });
  assert.equal(modePatch(f({ category: "numeric", op: "between", values: ["1", "2"] }), "range"), null);
});
test("what a control writes is always a filter the model accepts", () => {
  assert.equal(checkFilter(apply(f(), singlePatch("a"))).state, "ok");
  assert.equal(checkFilter(apply(f(), singlePatch(""))).state, "empty");          // (All): restricts nothing
  assert.equal(checkFilter(apply(f(), wildcardPatch(f(), "sh"))).state, "ok");
  assert.equal(checkFilter(apply(f(), wildcardPatch(f(), "  "))).state, "empty");
  assert.equal(wildcardPatch(f({ op: "endsWith", value: "a", values: undefined }), "z").op, "endsWith"); // keeps the text operator the dialog chose
  assert.equal(checkFilter(apply(f({ category: "numeric" }), rangePatch("1", "5"))).state, "ok");
  assert.equal(checkFilter(apply(f({ category: "numeric" }), rangePatch("5", "1"))).state, "invalid");
  assert.equal(checkFilter(apply(f({ category: "numeric" }), rangePatch("1", ""))).state, "invalid"); // a half range is marked, not applied
});
test("the signature changes with whatever the control draws, so another edit redraws it", () => {
  const a = stateSig(f(), "multi-list", "t.c");
  assert.equal(a, stateSig(f(), "multi-list", "t.c"));
  for (const b of [stateSig(f({ values: ["a", "b"] }), "multi-list", "t.c"), stateSig(f({ op: "notin" }), "multi-list", "t.c"), stateSig(f(), "single-list", "t.c"), stateSig(f(), "multi-list", "Renamed")]) assert.notEqual(a, b);
});
test("a saved workbook keeps a control's mode and drops a malformed one", () => {
  const issues = [];
  const out = cleanFilters([
    { ...base, category: "text", op: "in", values: ["a"], card: { mode: "multi-dropdown", extra: 1 } },
    { ...base, category: "text", op: "in", values: ["a"], card: { mode: "carousel" } },
    { ...base, category: "text", op: "in", values: ["a"], card: "yes" },
    { ...base, category: "text", op: "in", values: ["a"] },
  ], "w", issues, 20);
  assert.deepEqual(out.map((x) => x.card), [{ mode: "multi-dropdown" }, undefined, undefined, undefined]);
  assert.equal(issues.length, 2);
});
