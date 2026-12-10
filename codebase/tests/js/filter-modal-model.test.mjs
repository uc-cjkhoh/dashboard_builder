import test from "node:test";
import assert from "node:assert/strict";
import { kindOf, tabsFor, groupOf, groupsOf, classify, emptyDraft, draftOf, wanted, problems, applyDraft, netChange, parseCustomList, summaryRows } from "../../src/DashboardBuilder/Features/Dashboard/filter-modal-model.js";

const field = { db: "d", table: "t", column: "region", category: "text" };
const num = { db: "d", table: "t", column: "amount", category: "numeric" };
const by = { db: "d", table: "t", column: "amount", agg: "sum" };
const F = (extra, base = field) => ({ ...base, ...extra });
const words = { name: "region", defaultTopBy: by, measure: () => "sum(amount)", cmp: (c) => c };

test("kinds and tabs follow the spec: categorical General/Wildcard/Condition/Top, number Range/At least/At most/Special", () => {
  assert.equal(kindOf("text"), "categorical"); assert.equal(kindOf("boolean"), "categorical"); assert.equal(kindOf("numeric"), "numeric"); assert.equal(kindOf("temporal"), "temporal");
  assert.deepEqual(tabsFor("text").map((t) => t[1]), ["General", "Wildcard", "Condition", "Top"]);
  assert.deepEqual(tabsFor("text", { calc: true }).map((t) => t[1]), ["General", "Wildcard"]);
  assert.deepEqual(tabsFor("numeric").map((t) => t[1]), ["Range of values", "At least", "At most", "Special"]);
  assert.deepEqual(tabsFor("temporal").map((t) => t[0]), ["range", "atleast", "atmost", "special"]);
});

test("a group is the filters on one field; an excluded mark is a group of its own", () => {
  const a = F({ op: "in", values: ["EU"] }), b = F({ op: "contains", value: "x" }), c = F({ column: "sku", op: "in", values: [] }), m = { op: "notmark", marks: [] };
  assert.deepEqual(groupOf([a, c, b, m], a), [a, b]);
  assert.deepEqual(groupsOf([a, c, b, m]), [[a, b], [c], [m]]);
  assert.notEqual(groupOf([F({ calc: "c1", column: "Net" })], F({ calc: "c2", column: "Net" })).length, 1);
});

test("classify: one filter per part owns it; a second claimant, a text between, a null test and a date relative are unowned", () => {
  const g1 = F({ op: "in", values: ["EU"] }), g2 = F({ op: "notin", values: ["US"] }), r = F({ op: "between", values: ["a", "b"] }), n = F({ op: "isnull" }), w = F({ op: "startsWith", value: "A" });
  const c = classify([g1, g2, r, n, w], "text");
  assert.equal(c.slots.general, g1); assert.equal(c.slots.wildcard, w);
  assert.deepEqual(c.unowned, [g2, r, n]);
});

test("classify (number): the first of between / >= / <= / null test is the main one; empty = is a placeholder; > and = with a value are unowned", () => {
  const ph = F({ op: "=", value: "" }, num), ge = F({ op: ">=", value: "5" }, num), le = F({ op: "<=", value: "9" }, num), gt = F({ op: ">", value: "1" }, num), eq = F({ op: "=", value: "3" }, num);
  const c = classify([ph, ge, le, gt, eq], "numeric");
  assert.equal(c.slots.main, ge); assert.deepEqual(c.placeholders, [ph]); assert.deepEqual(c.unowned, [le, gt, eq]);
});

test("round trip: group → draft → apply changes nothing (identity and every key kept)", () => {
  const g = F({ op: "notin", values: ["US"], card: { mode: "multi-list" } }), w = F({ op: "endsWith", value: "ia" }), c = F({ op: "condition", cmp: ">=", value: "100", topBy: by }), t = F({ op: "top", value: "3", bottom: true, topBy: by });
  const list = [g, w, c, t], before = JSON.parse(JSON.stringify(list)), objs = [...list];
  const d = draftOf(list, "text");
  assert.equal(d.general.exclude, true); assert.deepEqual(d.general.values, ["US"]); assert.equal(d.top.bottom, true);
  const r = applyDraft(list, list.slice(), d, field);
  assert.deepEqual(r, { added: [], removed: [] });
  assert.deepEqual(list, before);
  list.forEach((f, i) => assert.equal(f, objs[i]));
});

test("apply (categorical): parts are rewritten in place, a new one is pushed, one turned off goes; the unowned stay", () => {
  const g = F({ op: "in", values: ["EU"], card: { mode: "multi-list" } }), un = F({ op: "isnull" }), other = F({ column: "sku", op: "in", values: ["a"] });
  const list = [g, un, other], d = draftOf([g, un], "text");
  d.general.values = ["EU", "US"]; d.general.exclude = true; d.wildcard = { op: "contains", value: " ea " };
  const r = applyDraft(list, [g, un], d, field);
  assert.equal(list[0], g); assert.deepEqual(g, F({ op: "notin", values: ["EU", "US"], card: { mode: "multi-list" } }));
  assert.equal(r.added.length, 1); assert.deepEqual(r.added[0], F({ op: "contains", value: "ea" }));
  assert.deepEqual(list, [g, un, other, r.added[0]]);
  d.wildcard.value = "";
  const r2 = applyDraft(list, [g, un, r.added[0]], d, field);
  assert.deepEqual(r2.removed, [r.added[0]]); assert.deepEqual(list, [g, un, other]);
});

test("apply: a single = becomes a list, and a stale value goes", () => {
  const g = F({ op: "=", value: "EU" }), list = [g], d = draftOf(list, "text");
  assert.deepEqual(d.general.values, ["EU"]);
  d.general.values = ["EU", "US"];
  applyDraft(list, [g], d, field);
  assert.deepEqual(g, F({ op: "in", values: ["EU", "US"] }));
});

test("apply: Use all (or nothing ticked) turns General off; everything off on a field that had a filter keeps one empty filter, on a new field makes none", () => {
  const g = F({ op: "in", values: ["EU"] }), w = F({ op: "contains", value: "a" }), list = [g, w], d = draftOf(list, "text");
  d.general.source = "all"; d.wildcard.value = "";
  applyDraft(list, [g, w], d, field);
  assert.deepEqual(list, [g]); assert.deepEqual(g, F({ op: "in", values: [] }));
  const fresh = [];
  assert.deepEqual(applyDraft(fresh, [], emptyDraft("text"), field), { added: [], removed: [] });
  assert.deepEqual(fresh, []);
});

test("apply: Condition and Top get the default measure when none was set, and a calculation gets neither", () => {
  const list = [], d = emptyDraft("text");
  d.top.n = "5"; d.condition.value = "10";
  applyDraft(list, [], d, field, { topBy: by });
  assert.deepEqual(list.map((f) => [f.op, f.value, f.topBy.column]), [["condition", "10", "amount"], ["top", "5", "amount"]]);
  const calc = [], dc = emptyDraft("text", { calc: true }); dc.top.n = "5";
  applyDraft(calc, [], dc, { ...field, calc: "c1" }, { topBy: by });
  assert.deepEqual(calc, []);
});

test("apply (number): the active tab only; switching tab rewrites the same filter; Special all values removes the test", () => {
  const ge = F({ op: ">=", value: "5", card: { mode: "range" } }, num), list = [ge], d = draftOf(list, "numeric");
  assert.equal(d.tab, "atleast"); assert.equal(d.atleast, "5");
  d.tab = "range"; d.min = "1"; d.max = "9"; d.atleast = "77";
  applyDraft(list, [ge], d, num);
  assert.equal(list[0], ge); assert.deepEqual(ge, F({ op: "between", values: ["1", "9"], card: { mode: "range" } }, num));
  d.tab = "special"; d.special = "isnull";
  applyDraft(list, [ge], d, num);
  assert.deepEqual(ge, F({ op: "isnull", card: { mode: "range" } }, num));
  d.special = "all";
  applyDraft(list, [ge], d, num);
  assert.deepEqual(ge, F({ op: "=", value: "", card: { mode: "range" } }, num)); // the card stays, restricting nothing
});

test("apply (number): an empty = is the main filter and is rewritten in place (its card stays); a second empty one is removed; the unowned > stays", () => {
  const ph = F({ op: "=", value: "", card: { mode: "range" } }, num), ph2 = F({ op: "in", values: [] }, num), gt = F({ op: ">", value: "1" }, num), list = [ph, ph2, gt], d = draftOf(list, "numeric");
  assert.equal(d.tab, "range");
  d.tab = "atmost"; d.atmost = "40";
  const r = applyDraft(list, [ph, ph2, gt], d, num);
  assert.deepEqual(list, [ph, gt]); assert.deepEqual(ph, F({ op: "<=", value: "40", card: { mode: "range" } }, num)); assert.deepEqual(r.removed, [ph2]); assert.equal(r.added.length, 0);
});

test("removing an unowned filter is only done when asked", () => {
  const g = F({ op: "in", values: ["EU"] }), un = F({ op: "between", values: ["a", "b"] }), list = [g, un], d = draftOf(list, "text");
  applyDraft(list, [g, un], d, field);
  assert.equal(list.length, 2);
  applyDraft(list, [g, un], d, field, {}, [un]);
  assert.deepEqual(list, [g]);
});

test("problems: a bad number, a ranking part with no measure, Top N out of range and a too-long list are named", () => {
  const d = emptyDraft("text");
  d.condition.value = "abc"; d.top.n = "0";
  const p = problems(d, field, { topBy: by });
  assert.match(p.condition, /not a number/); assert.match(p.top, /1–1000/);
  d.condition.value = "5"; d.top.n = "5";
  assert.deepEqual(problems(d, field, {}), { condition: "Add a measure to the view to rank by.", top: "Add a measure to the view to rank by." });
  assert.deepEqual(problems(d, field, { topBy: by }), {});
  const big = emptyDraft("text"); big.general.values = Array.from({ length: 501 }, (_, i) => String(i));
  assert.match(problems(big, field).general, /at most 500/);
  const n = emptyDraft("numeric"); n.min = "1"; n.max = "";
  assert.match(problems(n, num).main, /both/i);
  n.max = "x"; assert.match(problems(n, num).main, /not a number/);
  n.max = "9"; assert.deepEqual(problems(n, num), {});
});

test("netChange counts what Apply would add or take away, without touching the list", () => {
  const g = F({ op: "in", values: ["EU"] }), group = [g], d = draftOf(group, "text");
  d.wildcard.value = "a"; d.top.n = "3";
  assert.equal(netChange(group, d, field, { topBy: by }), 2);
  assert.deepEqual(g, F({ op: "in", values: ["EU"] }));
  d.general.values = []; d.wildcard.value = ""; d.top.n = "";
  assert.equal(netChange(group, d, field, { topBy: by }), 0); // the one empty filter stays
});

test("custom list: one per line, trimmed, no blanks or repeats", () => {
  assert.deepEqual(parseCustomList(" EU \r\n\nUS\nEU\n  \nAsia, Pacific"), ["EU", "US", "Asia, Pacific"]);
});

test("summary: defaults All / All / None / None; each part fills its own row", () => {
  assert.deepEqual(summaryRows(emptyDraft("text"), words), [["Field", "region"], ["Selection", "All"], ["Wildcard", "All"], ["Condition", "None"], ["Limit", "None"]]);
  const d = emptyDraft("text");
  d.general.values = ["EU", "US"]; d.general.exclude = true; d.wildcard = { op: "startsWith", value: "A" }; d.condition = { cmp: ">=", value: "5", topBy: null }; d.top = { n: "3", bottom: true, topBy: null };
  assert.deepEqual(summaryRows(d, words).map((r) => r[1]), ["region", "All except 2 values", 'starts with "A"', "sum(amount) >= 5", "Bottom 3 by sum(amount)"]);
  d.general.exclude = false; d.general.values = ["EU"]; d.general.source = "all";
  assert.equal(summaryRows(d, words)[1][1], "All"); // Use all: the ticks are ignored
});
