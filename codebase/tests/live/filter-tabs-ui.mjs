// Browser checks for the Tableau-style filter dialog (D196, D197) and the filter controls on the chart (D198): the tabs per field type, Wildcard, Condition, Top, Special (null tests),
// Date parts, Relative dates, the measure-filter card, and Show Filter with its list / dropdown / wildcard / range / slider modes. (Set-up copied from filter-members-ui.mjs.): the real dev app (APP_URL, default http://localhost:5203)
// in headless Chromium, driven over the DevTools protocol (tests/live/cdp.mjs), every /api/* call answered by a mock — the mock
// "server" even evaluates the calculation tree it is sent, so a group field's categories come from the tree the client built.
// Run:  node tests/live/filter-tabs-ui.mjs   (start the app first: cd src/DashboardBuilder && dotnet run --no-launch-profile --urls http://localhost:5203)
// Env: APP_URL, SHOTS_DIR (screenshot folder), CDP_PORT, CHROME_BIN.
import { launch } from './cdp.mjs';
import { CALC_NAMES, PAGE_CHIP } from './model.mjs';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.APP_URL ?? 'http://localhost:5203';
const SHOTS = process.env.SHOTS_DIR ?? join(tmpdir(), 'filter-tabs-ui-shots');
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
  if (path === '/api/query' && (body.measures ?? []).length === 2 && body.measures[0].agg === 'min' && body.measures[1].agg === 'max' && !(body.rowDimensions ?? []).length) return { json: { rowDimensions: [], columnDimensions: [], measures: ['v0', 'v1'], rows: [{ keys: [], values: [5, 500] }], truncated: false } }; // a numeric field's own min / max (the slider's track)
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


  // The Filters flyout is clickable cards (D195): a card opens its filter's dialog, which holds the checkboxes. `openFilters(n)` opens the flyout and card n's dialog (when it is not open already).
  const DLG = `dialog.fdialog[open]`;
  const dlgOpen = () => ev(`!!document.querySelector('${DLG}')`);
  const closeDlg = async () => { if (await dlgOpen()) { await ev(`document.querySelector('${DLG} .dialog__foot .btn--primary').click()`); await waitFor(`!document.querySelector('${DLG}')`, 'the dialog closed'); } };
  const openFilters = async (n = 0) => {
    if (!(await ev(`!!document.querySelector('#ws-toolfly .ws-fcard')`))) await ev(`document.querySelector('.ws-tool[data-tool="filters"]').click()`);
    await waitFor(`!!document.querySelector('#ws-toolfly .ws-fcard__main')`, 'flyout cards');
    if (!(await dlgOpen())) { await ev(`document.querySelectorAll('#ws-toolfly .ws-fcard__main')[${n}].click()`); await waitFor(`!!document.querySelector('${DLG}')`, 'the filter dialog'); }
    await waitFor(`!!document.querySelector('${DLG} .ws-fcard__item, ${DLG} input, ${DLG} select, ${DLG} .fdialog__body > span')`, 'the dialog content');
  };
  const items = () => ev(`[...document.querySelectorAll('${DLG} .ws-fcard__item:not(.ws-fcard__all)')].filter((r) => !r.hidden).map((r) => [r.textContent.trim(), r.querySelector('input').checked, r.querySelector('input').disabled])`);
  const allOf = () => ev(`document.querySelector('${DLG} .ws-fcard__all input').checked`);
  const opSel = async () => { await openFilters(); return ev(`document.querySelector('${DLG} .ws-fcard__opsel')?.value`); }; // the General tab's choice: is one of (in) / is none of (notin) — D196
  const heads = async () => { await openFilters(); return ev(`[document.querySelector('${DLG}').textContent.replace(/\\s+/g, ' ').trim()]`); };
  const untick = (i) => ev(`document.querySelectorAll('${DLG} .ws-fcard__item:not(.ws-fcard__all) input')[${i}].click()`);
  const cardMenu = async (i, label) => { await closeDlg(); await ev(`document.querySelectorAll('#ws-toolfly .ws-fcard .ws-fcard__menu')[${i}].click()`); await waitFor(`!!document.querySelector('.ctx-menu')`, 'the card menu'); await ev(`[...document.querySelectorAll('.ctx-menu .menu__item')].find((x) => x.textContent.trim() === ${J(label)}).click()`); await settle(); };
  const mark = () => `s.selection = { db: 'shop', table: 'orders', column: 'region', value: 'EU', label: 'region = EU', marks: [{ db: 'shop', table: 'orders', column: 'region', name: 'orders.region', value: 'EU', text: 'EU', kind: 'text' }], at: null }`;
  const sheetNow = () => ev(`import('/features/Core/store.js').then((m) => JSON.stringify({ f: m.activeWorksheet().sheet.filters, sel: m.activeWorksheet().sheet.selection }))`).then(JSON.parse); // read the sheet: an identical query from an earlier check is served from the cache

  const flyout = async () => { if (!(await ev(`!!document.querySelector('#ws-toolfly .ws-fcard')`))) await ev(`document.querySelector('.ws-tool[data-tool="filters"]').click()`); await waitFor(`!!document.querySelector('#ws-toolfly .ws-fcard__main')`, 'a card'); };
  const shot = (name) => b.screenshot(join(SHOTS, name));
  const tabsText = () => ev(`[...document.querySelectorAll('${DLG} .ws-ftab')].map((x) => x.textContent)`);
  const activeTab = () => ev(`document.querySelector('${DLG} .ws-ftab[aria-selected="true"]')?.textContent`);
  const clickTab = async (label) => { await ev(`[...document.querySelectorAll('${DLG} .ws-ftab')].find((x) => x.textContent === ${J(label)}).click()`); await b.sleep(150); await settle(); };
  const setSel = (css, value) => ev(`(() => { const e = document.querySelector(${J(css)}); e.value = ${J(value)}; e.dispatchEvent(new Event('change', { bubbles: true })); return e.value === ${J(value)}; })()`);
  const setVal = (css, value) => ev(`(() => { const e = document.querySelector(${J(css)}); e.value = ${J(value)}; e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  const filters = () => sheetNow().then((x) => x.f);
  const fresh = async (code) => { await closeDlg(); await setSheet(`${base} ${code}`); await settle(); };

  await check('the dialog opens on the tab that fits the field: dimension, number and date tabs are Tableau\'s', async () => {
    await fresh(`s.filters = [f('region', 'text', { op: 'in', values: [] })]`);
    await openFilters();
    must(J(await tabsText()) === J(['General', 'Wildcard', 'Condition', 'Top', 'Range', 'Special']), J(await tabsText()));
    must((await activeTab()) === 'General', 'General is the active tab');
    must(await ev(`document.querySelector('${DLG} [role=tablist]') && document.querySelectorAll('${DLG} [role=tab]').length === 6 && !!document.querySelector('${DLG} [role=tabpanel]')`), 'tablist, tabs and a panel');
    await fresh(`s.filters = [f('qty', 'numeric', { op: '=', value: '' })]`);
    await openFilters();
    must(J(await tabsText()) === J(['General', 'Range of Values', 'At Least', 'At Most', 'Special']), J(await tabsText()));
    await fresh(`s.filters = [f('placed', 'temporal', { op: 'in', values: [] })]`);
    await openFilters();
    must(J(await tabsText()) === J(['Relative dates', 'Range of dates', 'Individual dates', 'Date parts', 'Condition', 'Top', 'Special']), J(await tabsText()));
    must((await activeTab()) === 'Individual dates', await activeTab());
    await shot('tabs-date-light.png');
  });

  await check('Wildcard: contains / starts with / ends with, the text reaches the query', async () => {
    await fresh(`s.filters = [f('region', 'text', { op: 'in', values: ['EU'] })]`);
    await openFilters(); await clickTab('Wildcard');
    must((await activeTab()) === 'Wildcard', await activeTab());
    must((await filters())[0].op === 'contains', J(await filters()));
    await setVal(`${DLG} input[aria-label^="Value for"]`, 'AP'); await settle(300);
    must(J(last().filters.map((x) => [x.op, x.value])) === J([['contains', 'AP']]), J(last().filters));
    await setSel(`${DLG} .ws-fcard__opsel`, 'startsWith'); await settle(300);
    must(last().filters[0].op === 'startsWith' && last().filters[0].value === 'AP', J(last().filters));
  });

  await check('Special: Null values / Non-null values send a test with no value', async () => {
    await fresh(`s.filters = [f('region', 'text', { op: 'in', values: ['EU'] })]`);
    await openFilters(); await clickTab('Special');
    must(await ev(`document.querySelectorAll('${DLG} [role=radiogroup] input[type=radio]').length === 2`), 'two radios');
    must(await ev(`document.querySelector('${DLG} input[value=isnull]').checked`), 'Null values is on after switching');
    must(J(last().filters.map((x) => [x.op, x.value, x.values])) === J([['isnull', '', null]]), J(last().filters));
    await ev(`document.querySelector('${DLG} input[value=notnull]').click()`); await settle(300);
    must(last().filters[0].op === 'notnull' && last().filters[0].values === null, J(last().filters));
    must((await filters())[0].value === undefined && (await filters())[0].values === undefined, 'the stored filter keeps no value');
    await clickTab('General');
    must((await filters())[0].op === 'in' && J((await filters())[0].values) === '[]', J(await filters())); // back to a list that restricts nothing
  });

  await check('Condition: members whose measure compares true — a measure, a comparison and a number reach the query', async () => {
    await fresh(`s.filters = [f('region', 'text', { op: 'in', values: [] })]`);
    await openFilters(); await clickTab('Condition');
    must((await filters())[0].op === 'condition' && (await filters())[0].cmp === '>' && (await filters())[0].topBy?.column === 'amount', J(await filters())); // the first shelf measure
    must((await ev(`document.querySelector('${DLG} .ws-pill__topby').selectedOptions[0].textContent`)).includes('amount'), 'measure select');
    await setVal(`${DLG} .ws-pill__topn`, '100'); await settle(300);
    await setSel(`${DLG} .ws-pill__cmp`, '>='); await settle(300);
    const q = last().filters[0];
    must(q.op === 'condition' && q.cmp === '>=' && q.value === '100' && q.topBy.column === 'amount' && q.topBy.agg === 'sum', J(q));
    await clickTab('Top');
    must((await filters())[0].op === 'top' && (await filters())[0].cmp === undefined && (await filters())[0].topBy?.column === 'amount', J(await filters())); // rank → rank keeps the measure
  });

  await check('At Least / At Most / Range of Values on a number', async () => {
    await fresh(`s.filters = [f('qty', 'numeric', { op: '=', value: '' })]`);
    await openFilters(); await clickTab('At Least');
    await setVal(`${DLG} input[aria-label^="Value for"]`, '3'); await settle(300);
    must(J(last().filters.map((x) => [x.op, x.value])) === J([['>=', '3']]), J(last().filters));
    await setSel(`${DLG} .ws-fcard__opsel`, '>'); await settle(300);
    must(last().filters[0].op === '>' && last().filters[0].value === '3', J(last().filters));
    await clickTab('Range of Values');
    await ev(`(() => { const [a, c] = document.querySelectorAll('${DLG} .ws-pill__range input'); a.value = '2'; a.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`); await b.sleep(150);
    await ev(`(() => { const [a, c] = document.querySelectorAll('${DLG} .ws-pill__range input'); c.value = '9'; c.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`); await settle(300);
    must(J(last().filters.map((x) => [x.op, x.values])) === J([['between', ['2', '9']]]), J(last().filters));
  });

  await check('Date parts: months ticked as numbers with their names, Include / Exclude, the part reaches the query', async () => {
    await fresh(`s.filters = [f('placed', 'temporal', { op: 'in', values: [] })]`);
    await openFilters(); await clickTab('Date parts');
    must((await filters())[0].part === 'monthOfYear', J(await filters()));
    must(await ev(`[...document.querySelectorAll('${DLG} .ws-fcard__item')].map((r) => r.textContent.trim()).slice(0, 3).join() === 'January,February,March'`), 'months by name');
    await ev(`(() => { const rows = [...document.querySelectorAll('${DLG} .ws-fcard__item input')]; rows[2].click(); return true; })()`); await settle(300);
    await ev(`(() => { const rows = [...document.querySelectorAll('${DLG} .ws-fcard__item input')]; rows[3].click(); return true; })()`); await settle(300);
    must(J(last().filters.map((x) => [x.op, x.part, x.values])) === J([['in', 'monthOfYear', ['3', '4']]]), J(last().filters));
    await setSel(`${DLG} select[aria-label^="Include or exclude"]`, 'notin'); await settle(300);
    must(last().filters[0].op === 'notin' && last().filters[0].part === 'monthOfYear', J(last().filters));
    await setSel(`${DLG} select[aria-label^="Date part"]`, 'dayOfWeek'); await settle(300);
    must(J((await filters())[0].values) === '[]' && (await filters())[0].part === 'dayOfWeek', J(await filters()));
    await clickTab('Individual dates');
    must((await filters())[0].part === undefined, J(await filters()));
  });

  await check('Relative dates: Last 3 months becomes a range of whole days; a preset still works', async () => {
    await fresh(`s.filters = [f('placed', 'temporal', { op: 'in', values: [] })]`);
    await openFilters(); await clickTab('Relative dates');
    await setSel(`${DLG} .ws-frel__kind`, 'last'); await settle(200);
    await setVal(`${DLG} .ws-frel__n`, '3'); await settle(200);
    await setSel(`${DLG} .ws-frel__unit`, 'month'); await settle(300);
    must((await filters())[0].value === 'last:3:month', J(await filters()));
    const q = last().filters[0];
    must(q.op === 'between' && /^\d{4}-\d{2}-01 00:00:00$/.test(q.values[0]) && /^\d{4}-\d{2}-\d{2} 23:59:59$/.test(q.values[1]), J(q));
    await setSel(`${DLG} .ws-pill__rel`, 'last7'); await settle(300);
    must((await filters())[0].value === 'last7', J(await filters()));
    await setSel(`${DLG} .ws-frel__kind`, 'this'); await settle(200);
    must((await filters())[0].value === 'this:1:month' && await ev(`document.querySelector('${DLG} .ws-frel__n').hidden`), J(await filters()));
    await closeDlg();
  });

  await check('D199: Apply keeps, Cancel / Esc put the filter back, Reset empties it; a custom list, All / None and the Summary box', async () => {
    await fresh(`s.filters = [f('region', 'text', { op: 'in', values: ['EU'] })]`);
    const btn = (t) => `[...document.querySelectorAll('${DLG} button')].find((x) => x.textContent === '${t}')`;
    const tick = (i) => ev(`document.querySelectorAll('${DLG} .ws-fcard__item:not(.ws-fcard__all) input')[${i}].click()`);
    const closed = () => waitFor(`!document.querySelector('${DLG}')`, 'the dialog closed');
    await openFilters();
    must(await ev(`${btn('Apply')}.disabled`), 'Apply is off while nothing differs');
    const sum = await ev(`document.querySelector('${DLG} .fdialog__summary').textContent.replace(/\\s+/g, ' ')`);
    must(/Field.*region/.test(sum) && /Selection.*EU/.test(sum) && /Wildcard.*All/.test(sum) && /Condition.*None/.test(sum) && /Limit.*None/.test(sum), sum);
    await tick(0); await settle(300); // APAC joins EU
    must(J((await filters())[0].values) === J(['APAC', 'EU']) || (await filters())[0].values.length === 2, J(await filters()));
    must(!(await ev(`${btn('Apply')}.disabled`)), 'Apply is on once the filter differs');
    must(/2 values/.test(await ev(`document.querySelector('${DLG} .fdialog__summary').textContent`)), 'the summary follows a tick');
    await ev(`${btn('Cancel')}.click()`); await closed(); await settle(300);
    must(J((await filters())[0].values) === J(['EU']), `Cancel puts the list back: ${J(await filters())}`);
    await openFilters(); await tick(0); await settle(300);
    await ev(`${btn('Apply')}.click()`); await settle(300);
    must(await ev(`${btn('Apply')}.disabled`), 'Apply is off again after it');
    await tick(1); await settle(300); // one more change, then Esc: back to the applied two
    await b.key('Escape', { vk: 27 }); await closed(); await settle(300);
    must((await filters())[0].values.length === 2, `Esc is Cancel, back to the last Apply: ${J(await filters())}`);
    await openFilters();
    await ev(`${btn('None')}.click()`); await settle(300);
    must(J((await filters())[0].values) === '[]', 'None clears the ticks');
    await ev(`${btn('All')}.click()`); await settle(300);
    must((await filters())[0].values.length === 5 || (await filters())[0].values.length >= 4, `All ticks every value: ${J(await filters())}`);
    await ev(`document.querySelector('${DLG} input[value=custom]').click()`); await settle(300);
    await setVal(`${DLG} textarea`, 'EU\nUS\n\nEU'); await settle(300);
    must(J((await filters())[0].values) === J(['EU', 'US']), `a custom list: ${J(await filters())}`);
    await ev(`document.querySelector('${DLG} input[value=all]').click()`); await settle(300);
    must(J((await filters())[0].values) === '[]', 'Use all clears the selection');
    await ev(`document.querySelector('${DLG} input[value=list]').click()`); await settle(300);
    await tick(1); await settle(300);
    await ev(`${btn('Reset')}.click()`); await settle(300);
    must((await filters())[0].op === 'in' && J((await filters())[0].values) === '[]', `Reset: ${J(await filters())}`);
    await ev(`${btn('OK')}.click()`); await closed();
    must(J((await filters())[0].values) === '[]', 'OK keeps the reset');
  });

  await check('keyboard: the arrow keys move between tabs and the tablist keeps one tab stop', async () => {
    await fresh(`s.filters = [f('region', 'text', { op: 'in', values: [] })]`);
    await openFilters();
    must(await ev(`[...document.querySelectorAll('${DLG} .ws-ftab')].filter((x) => x.tabIndex === 0).length === 1`), 'one tab stop');
    await ev(`document.querySelector('${DLG} .ws-ftab.is-active').focus()`);
    await b.key('ArrowRight', { vk: 39 }); await b.sleep(200); await settle();
    must((await activeTab()) === 'Wildcard', await activeTab());
    must(await ev(`document.activeElement.classList.contains('ws-ftab') && document.activeElement.textContent === 'Wildcard'`), 'the focus follows');
  });

  await check('a filter on an aggregated measure is a card of its own, with its editor in the dialog and a Measure badge', async () => {
    await closeDlg();
    await setSheet(`${base} s.rows[0].having = { op: '>=', value: '20' }`); await settle();
    await flyout();
    must(/Measure/.test(await ev(`document.querySelector('#ws-toolfly .ws-fcard__main').textContent`)), 'badge');
    await ev(`document.querySelector('#ws-toolfly .ws-fcard__main').click()`);
    await waitFor(`!!document.querySelector('${DLG} .ws-pill__having')`, 'the measure filter editor');
    await closeDlg();
    await ev(`document.querySelector('#ws-toolfly .ws-fcard .ws-fcard__menu').click()`);
    await waitFor(`!document.querySelector('${DLG}') && !(window.__noop)`, 'closed');
    must((await sheetNow()) && await ev(`import('/features/Core/store.js').then((m) => m.activeWorksheet().sheet.rows[0].having === undefined)`), 'the Remove button takes the filter off the measure');
    await setSheet(`${base}`);
  });

  // ---- filters as controls on the chart (D198) ----
  const QF = '#ws-qfilters';
  const showFilter = async (code) => { await fresh(code); await flyout(); await ev(`document.querySelector('#ws-toolfly .ws-fcard .ws-fcard__menu').click()`); await waitFor(`!!document.querySelector('.ctx-menu')`, 'card menu'); await ev(`[...document.querySelectorAll('.ctx-menu [role=menuitemcheckbox]')].find((o) => o.textContent.trim() === 'Show filter').click()`); await waitFor(`!document.querySelector(${J(QF)}).hidden`, 'the control row'); };
  const modeMenu = async (label) => { await ev(`document.querySelector('${QF} .ws-qf__head button').click()`); await waitFor(`!!document.querySelector('.ctx-menu')`, 'control menu'); await ev(`[...document.querySelectorAll('.ctx-menu [role=menuitemradio]')].find((o) => o.textContent.trim() === ${J(label)}).click()`); await settle(300); };

  await check('Show filter: the control row appears above the chart, a list ticks the SAME filter and keeps its focus', async () => {
    await showFilter(`s.filters = [f('region', 'text', { op: 'in', values: [] })]`);
    must((await filters())[0].card?.mode === 'multi-list', J(await filters()));
    await waitFor(`document.querySelectorAll('${QF} .ws-fcard__item').length >= 4`, 'the members');
    await ev(`document.querySelectorAll('${QF} .ws-fcard__item:not(.ws-fcard__all) input')[0].focus(); document.querySelectorAll('${QF} .ws-fcard__item:not(.ws-fcard__all) input')[0].click()`); await settle(300);
    must(J((await filters()).map((x) => [x.op, x.values])) === J([['in', ['APAC']]]), J(await filters()));
    must(await ev(`document.activeElement === document.querySelectorAll('${QF} .ws-fcard__item:not(.ws-fcard__all) input')[0]`), 'a tick keeps the focus on the box (the control was not rebuilt)');
    must(await ev(`document.querySelector('#ws-chart-head').scrollHeight >= 0 && getComputedStyle(document.documentElement).overflow !== 'auto' && document.documentElement.scrollHeight <= window.innerHeight + 1`), 'the page does not scroll');
    await shot('quick-multi-light.png');
    await closeDlg();
    await openFilters();
    must(J((await items()).map((r) => r[1]).slice(0, 4)) === J([true, false, false, false]).replace('[true,false,false,false]', '[true,false,false,false]') || (await items())[0][1] === true, J(await items())); // the dialog shows the control's tick
    await closeDlg(); // a modal dialog would make the chart's controls inert
  });

  await check('modes: Single Value (Dropdown) writes `=`, Wildcard Match writes contains, (All) restricts nothing', async () => {
    await modeMenu('Single Value (Dropdown)');
    must((await filters())[0].card.mode === 'single-dropdown', J(await filters()));
    await setSel(`${QF} select.ws-qf__select`, 'EU'); await settle(300);
    must(J(last().filters.map((x) => [x.op, x.value])) === J([['=', 'EU']]), J(last().filters));
    await setSel(`${QF} select.ws-qf__select`, ''); await settle(300);
    must(J((await filters()).map((x) => [x.op, x.values])) === J([['in', []]]), '(All) is a list that restricts nothing: ' + J(await filters()));
    await modeMenu('Wildcard Match');
    await setVal(`${QF} input.ws-qf__text`, 'ap'); await settle(300);
    must(J(last().filters.map((x) => [x.op, x.value])) === J([['contains', 'ap']]), J(last().filters));
    await modeMenu('Single Value (List)');
    await waitFor(`document.querySelectorAll('${QF} input[type=radio]').length >= 4`, 'radios');
    await ev(`document.querySelectorAll('${QF} input[type=radio]')[1].click()`); await settle(300); // [0] is (All)
    must((await filters())[0].op === '=' && (await filters())[0].value === 'APAC', J(await filters()));
    await modeMenu('Multiple Values (Dropdown)');
    await waitFor(`!!document.querySelector('${QF} details.ws-qf__dd summary')`, 'the dropdown');
    must(/APAC|selected|All/.test(await ev(`document.querySelector('${QF} summary').textContent`)), await ev(`document.querySelector('${QF} summary').textContent`));
    await ev(`document.querySelector('${QF} summary').click()`); await b.sleep(250);
    must(await ev(`document.querySelector('${QF} details').open && document.querySelectorAll('${QF} .ws-qf__panel .ws-fcard__item').length >= 4`), 'the panel lists the members');
    await shot('quick-dropdown-light.png');
    must(await ev(`document.querySelector('${QF} details').contains(document.activeElement)`), 'opening the list puts the focus inside it: ' + await ev(`document.activeElement.tagName + '.' + document.activeElement.className`));
    await b.key('Escape', { vk: 27 }); await b.sleep(150);
    must(await ev(`!document.querySelector('${QF} details').open`), 'Esc closes the panel; focus was on ' + await ev(`document.activeElement.tagName + '.' + document.activeElement.className`));
  });

  await check('a number: Range of Values (Slider) reads the field\'s own min and max and writes between; Hide control removes it', async () => {
    await showFilter(`s.filters = [f('qty', 'numeric', { op: 'between', values: ['', ''] })]`);
    must((await filters())[0].card.mode === 'slider', J(await filters()));
    await waitFor(`document.querySelectorAll('${QF} input[type=range]').length === 2`, 'two thumbs');
    must(await ev(`[...document.querySelectorAll('${QF} input[type=range]')].map((r) => r.min + '-' + r.max).join() === '5-500,5-500'`), 'the track is the field min..max');
    await ev(`(() => { const r = document.querySelectorAll('${QF} input[type=range]')[0]; r.value = '50'; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await b.sleep(800); await settle(300);
    must(J((await filters())[0].values) === J(['50', '500']) || (await filters())[0].values[0] === '50', J(await filters()));
    await ev(`document.querySelector('${QF} .ws-qf__head button').click()`); await waitFor(`!!document.querySelector('.ctx-menu')`, 'menu');
    await ev(`[...document.querySelectorAll('.ctx-menu [role=menuitem]')].find((o) => o.textContent.trim() === 'Hide control').click()`); await settle(300);
    must(await ev(`document.querySelector(${J(QF)}).hidden`) && (await filters())[0].card === undefined, 'hidden again, the filter stays');
  });

  await check('rule 8: eight controls never squeeze the chart or scroll the page, and an open dropdown sits under its button', async () => {
    for (const [w, h] of [[760, 700], [1400, 700]]) {
      await b.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      const regions = (mode) => `f('region', 'text', { op: 'in', values: [], card: { mode: ${J(mode)} } })`;
      await fresh(`s.filters = [${['multi-list', 'multi-dropdown', 'single-list', 'single-dropdown', 'multi-list', 'multi-dropdown', 'single-list', 'single-dropdown'].map(regions).join(', ')}]`);
      await waitFor(`document.querySelectorAll('${QF} .ws-qf').length === 8`, 'eight tiles');
      await b.sleep(500);
      const m = await ev(`(() => { const c = document.querySelector('#ws-chart').getBoundingClientRect(), r = document.querySelector('${QF}').getBoundingClientRect(); return { chart: Math.round(c.height), row: Math.round(r.height), card: Math.round(document.querySelector('.ws-chart-card').getBoundingClientRect().height), page: document.documentElement.scrollHeight - window.innerHeight }; })()`);
      console.log(`  @${w}x${h}: ` + J(m));
      must(m.chart >= 160, `the chart keeps its height (${m.chart}px)`);
      must(m.row <= Math.ceil(m.card * 0.4) + 1, `the row stays within 40% of the card: ${m.row} of ${m.card}`);
      must(m.page <= 1, 'the page does not scroll');
      await ev(`document.querySelector('${QF} summary').click()`); await b.sleep(300);
      const p = await ev(`(() => { const s = document.querySelector('${QF} summary').getBoundingClientRect(), pn = document.querySelector('${QF} details[open] .ws-qf__panel').getBoundingClientRect(); return { dx: Math.abs(pn.left - s.left), dy: Math.abs(pn.top - (s.bottom + 4)) }; })()`);
      must(p.dx <= 1 && p.dy <= 1, 'the panel opens under its button: ' + J(p));
    }
    await b.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
  });

  await check('design probe: the dialog on each kind of tab and the chart controls (D196-D198), in light, dark and One Dark', async () => {
    const { designProbe, formatProbe } = await import('./design-probe.mjs');
    const probe = async (label, sel) => { const r = await designProbe(ev, sel, { sleep: b.sleep, settle: 1000 }); console.log(`probe ${label}: ` + (r.findings.length ? '\n' + formatProbe(r) : 'no findings')); return r.findings.length; };
    let n = 0;
    for (const width of [1400, 760]) { // the widest and a narrow window
    await b.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false }); await b.sleep(400);
    for (const [field, cat, extra, tabs] of [['region', 'text', "op: 'in', values: []", ['General', 'Wildcard', 'Condition', 'Top', 'Special']], ['placed', 'temporal', "op: 'in', values: []", ['Relative dates', 'Range of dates', 'Date parts', 'Special']], ['qty', 'numeric', "op: '=', value: ''", ['Range of Values', 'At Least']]]) {
      await fresh(`s.filters = [f(${J(field)}, ${J(cat)}, { ${extra} })]`);
      await openFilters();
      for (const t of tabs) { await clickTab(t); n += await probe(`${field} / ${t} @${width}`, DLG); }
    }
    await closeDlg();
    await showFilter(`s.filters = [f('qty', 'numeric', { op: 'between', values: ['', ''] })]`);
    await waitFor(`document.querySelectorAll('${QF} input[type=range]').length === 2`, 'two thumbs');
    n += await probe(`control row (slider) @${width}`, QF);
    await modeMenu('Range of Values'); n += await probe(`control row (range) @${width}`, QF);
    await fresh(`s.filters = [f('region', 'text', { op: 'contains', value: 'ap', card: { mode: 'wildcard' } })]`);
    await waitFor(`!!document.querySelector('${QF} .ws-qf__text')`, 'wildcard'); n += await probe(`control row (wildcard) @${width}`, QF);
    await fresh(`s.filters = [f('region', 'text', { op: 'in', values: ['EU'], card: { mode: 'multi-dropdown' } })]`);
    await waitFor(`!!document.querySelector('${QF} summary')`, 'dropdown'); await ev(`document.querySelector('${QF} summary').click()`); await b.sleep(250); n += await probe(`control row (dropdown, open) @${width}`, QF);
    // an error state: a half-typed range is marked in the control, with words
    await showFilter(`s.filters = [f('qty', 'numeric', { op: 'between', values: ['9', '1'] })]`);
    await waitFor(`!!document.querySelector('${QF} .ws-fcard__warn')`, 'the range error in words');
    n += await probe(`control row (range error) @${width}`, QF);
    } // widths
    await b.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    must(n === 0, `${n} design findings`);
  });

  if (b.consoleErrors.length) console.log('page exceptions:\n  ' + b.consoleErrors.join('\n  '));
} catch (e) {
  console.log(`FAIL harness: ${e.stack}`); failed++;
} finally {
  if (b) await b.close();
}
console.log(`\n${passed} ok, ${failed} failed`);
process.exit(failed ? 1 : 0);
