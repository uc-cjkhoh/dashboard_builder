// Browser checks for the Filters flyout's member checklists (D187): ticked = in the view; Keep ticks its values, Exclude ticks all but its own, a tick edits the filter,
// and the Selected mark reads as checklists too. (Set-up copied from labels-ui.mjs.): the real dev app (APP_URL, default http://localhost:5203)
// in headless Chromium, driven over the DevTools protocol (tests/live/cdp.mjs), every /api/* call answered by a mock — the mock
// "server" even evaluates the calculation tree it is sent, so a group field's categories come from the tree the client built.
// Run:  node tests/live/filter-members-ui.mjs   (start the app first: cd src/DashboardBuilder && dotnet run --no-launch-profile --urls http://localhost:5203)
// Env: APP_URL, SHOTS_DIR (screenshot folder), CDP_PORT, CHROME_BIN.
import { launch } from './cdp.mjs';
import { CALC_NAMES, PAGE_CHIP } from './model.mjs';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.APP_URL ?? 'http://localhost:5203';
const SHOTS = process.env.SHOTS_DIR ?? join(tmpdir(), 'filter-members-ui-shots');
mkdirSync(SHOTS, { recursive: true });

// ---- the mocked server ------------------------------------------------------------------------------------
const COLUMNS = { orders: [['amount', 'Float64', 'numeric'], ['region', 'String', 'text'], ['sku', 'String', 'text'], ['placed', 'DateTime', 'temporal'], ['qty', 'Int32', 'numeric'], ['active', 'Bool', 'boolean']] };
const REGIONS = ['APAC', 'EU', 'US', 'constructor']; // "constructor": a member that is also an Object.prototype name
const SKUS = Array.from({ length: 60 }, (_, i) => `sku-${String(i).padStart(2, '0')}`);
const queries = [];
// Evaluate the wire tree the way the server's CASE would, for one region value.
const evalNode = (n, region) => {
  switch (n.k) {
    case 'field': return region;
    case 'str': return n.v;
    case 'cmp': return evalNode(n.l, region) === evalNode(n.r, region);
    case 'logic': return n.op === 'or' ? evalNode(n.l, region) || evalNode(n.r, region) : evalNode(n.l, region) && evalNode(n.r, region);
    case 'case': { for (const w of n.whens) if (evalNode(w.c, region) === true) return evalNode(w.t, region); return n.else ? evalNode(n.else, region) : null; }
    default: throw new Error(`mock cannot evaluate ${n.k}`);
  }
};
function answer({ method, path, body }) {
  if (path === '/api/connection' && method === 'GET') return { json: { connected: false } };
  if (path === '/api/connection') return { json: { connected: true, host: 'mock-ch', port: 8443, user: 'default', secure: true, allowInvalidCert: false } };
  if (path === '/api/databases') return { json: ['shop'] };
  if (path === '/api/databases/shop/tables') return { json: ['orders'] };
  if (path === '/api/databases/shop/tables/orders/columns') return { json: COLUMNS.orders.map(([name, type, category]) => ({ name, type, category })) };
  if (/\/columns\/region\/distinct/.test(path)) return { json: [...REGIONS, null] };
  if (/\/columns\/qty\/distinct/.test(path)) return { json: ['1', '2', '3', '10'] };
  if (/\/columns\/active\/distinct/.test(path)) return { json: ['False', 'True'] }; // the server's .NET text; a true/false group must not use it
  if (/\/columns\/sku\/distinct/.test(path)) return { json: SKUS };
  if (path === '/api/query') {
    queries.push(body);
    const dims = [...(body.rowDimensions ?? []), ...(body.columnDimensions ?? [])];
    const d = dims[0];
    const keyOf = (region) => (d?.calc ? evalNode(d.calc, region) : region);
    const groups = new Map(); // key -> sum of the regions' values
    REGIONS.forEach((r, i) => { const k = keyOf(r); groups.set(k, (groups.get(k) ?? 0) + 10 * (i + 1)); });
    const rows = dims.length ? [...groups].map(([k, v]) => ({ keys: dims.map(() => k), values: (body.measures ?? []).map(() => v) })) : [{ keys: [], values: (body.measures ?? []).map(() => 1) }];
    return { json: { rowDimensions: (body.rowDimensions ?? []).map((x) => x.column), columnDimensions: (body.columnDimensions ?? []).map((x) => x.column),
      measures: (body.measures ?? []).map((_, i) => `v${i}`), rows, truncated: false } };
  }
  return null;
}

let failed = 0, passed = 0;
async function check(name, fn) { try { await fn(); console.log(`ok ${name}`); passed++; } catch (e) { console.log(`FAIL ${name}: ${e.message}`); failed++; } }
const must = (c, m) => { if (!c) throw new Error(m); };
const J = JSON.stringify;

let b = null;
try {
  b = await launch({ port: process.env.CDP_PORT ? Number(process.env.CDP_PORT) : undefined });
  await b.mock(answer);
  const ev = (s) => b.evaluate(s);
  const waitFor = (s, label, timeout) => b.waitFor(s, { label, timeout });
  const settle = async (quiet = 250) => { let n = -1; for (let i = 0; i < 60 && n !== queries.length; i++) { n = queries.length; await b.sleep(quiet); } };
  const last = () => queries[queries.length - 1];
  const store = (code) => ev(`(async () => { const st = await import('/features/Core/store.js'); const d = st.activeWorksheet(); ${code}; return true; })()`);
  const setSheet = (code) => store(`const s = d.sheet; const f = (c, category, extra = {}) => ({ db: 'shop', table: 'orders', column: c, category, ...extra }); ${code}; st.updateSheet(d.id, s)`);
  const chartHost = `document.querySelector('#ws-chart .ws-chart-canvas')`;
  const instOf = `window.echarts.getInstanceByDom(${chartHost})`;
  const option = (expr) => ev(`(() => { const o = ${instOf}.getOption(); return JSON.stringify(${expr}); })()`).then(JSON.parse);
  const clickBar = async (cat) => {
    const p = await ev(`(() => { const i = ${instOf}; const horiz = i.getOption().yAxis[0].type === 'category'; const [x, y] = i.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, horiz ? [5, ${J(cat)}] : [${J(cat)}, 5]); const r = ${chartHost}.getBoundingClientRect(); return [r.left + x, r.top + y]; })()`);
    await b.click(p[0], p[1]);
  };
  const fieldMenu = async (name, item) => {
    await ev(`(() => { const c = [...document.querySelectorAll('#ws-fields .ws-field')].find((x) => x.querySelector('.ws-field__name')?.textContent === ${J(name)}); c.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 })); return true; })()`);
    await ev(`(() => { const c = [...document.querySelectorAll('#ws-fields .ws-field')].find((x) => x.querySelector('.ws-field__name')?.textContent === ${J(name)}); [...document.querySelectorAll('.ctx-menu .menu__item')].find((x) => x.textContent.trim().startsWith(${J(item)})).click(); return true; })()`);
  };
  const dlgBtn = (sel, text) => `[...document.querySelector(${J(sel)}).querySelectorAll('.dialog__foot button')].find((x) => x.textContent === ${J(text)})`;
  // Cancel on an EDITED group dialog asks once before it drops the draft.
  const discardGroup = async () => {
    await ev(`${dlgBtn('dialog.grp-dialog', 'Cancel')}.click()`);
    for (const label of ['Discard']) {
      const btn = `[...document.querySelectorAll('dialog.dialog--sm[open] button')].find((x) => x.textContent === ${J(label)})`;
      await waitFor(`!!${btn}`, `"${label}" confirm`);
      await ev(`${btn}.click()`);
    }
  };
  const typeInto = async (selector, text) => {
    await ev(`(() => { const e = document.querySelector(${J(selector)}); e.focus(); e.select(); return true; })()`);
    await b.key('Delete', { vk: 46 });
    await b.type(text);
  };
  const stripText = (sel) => ev(`document.querySelector(${J(sel)})?.textContent ?? ''`);

  // ---- setup ----
  await b.goto(APP + '/');
  await waitFor(`!!document.getElementById('conn-connect')`, 'app loaded');
  await ev(`(() => { document.getElementById('conn-host').value = 'mock-ch'; document.getElementById('conn-password').value = 'x'; document.getElementById('conn-connect').click(); return true; })()`);
  await waitFor(`document.querySelectorAll('.db-row[data-db]').length > 0`, 'databases listed');
  await ev(`(() => { for (const r of document.querySelectorAll('.db-row[data-db]')) if ((r.dataset.db === 'shop') !== (r.getAttribute('aria-expanded') === 'true')) r.click(); return true; })()`);
  await waitFor(`document.querySelectorAll('.table-chip').length === 1`, 'tables');
  await ev(`document.dispatchEvent(new CustomEvent('table:add', { detail: { db: 'shop', table: 'orders' } }))`);
  await waitFor(`document.querySelectorAll('.entity').length === 1 && [...document.querySelectorAll('.entity__status')].every((s) => s.hidden)`, 'orders loaded');
  await ev(`document.querySelector('.tab-add').click(); document.querySelector('[data-new-tab=worksheet]').click()`);
  await waitFor(`!document.getElementById('worksheet-view').hidden`, 'worksheet open');
  await waitFor(`document.querySelectorAll('#ws-fields .ws-field').length >= 4`, 'fields');
  const base = `s.chartType = 'bar'; s.columns = [f('region', 'text')]; s.rows = [f('amount', 'numeric', { agg: 'sum' })]; s.selection = null; s.drill = null; s.pages = null; s.filters = []; s.color = []; s.tooltipText = null;`;
  await setSheet(base);
  await waitFor(`!!${chartHost}`, 'bar drawn');
  await settle();


  const openFilters = async () => { if (!(await ev(`!!document.querySelector('#ws-toolfly .ws-fcard')`))) await ev(`document.querySelector('.ws-tool[data-tool="filters"]').click()`); await waitFor(`document.querySelectorAll('#ws-toolfly .ws-fcard__item').length > 0`, 'flyout checklist'); };
  const items = () => ev(`[...document.querySelectorAll('#ws-toolfly .ws-fcard__item')].map((r) => [r.textContent.trim(), r.querySelector('input').checked, r.querySelector('input').disabled])`);
  const heads = () => ev(`[...document.querySelectorAll('#ws-toolfly .ws-fcard__head')].map((h) => h.textContent.replace(/\s+/g, ' ').trim())`);
  const untick = (i) => ev(`document.querySelectorAll('#ws-toolfly .ws-fcard__item input')[${i}].click()`);
  const mark = (action) => `s.selection = { db: 'shop', table: 'orders', column: 'region', value: 'EU', label: 'region = EU', action: ${J(action)}, hidden: true, marks: [{ db: 'shop', table: 'orders', column: 'region', name: 'orders.region', value: 'EU', text: 'EU', kind: 'text' }], at: null }`;

  await check('Keep (`in`) ticks its own values; ticking another adds it', async () => {
    await setSheet(`s.filters = [f('region', 'text', { op: 'in', values: ['EU'] })]`);
    await openFilters();
    must(J(await items()) === J([['APAC', false, false], ['EU', true, false], ['US', false, false], ['constructor', false, false], ['—', false, false]]), J(await items()));
    await untick(2); await settle();
    must(J(last().filters.map((x) => [x.op, x.values])) === J([['in', ['EU', 'US']]]), J(last().filters));
  });

  await check('Exclude (`notin`) ticks every member except its own; the head says Exclude; unticking excludes another; the empty member stays ticked and disabled', async () => {
    await setSheet(`s.filters = [f('region', 'text', { op: 'notin', values: ['APAC'] })]`);
    await openFilters();
    must(J(await items()) === J([['APAC', false, false], ['EU', true, false], ['US', true, false], ['constructor', true, false], ['—', true, true]]), J(await items()));
    must((await heads())[0].includes('Exclude'), J(await heads()));
    await untick(1); await settle();
    must(J(last().filters.map((x) => [x.op, x.values])) === J([['notin', ['APAC', 'EU']]]), J(last().filters));
    await openFilters(); await untick(0); await settle(); // ticking APAC again brings it back
    must(J(last().filters.map((x) => [x.op, x.values])) === J([['notin', ['EU']]]), J(last().filters));
  });

  await check('a single `!=` / `=` on a text field reads as a checklist and a tick turns it into the list', async () => {
    await setSheet(`s.filters = [f('region', 'text', { op: '!=', value: 'EU' })]`);
    await openFilters();
    must(J((await items()).map((r) => r[1])) === J([true, false, true, true, true]), J(await items()));
    await untick(2); await settle();
    must(J(last().filters.map((x) => [x.op, x.values])) === J([['notin', ['EU', 'US']]]), J(last().filters));
    await setSheet(`s.filters = [f('region', 'text', { op: '=', value: 'US' })]`);
    await openFilters();
    must(J((await items()).map((r) => r[1])) === J([false, false, true, false, false]), J(await items()));
    await setSheet(`s.filters = [f('region', 'text', { op: '=', value: '' })]`);
    await waitFor(`!document.querySelector('#ws-toolfly .ws-fcard__item') && !!document.querySelector('#ws-toolfly .ws-fcard input')`, 'a blank `=` keeps its text box');
  });

  await check('the Selected mark: Keep only ticks the kept value; a tick makes it an ordinary `in` filter and the mark goes', async () => {
    await setSheet(`s.filters = []; ${mark('keep')}`);
    await openFilters();
    must(J((await items()).map((r) => r[1])) === J([false, true, false, false, false]), J(await items()));
    must((await heads())[0].includes('Selected mark'), J(await heads()));
    await untick(2); await settle();
    const st = JSON.parse(await ev(`import('/features/Core/store.js').then((m) => JSON.stringify({ f: m.activeWorksheet().sheet.filters, sel: m.activeWorksheet().sheet.selection }))`)); // read the sheet: an identical query from an earlier check is served from the cache
    must(J(st.f.map((x) => [x.column, x.op, x.values])) === J([['region', 'in', ['EU', 'US']]]) && st.sel === null, J(st));
    must(await ev(`!document.querySelector('.ws-select--card') && !document.querySelector('#ws-toolfly .ws-pill--mark')`), 'the selection is still there');
  });

  await check('the Selected mark: Exclude ticks everything but the excluded value; unticking another makes a `notin`', async () => {
    await setSheet(`s.filters = []; ${mark('exclude')}`);
    await openFilters();
    must(J((await items()).map((r) => r[1])) === J([true, false, true, true, true]), J(await items()));
    await untick(0); await settle();
    must(J(last().filters.map((x) => [x.column, x.op, x.values])) === J([['region', 'notin', ['EU', 'APAC']]]), J(last().filters));
  });

  await check('a several-key Exclude stays one line of text (no checklist)', async () => {
    await setSheet(`s.filters = []; s.selection = { db: 'shop', table: 'orders', column: 'region', value: 'EU', label: 'x', action: 'exclude', hidden: true, marks: [{ db: 'shop', table: 'orders', column: 'region', name: 'orders.region', value: 'EU', text: 'EU', kind: 'text' }, { db: 'shop', table: 'orders', column: 'sku', name: 'orders.sku', value: 'sku-01', text: 'sku-01', kind: 'text' }], at: null }`);
    if (!(await ev(`!!document.querySelector('#ws-toolfly .ws-pill')`))) await ev(`document.querySelector('.ws-tool[data-tool="filters"]').click()`);
    await waitFor(`!!document.querySelector('#ws-toolfly .ws-pill--mark')`, 'the Selected mark pill');
    must(await ev(`!document.querySelector('#ws-toolfly .ws-fcard__item')`), 'a checklist appeared for a several-key Exclude');
  });

  if (b.consoleErrors.length) console.log('page exceptions:\n  ' + b.consoleErrors.join('\n  '));
} catch (e) {
  console.log(`FAIL harness: ${e.stack}`); failed++;
} finally {
  if (b) await b.close();
}
console.log(`\n${passed} ok, ${failed} failed`);
process.exit(failed ? 1 : 0);
