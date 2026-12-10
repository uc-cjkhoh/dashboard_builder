// Browser checks for the filter modal (D200: a drop opens it, a draft with Reset / OK / Cancel / Apply, the four tabs of a text field applied together, the number / date tabs) and the filter
// controls on the chart (D198): the measure-filter card, and Show Filter with its list / dropdown / wildcard / range / slider modes. (Set-up copied from filter-members-ui.mjs.): the real dev app (APP_URL, default http://localhost:5203)
// in headless Chromium, driven over the DevTools protocol (tests/live/cdp.mjs), every /api/* call answered by a mock — the mock
// "server" even evaluates the calculation tree it is sent, so a group field's categories come from the tree the client built.
// Run:  node tests/live/filter-modal-ui.mjs   (start the app first: cd src/DashboardBuilder && dotnet run --no-launch-profile --urls http://localhost:5203)
// Env: APP_URL, SHOTS_DIR (screenshot folder), CDP_PORT, CHROME_BIN.
import { launch } from './cdp.mjs';
import { CALC_NAMES, PAGE_CHIP } from './model.mjs';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.APP_URL ?? 'http://localhost:5203';
const SHOTS = process.env.SHOTS_DIR ?? join(tmpdir(), 'filter-modal-ui-shots');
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
  const closeDlg = async () => { if (await dlgOpen()) { await ev(`(document.querySelector('${DLG} .dialog__foot .btn:not(.btn--primary):not(.btn--quiet)') ?? document.querySelector('${DLG} .dialog__foot .btn--primary')).click()`); await waitFor(`!document.querySelector('${DLG}')`, 'the dialog closed'); } };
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

  // ---- the filter modal (D200) ----
  await ev(`(() => { window.__t = { chip: ${PAGE_CHIP}, drag(chip, target) { const dt = new DataTransfer(); chip.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt })); target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt })); target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })); chip.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt })); } }; return true; })()`);
  const filterTool = `document.querySelector('.ws-tool[aria-label^="Filters"]')`;
  const dropField = async (name) => { await closeDlg(); await ev(`(() => { __t.drag(__t.chip(${J(name)}), ${filterTool}); return true; })()`); await waitFor(`!!document.querySelector('${DLG}')`, 'the modal a drop opens'); };
  const btn = (t) => `[...document.querySelectorAll('${DLG} button')].find((x) => x.textContent === ${J(t)})`;
  const click = (t) => ev(`${btn(t)}.click()`);
  const closed = () => waitFor(`!document.querySelector('${DLG}')`, 'the modal closed');
  const tick = (i) => ev(`document.querySelectorAll('${DLG} .ws-fcard__item input')[${i}].click()`);
  const typed = (css, v) => ev(`(() => { const e = document.querySelector(${J(css)}); e.value = ${J(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  const picked = (css, v) => ev(`(() => { const e = document.querySelector(${J(css)}); e.value = ${J(v)}; e.dispatchEvent(new Event('change', { bubbles: true })); return e.value === ${J(v)}; })()`);
  const summary = () => ev(`[...document.querySelectorAll('${DLG} .fdialog__sumrow')].map((r) => [r.children[0].textContent, r.children[1].textContent])`);

  await check('a drop opens the modal "Filter [field]" with the spec\'s layout, and makes NO filter until Apply / OK', async () => {
    await fresh('');
    await dropField('region');
    must((await ev(`document.getElementById('fdialog-title').textContent.trim()`)) === 'Filter [orders.region]', await ev(`document.getElementById('fdialog-title').textContent`));
    must(J(await tabsText()) === J(['General', 'Wildcard', 'Condition', 'Top']), J(await tabsText()));
    must((await ev(`[...document.querySelectorAll('${DLG} [role=radiogroup] label')].map((l) => l.textContent.trim())`)).join() === 'Select from list,Custom value list,Use all', 'the three sources');
    await waitFor(`document.querySelectorAll('${DLG} .ws-fcard__item').length >= 4`, 'the distinct values');
    must(await ev(`!document.querySelector('${DLG} .ws-fcard__search') && !document.querySelector('${DLG} .ws-fcard__all')`), 'the list is the values only: no search box and no (All) row');
    must((await ev(`[...document.querySelectorAll('${DLG} .dialog__foot button')].map((x) => x.textContent).join()`)) === 'Reset,OK,Cancel,Apply', 'footer');
    must((await ev(`[...document.querySelectorAll('${DLG} .fmodal__row button, ${DLG} .fmodal__row label')].map((x) => x.textContent.trim()).join()`)) === 'All,None,Exclude', 'All, None and Exclude under the list');
    must(J(await summary()) === J([['Field', 'orders.region'], ['Selection', 'All'], ['Wildcard', 'All'], ['Condition', 'None'], ['Limit', 'None']]), J(await summary()));
    must(await ev(`${btn('Apply')}.disabled`), 'Apply is off while nothing differs');
    must(J(await filters()) === '[]', 'nothing is made by the drop');
    await click('Cancel'); await closed(); await settle(200);
    must(J(await filters()) === '[]', 'Cancel makes nothing');
    await dropField('region'); await waitFor(`document.querySelectorAll('${DLG} .ws-fcard__item').length >= 4`, 'values'); await tick(1); // EU
    must(!(await ev(`${btn('Apply')}.disabled`)), 'Apply is on once something is chosen');
    must((await filters()).length === 0, 'the sheet is untouched while the modal is open');
    await click('Apply'); await settle(300);
    must(J((await filters()).map((x) => [x.op, x.values])) === J([['in', ['EU']]]), J(await filters()));
    must(await ev(`${btn('Apply')}.disabled`), 'Apply is off again after it');
    await click('OK'); await closed();
    must((await filters()).length === 1, 'OK keeps it');
  });

  await check('the four tabs apply TOGETHER: a list, a wildcard, a condition and a top-N are four ordinary filters, the Summary names each', async () => {
    await fresh(`s.filters = [f('region', 'text', { op: 'in', values: ['EU'], card: { mode: 'multi-list' } })]`);
    await openFilters();
    await clickTab('Wildcard'); await picked(`${DLG} select`, 'startsWith'); await typed(`${DLG} input`, 'E');
    await clickTab('Condition'); await typed(`${DLG} input`, '100');
    await clickTab('Top'); await typed(`${DLG} input`, '3');
    const rows = await summary();
    must(rows[1][1] === 'EU' && /starts with "E"/.test(rows[2][1]) && /sum amount.*100/.test(rows[3][1]) && /Top 3 by/.test(rows[4][1]), J(rows));
    must((await filters()).length === 1, 'nothing applied yet');
    await click('Apply'); await settle(400);
    const fs = await filters();
    must(J(fs.map((x) => x.op)) === J(['in', 'startsWith', 'condition', 'top']), J(fs));
    must(fs[0].card?.mode === 'multi-list', 'the list part is the same object: its Show-filter control stays');
    must(fs[2].topBy?.column === 'amount' && fs[3].topBy?.column === 'amount' && fs[3].value === '3', J(fs));
    must(await ev(`document.querySelectorAll('#ws-toolfly .ws-fcard__main').length === 1`), 'one card for the field');
    must(last().filters.length === 4, `all four reach the query: ${J(last().filters)}`);
    await clickTab('Top'); await typed(`${DLG} input`, ''); await click('OK'); await closed(); await settle(300);
    must(J((await filters()).map((x) => x.op)) === J(['in', 'startsWith', 'condition']), `an empty part is taken out: ${J(await filters())}`);
  });

  await check('Cancel, ✕ and Esc leave the sheet as it was; Reset empties the draft only; a bad value names itself and blocks OK', async () => {
    await fresh(`s.filters = [f('region', 'text', { op: 'in', values: ['EU'] })]`);
    await openFilters(); await tick(0); await click('Cancel'); await closed();
    must(J((await filters())[0].values) === J(['EU']), J(await filters()));
    await openFilters(); await tick(0); await b.key('Escape', { vk: 27 }); await closed();
    must(J((await filters())[0].values) === J(['EU']), `Esc: ${J(await filters())}`);
    await openFilters(); await click('Reset'); await settle(200);
    must(J((await summary())[1]) === J(['Selection', 'All']), 'Reset empties the draft');
    must(J((await filters())[0].values) === J(['EU']), 'but not the sheet, until it is applied');
    await click('Cancel'); await closed();
    await openFilters(); await clickTab('Condition'); await typed(`${DLG} input`, 'abc');
    must(/Condition: .*not a number/.test(await ev(`document.querySelector('${DLG} .fmodal__errors').textContent`)), 'the reason, in words');
    must(await ev(`${btn('OK')}.disabled && ${btn('Apply')}.disabled`), 'OK and Apply are off');
    await typed(`${DLG} input`, '5'); must(!(await ev(`${btn('OK')}.disabled`)), 'fixed: OK is on');
    await click('Cancel'); await closed();
  });

  await check('General: Custom value list, Use all, All / None and Exclude', async () => {
    await fresh(`s.filters = [f('region', 'text', { op: 'in', values: [] })]`);
    await openFilters(); await waitFor(`document.querySelectorAll('${DLG} .ws-fcard__item').length >= 4`, 'values');
    await click('All'); must((await ev(`[...document.querySelectorAll('${DLG} .ws-fcard__item input')].every((c) => c.checked)`)), 'All ticks every value');
    await click('None'); must((await ev(`[...document.querySelectorAll('${DLG} .ws-fcard__item input')].every((c) => !c.checked)`)), 'None clears them');
    await ev(`document.querySelector('${DLG} input[value=custom]').click()`);
    await typed(`${DLG} textarea`, 'EU\n US \n\nEU');
    must((await summary())[1][1] === '2 values', J(await summary()));
    await ev(`document.querySelector('${DLG} .fmodal__row input[type=checkbox]').click()`); // Exclude
    must((await summary())[1][1] === 'All except 2 values', J(await summary()));
    await ev(`document.querySelector('${DLG} input[value=all]').click()`);
    must((await summary())[1][1] === 'All', 'Use all: the ticks are ignored');
    await ev(`document.querySelector('${DLG} input[value=custom]').click()`);
    await click('OK'); await closed(); await settle(300);
    must(J((await filters()).map((x) => [x.op, x.values])) === J([['notin', ['EU', 'US']]]), J(await filters()));
  });

  await check('a number: Range of values · At least · At most · Special, the active tab applies, one filter is rewritten', async () => {
    await fresh(`s.filters = [f('qty', 'numeric', { op: '=', value: '', card: { mode: 'range' } })]`);
    await openFilters();
    must(J(await tabsText()) === J(['Range of values', 'At least', 'At most', 'Special']), J(await tabsText()));
    must(!(await ev(`!!document.querySelector('${DLG} .fdialog__summary')`)), 'a number has no Summary box');
    await ev(`document.querySelectorAll('${DLG} .fmodal__input')[0].focus()`);
    await typed(`${DLG} .fmodal__input`, '1'); must(/both/i.test(await ev(`document.querySelector('${DLG} .fmodal__errors').textContent`)), 'one end alone is named');
    await ev(`(() => { const i = document.querySelectorAll('${DLG} .fmodal__input')[1]; i.value = '9'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    must((await ev(`[...document.querySelectorAll('${DLG} .fmodal__input')].map((i) => i.placeholder).join()`)) === 'minimum,maximum', 'minimum / maximum boxes');
    await click('Apply'); await settle(300);
    must(J((await filters()).map((x) => [x.op, x.values])) === J([['between', ['1', '9']]]) && (await filters())[0].card?.mode === 'range', J(await filters()));
    await clickTab('At least'); await typed(`${DLG} .fmodal__input`, '5'); await click('Apply'); await settle(300);
    must(J((await filters()).map((x) => [x.op, x.value, x.values])) === J([['>=', '5', null]]) || ((await filters())[0].op === '>=' && (await filters())[0].values === undefined), J(await filters()));
    await clickTab('Special'); await ev(`document.querySelector('${DLG} input[value=isnull]').click()`); await click('OK'); await closed(); await settle(300);
    must((await filters()).length === 1 && (await filters())[0].op === 'isnull', J(await filters()));
  });

  await check('a date: the same four tabs, boxes named Starting point and Ending point', async () => {
    await fresh(`s.filters = [f('placed', 'temporal', { op: '=', value: '' })]`);
    await openFilters();
    must((await ev(`[...document.querySelectorAll('${DLG} .fmodal__input')].map((i) => i.placeholder).join()`)) === 'Starting point,Ending point', 'range boxes');
    await typed(`${DLG} .fmodal__input`, 'not a date'); await ev(`(() => { const i = document.querySelectorAll('${DLG} .fmodal__input')[1]; i.value = '2024-12-31'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`); must(/not a date/.test(await ev(`document.querySelector('${DLG} .fmodal__errors').textContent`)), 'a bad date is named');
    await typed(`${DLG} .fmodal__input`, '2024-01-01');
    await ev(`(() => { const i = document.querySelectorAll('${DLG} .fmodal__input')[1]; i.value = '2024-12-31'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await click('OK'); await closed(); await settle(300);
    must(J((await filters()).map((x) => [x.op, x.values])) === J([['between', ['2024-01-01', '2024-12-31']]]), J(await filters()));
  });

  await check('what the modal does not edit stays, is listed, and goes only when asked; Remove filter takes the whole field', async () => {
    await fresh(`s.filters = [f('region', 'text', { op: 'in', values: ['EU'] }), f('region', 'text', { op: 'between', values: ['a', 'z'] })]`);
    await openFilters();
    must(/Also: .*between/.test(await ev(`document.querySelector('${DLG} .fmodal__unowned').textContent`)), `the unowned filter is listed: ${await ev(`document.querySelector('${DLG} .fmodal__unowned').outerHTML`)}`);
    await tick(0); await click('OK'); await closed(); await settle(300);
    must((await filters()).length === 2 && (await filters())[1].op === 'between', `kept: ${J(await filters())}`);
    await openFilters(); await ev(`document.querySelector('${DLG} .fmodal__also button').click()`); await click('OK'); await closed(); await settle(300);
    must(J((await filters()).map((x) => x.op)) === J(['in']), `removed on request: ${J(await filters())}`);
    await fresh(`s.filters = [f('region', 'text', { op: 'in', values: ['EU'] }), f('region', 'text', { op: 'contains', value: 'a' })]`);
    await flyout();
    must(await ev(`document.querySelectorAll('#ws-toolfly .ws-fcard__main').length === 1`), 'two parts, one card');
    await cardMenu(0, 'Remove filter'); await settle(300);
    must((await filters()).length === 0, 'Remove filter takes every part');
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

  await check('design probe: the modal on each kind of tab and the chart controls (D198, D200), in light, dark and One Dark', async () => {
    const { designProbe, formatProbe } = await import('./design-probe.mjs');
    const probe = async (label, sel) => { const r = await designProbe(ev, sel, { sleep: b.sleep, settle: 1000 }); console.log(`probe ${label}: ` + (r.findings.length ? '\n' + formatProbe(r) : 'no findings')); return r.findings.length; };
    let n = 0;
    for (const width of [1400, 760]) { // the widest and a narrow window
    await b.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false }); await b.sleep(400);
    for (const [field, cat, extra, tabs] of [['region', 'text', "op: 'in', values: []", ['General', 'Wildcard', 'Condition', 'Top']], ['placed', 'temporal', "op: '=', value: ''", ['Range of values', 'At least', 'At most', 'Special']], ['qty', 'numeric', "op: '=', value: ''", ['Range of values', 'At least', 'Special']]]) {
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
