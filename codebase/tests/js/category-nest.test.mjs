import { test } from "node:test";
import assert from "node:assert/strict";
import { NEST, mergeLevels, outerSpans, nestPlan, categoryTuples } from "../../src/DashboardBuilder/Features/Dashboard/category-nest.js";

const SLOT = 28;
const quarters = ["EMEA", "APAC", "AMER"].flatMap((r) => ["Q1", "Q2", "Q3", "Q4"].map((q) => [r, q]));
const countries = [["EMEA", "France"], ["EMEA", "Spain"], ["EMEA", "UK"], ["APAC", "Japan"], ["AMER", "USA"], ["LATAM", "Brazil"], ["MEA", "UAE"]];

test("outerSpans: one span per run of an equal outer value, with its first index and count", () => {
  assert.deepEqual(outerSpans(countries, 0), [
    { label: "EMEA", start: 0, count: 3 }, { label: "APAC", start: 3, count: 1 }, { label: "AMER", start: 4, count: 1 },
    { label: "LATAM", start: 5, count: 1 }, { label: "MEA", start: 6, count: 1 },
  ]);
});
test("outerSpans: a repeated outer value that is not adjacent makes two spans (Across all sort)", () => {
  const t = [["APAC", "Pens"], ["EMEA", "Ink"], ["APAC", "Pads"], ["EMEA", "Pens"], ["EMEA", "Pads"], ["APAC", "Ink"]];
  assert.deepEqual(outerSpans(t, 0).map((s) => [s.label, s.start, s.count]), [["APAC", 0, 1], ["EMEA", 1, 1], ["APAC", 2, 1], ["EMEA", 3, 2], ["APAC", 5, 1]]);
});
test("outerSpans: a level breaks at every boundary of the levels above it", () => {
  // Q1 under EMEA and Q1 under APAC are different spans even though they touch
  const t = [["EMEA", "Q1", "a"], ["EMEA", "Q1", "b"], ["APAC", "Q1", "a"]];
  assert.deepEqual(outerSpans(t, 1).map((s) => [s.label, s.start, s.count]), [["Q1", 0, 2], ["Q1", 2, 1]]);
});
test("outerSpans: a null key is its own span labelled with a dash", () => {
  assert.deepEqual(outerSpans([[null, "a"], [null, "b"], ["x", "a"]], 0).map((s) => [s.label, s.count]), [["—", 2], ["x", 1]]);
});

test("mergeLevels: up to 3 levels stay as they are", () => {
  const t = [["a", "b", "c"], ["a", "b", "d"]];
  assert.deepEqual(mergeLevels(t), t);
});
test("mergeLevels: past 3 levels the outermost ones join into one level", () => {
  assert.deepEqual(mergeLevels([["a", "b", "c", "d"], ["a", "b", "c", "e"]]), [["a / b", "c", "d"], ["a / b", "c", "e"]]);
  assert.deepEqual(mergeLevels([["a", "b", "c", "d", "e"]]), [["a / b / c", "d", "e"]]);
});

test("nestPlan: a single level never nests", () => {
  const p = nestPlan([["a"], ["b"]], SLOT);
  assert.equal(p.nest, false);
  assert.deepEqual(p.labels, ["a", "b"]);
});
test("nestPlan: four members per group fit every outer label, so it nests", () => {
  const p = nestPlan(quarters, SLOT);
  assert.equal(p.nest, true);
  assert.deepEqual(p.inner.slice(0, 4), ["Q1", "Q2", "Q3", "Q4"]);
  assert.equal(p.rows.length, 1);
  assert.deepEqual(p.rows[0].map((s) => [s.label, s.start, s.count]), [["EMEA", 0, 4], ["APAC", 4, 4], ["AMER", 8, 4]]);
});
test("nestPlan: mostly one-member groups do not nest; the labels are the joined tuples", () => {
  const p = nestPlan(countries, SLOT);
  assert.equal(p.nest, false);
  assert.deepEqual(p.labels, ["EMEA / France", "EMEA / Spain", "EMEA / UK", "APAC / Japan", "AMER / USA", "LATAM / Brazil", "MEA / UAE"]);
});
test("nestPlan: exactly half of the outer labels fitting is enough to nest", () => {
  // slot 28: "EMEA" (3 members, 84px) fits; "APAC" (1 member, 28px) does not
  const p = nestPlan([["EMEA", "a"], ["EMEA", "b"], ["EMEA", "c"], ["APAC", "a"]], SLOT);
  assert.equal(p.nest, true);
});
test("nestPlan: the decision follows the slot width", () => {
  assert.equal(nestPlan(countries, SLOT).nest, false);
  assert.equal(nestPlan(countries, 48).nest, true); // wide slots: "APAC", "AMER", "LATAM", "MEA" all fit in 48px
});
test("nestPlan: a null key does not break the plan", () => {
  const p = nestPlan([[null, "a"], [null, "b"], ["x", "a"], ["x", "b"]], SLOT);
  assert.equal(p.nest, true);
  assert.deepEqual(p.rows[0].map((s) => s.label), ["—", "x"]);
});
test("nestPlan: with four or more levels the outer rows are two, merged", () => {
  const t = [["a", "b", "c", "d"], ["a", "b", "c", "e"], ["a", "b", "f", "d"], ["a", "b", "f", "e"]];
  const p = nestPlan(t, 80);
  assert.equal(p.nest, true);
  assert.equal(p.rows.length, 2); // merged level, then the third level; the fourth is the inner row
  assert.equal(p.rows[0][0].label, "a / b");
});
test("nestPlan: an empty axis is not nested", () => {
  assert.equal(nestPlan([], SLOT).nest, false);
});
test("NEST: three rows at most, label text measured at 14px", () => {
  assert.equal(NEST.maxRows, 3);
  assert.ok(NEST.charPx >= 7 && NEST.charPx <= 8);
});

test("categoryTuples: formats every key like the joined label does, a null key as a dash", () => {
  assert.deepEqual(categoryTuples([["a", 1], [null, 2]], (k, i) => `${i}:${k}`), [["0:a", "1:1"], ["—", "1:2"]]);
});
test("categoryTuples: one key, ragged rows or no rows give null (no header rows)", () => {
  assert.equal(categoryTuples([["a"], ["b"]], String), null);
  assert.equal(categoryTuples([["a", "b"], ["Other"]], String), null);
  assert.equal(categoryTuples([], String), null);
});

test("nestPlan: a measure function replaces the per-character estimate", () => {
  const wide = (t) => t.length * 12, narrow = (t) => t.length * 4;
  assert.equal(nestPlan(countries, 48, { measure: wide }).nest, false); // "APAC" is 48 + 4px: it does not fit one 48px slot
  assert.equal(nestPlan(countries, 48, { measure: narrow }).nest, true);
});

test("nestPlan carries the field behind each header row, merged like the levels (D179)", () => {
  assert.deepEqual(nestPlan(quarters, SLOT, { names: ["Region", "Quarter"] }).names, ["Region", "Quarter"]);
  assert.equal(nestPlan(quarters, SLOT).names, undefined); // no names given: none carried
  assert.equal(nestPlan(quarters, SLOT, { names: ["Region"] }).names, undefined); // a count that does not match the levels is ignored
  const four = quarters.map(([r, q]) => ["World", r, q, "x"]);
  assert.deepEqual(nestPlan(four, SLOT, { names: ["A", "B", "C", "D"] }).names, ["A / B", "C", "D"]);
});
