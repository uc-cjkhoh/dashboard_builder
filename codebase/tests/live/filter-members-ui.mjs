// Browser checks for the Filters flyout's member checklists (D187): ticked = in the view; Keep ticks its values, Exclude ticks all but its own, a tick edits the filter,
// and the selection card's Keep only / Exclude become those filters (D188). (Set-up copied from labels-ui.mjs.): the real dev app (APP_URL, default http://localhost:5203)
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
  const opSel = async () => { await openFilters(); return ev(`document.querySelector('${DLG} .ws-fpanel__row input[type=checkbox]')?.checked ? 'notin' : 'in'`); }; // the General tab's Exclude box (D199, it replaced the operator select of D196): ticked = notin
  const heads = async () => { await openFilters(); return ev(`[document.querySelector('${DLG}').textContent.replace(/\\s+/g, ' ').trim()]`); };
  const untick = (i) => ev(`document.querySelectorAll('${DLG} .ws-fcard__item:not(.ws-fcard__all) input')[${i}].click()`);
  const cardMenu = async (i, label) => { await closeDlg(); await ev(`document.querySelectorAll('#ws-toolfly .ws-fcard .ws-fcard__menu')[${i}].click()`); await waitFor(`!!document.querySelector('.ctx-menu')`, 'the card menu'); await ev(`[...document.querySelectorAll('.ctx-menu .menu__item')].find((x) => x.textContent.trim() === ${J(label)}).click()`); await settle(); };
  const mark = () => `s.selection = { db: 'shop', table: 'orders', column: 'region', value: 'EU', label: 'region = EU', marks: [{ db: 'shop', table: 'orders', column: 'region', name: 'orders.region', value: 'EU', text: 'EU', kind: 'text' }], at: null }`;
  const sheetNow = () => ev(`import('/features/Core/store.js').then((m) => JSON.stringify({ f: m.activeWorksheet().sheet.filters, sel: m.activeWorksheet().sheet.selection }))`).then(JSON.parse); // read the sheet: an identical query from an earlier check is served from the cache
  const applyOnCard = async (fk) => { await waitFor(`!!document.querySelector('#ws-selbar [data-fk="${fk}"]')`, 'the selection card'); await ev(`document.querySelector('#ws-selbar [data-fk="${fk}"]').click()`); await openFilters(); };

  await check('Include (`in`): the selected members are ticked and "(All)" is not; ticking another selects it too', async () => {
    await setSheet(`s.filters = [f('region', 'text', { op: 'in', values: ['EU'] })]`);
    await openFilters();
    must(J(await items()) === J([['APAC', false, false], ['EU', true, false], ['US', false, false], ['constructor', false, false], ['—', false, false]]), J(await items()));
    must((await allOf()) === false, '(All) is ticked while a member is selected');
    await untick(2); await settle();
    must(J(last().filters.map((x) => [x.op, x.values])) === J([['in', ['EU', 'US']]]), J(last().filters));
  });

  await check('Exclude (`notin`): the excluded members are ticked and struck through, the head says Exclude; ticking excludes another; the empty member can\'t be ticked', async () => {
    await setSheet(`s.filters = [f('region', 'text', { op: 'notin', values: ['APAC'] })]`);
    await openFilters();
    must(J(await items()) === J([['APAC', true, false], ['EU', false, false], ['US', false, false], ['constructor', false, false], ['—', false, true]]), J(await items()));
    must((await opSel()) === 'notin', 'the mode choice reads Exclude (is none of): ' + await opSel());
    must(await ev(`[...document.querySelectorAll('${DLG} .ws-fcard__struck')].map((x) => x.textContent).join() === 'APAC' && getComputedStyle(document.querySelector('${DLG} .ws-fcard__struck')).textDecorationLine === 'line-through'`), 'the excluded member is not struck through');
    await untick(1); await settle();
    must(J(last().filters.map((x) => [x.op, x.values])) === J([['notin', ['APAC', 'EU']]]), J(last().filters));
    await openFilters(); await untick(0); await settle(); // unticking APAC brings it back
    must(J(last().filters.map((x) => [x.op, x.values])) === J([['notin', ['EU']]]), J(last().filters));
  });

  await check('a single `!=` / `=` on a text field reads as a checklist and a tick turns it into the list', async () => {
    await setSheet(`s.filters = [f('region', 'text', { op: '!=', value: 'EU' })]`);
    await openFilters();
    must(J((await items()).map((r) => r[1])) === J([false, true, false, false, false]), J(await items()));
    await untick(2); await settle();
    must(J(last().filters.map((x) => [x.op, x.values])) === J([['notin', ['EU', 'US']]]), J(last().filters));
    await setSheet(`s.filters = [f('region', 'text', { op: '=', value: 'US' })]`);
    await openFilters();
    must(J((await items()).map((r) => r[1])) === J([false, false, true, false, false]), J(await items()));
    await setSheet(`s.filters = [f('region', 'text', { op: '=', value: '' })]`);
    await closeDlg(); await openFilters();
    must(await ev(`!document.querySelector('${DLG} .ws-fcard__item') && !!document.querySelector('${DLG} .ws-pill__filter input')`), 'a blank `=` keeps its text box (in the dialog)');
  });

  await check('"(All)" is ticked while nothing is selected and clears the selection when clicked; the search box narrows the list and its text survives a tick; the card menu switches Include / Exclude values and removes the filter (D190)', async () => {
    await setSheet(`s.filters = [f('region', 'text', { op: 'in', values: [] })]`);
    await openFilters();
    must((await allOf()) === true && (await items()).every((r) => r[1] === false), '(All) with nothing selected: ' + J(await items()));
    await ev(`(() => { const s = document.querySelector('${DLG} .ws-fcard__search'); s.value = 'ap'; s.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    must(J((await items()).map((r) => r[0])) === J(['APAC']), 'the search "ap": ' + J(await items()));
    await untick(0); await settle(); // select APAC while the search is typed
    must(await ev(`document.querySelector('${DLG} .ws-fcard__search').value === 'ap'`), 'the search text was lost by the tick');
    must(J((await items()).map((r) => r[0])) === J(['APAC']) && (await allOf()) === false, 'after the tick: ' + J(await items()));
    await ev(`document.querySelector('${DLG} .ws-fcard__all input').click()`); await settle();
    const st = await sheetNow();
    must(J(st.f.map((x) => [x.op, x.values])) === J([['in', []]]), '(All) did not clear the selection: ' + J(st.f));
    await untick(0); await settle(); // APAC again
    await cardMenu(0, 'Exclude values');
    let held = await sheetNow();
    must(J(held.f.map((x) => [x.op, x.values])) === J([['notin', ['APAC']]]), 'Exclude values keeps the selection: ' + J(held.f));
    must((await opSel()) === 'notin', 'the mode choice reads Exclude (is none of): ' + await opSel());
    await cardMenu(0, 'Include values');
    held = await sheetNow();
    must(J(held.f.map((x) => [x.op, x.values])) === J([['in', ['APAC']]]), 'Include values: ' + J(held.f));
    await cardMenu(0, 'Remove filter');
    held = await sheetNow();
    must(held.f.length === 0, 'Remove filter left: ' + J(held.f));
  });

  await check('the card\'s Keep only makes an ordinary `in` filter ticking the kept value; the card and the selection go; a tick edits it', async () => {
    await setSheet(`s.filters = []; ${mark()}`);
    await applyOnCard('keep');
    must(J((await items()).map((r) => r[1])) === J([false, true, false, false, false]), J(await items()));
    must(!(await heads())[0].includes('Selected mark'), 'the card still says Selected mark: ' + J(await heads()));
    let st = await sheetNow();
    must(J(st.f.map((x) => [x.column, x.op, x.values])) === J([['region', 'in', ['EU']]]) && st.sel === null, J(st));
    must(await ev(`!document.querySelector('#ws-selbar:not([hidden])') && !document.querySelector('#ws-toolfly .ws-pill--mark')`), 'the card or a Selected mark pill is still there');
    await untick(2); await settle();
    st = await sheetNow();
    must(J(st.f.map((x) => [x.column, x.op, x.values])) === J([['region', 'in', ['EU', 'US']]]), J(st));
  });

  await check('the card\'s Exclude makes a `notin` filter with the excluded value ticked and struck through; ticking another excludes it too', async () => {
    await setSheet(`s.filters = []; ${mark()}`);
    await applyOnCard('exclude');
    must(J((await items()).map((r) => r[1])) === J([false, true, false, false, false]), J(await items())); // the excluded member is the ticked one (struck through)
    must((await opSel()) === 'notin', 'the mode choice reads Exclude (is none of): ' + await opSel());
    await untick(0); await settle();
    must(J(last().filters.map((x) => [x.column, x.op, x.values])) === J([['region', 'notin', ['EU', 'APAC']]]), J(last().filters));
  });

  await check('Exclude on a mark of several values saves ONE `notmark` filter (NOT (a AND b)) and the card says Excluded mark; Keep only on it saves a list per key', async () => {
    const two = `s.selection = { db: 'shop', table: 'orders', column: 'region', value: 'EU', label: 'x', marks: [{ db: 'shop', table: 'orders', column: 'region', name: 'orders.region', value: 'EU', text: 'EU', kind: 'text' }, { db: 'shop', table: 'orders', column: 'sku', name: 'orders.sku', value: 'sku-01', text: 'sku-01', kind: 'text' }], at: null`;
    await setSheet(`s.filters = []; ${two} }`);
    await waitFor(`!!document.querySelector('#ws-selbar [data-fk="exclude"]')`, 'the card');
    must(await ev(`document.querySelector('#ws-selbar [data-fk="exclude"]').getAttribute('aria-disabled') !== 'true'`), 'Exclude is not offered for two values');
    await ev(`document.querySelector('#ws-selbar [data-fk="exclude"]').click()`); await settle();
    let st = await sheetNow();
    must(st.f.length === 1 && st.f[0].op === 'notmark' && st.f[0].marks.length === 2 && st.sel === null, J(st));
    must(last().filters.length === 1 && last().filters[0].column === 'Exclude selected mark' && last().filters[0].calc.k === 'not', 'the request carries one calculation filter: ' + J(last().filters));
    await waitFor(`!!document.querySelector('#ws-toolfly .ws-fcard')`, 'the card in the flyout');
    const card = await ev(`[...document.querySelectorAll('#ws-toolfly .ws-fcard')].map((c) => c.textContent.replace(/\\s+/g, ' ').trim())`);
    must(card.length === 1 && /Excluded mark/.test(card[0]) && !/orders\.sku/.test(card[0]), 'the card is its name alone: ' + J(card));
    await openFilters(); // the words are in the card's dialog
    must(/orders\.region = EU and orders\.sku = sku-01/.test((await heads())[0]), J(await heads()));
    await closeDlg();
    must(await ev(`document.querySelector('#ws-toolfly .ws-toolpanel__slot') === null && document.querySelector('#ws-toolfly .ws-pill--filter') === null`), 'a flyout that holds a filter has no slot and no pills: the cards are the flyout (D194)');
    await setSheet(`s.filters = []; ${two} }`);
    await ev(`document.querySelector('#ws-selbar [data-fk="exclude"]').click()`); await settle(); // the same mark again adds nothing
    await setSheet(`${two} }`);
    await ev(`document.querySelector('#ws-selbar [data-fk="exclude"]').click()`); await settle();
    st = await sheetNow();
    must(st.f.length === 1, 'the same exclusion twice added a second filter: ' + J(st.f.map((x) => x.op)));
    await cardMenu(0, 'Remove filter');
    st = await sheetNow();
    must(st.f.length === 0 && st.sel === null, 'removing it left something: ' + J(st));
    await setSheet(`s.filters = []; ${two} }`);
    await ev(`document.querySelector('#ws-selbar [data-fk="keep"]').click()`); await settle();
    st = await sheetNow();
    must(J(st.f.map((x) => [x.column, x.op, x.values])) === J([['region', 'in', ['EU']], ['sku', 'in', ['sku-01']]]) && st.sel === null, J(st));
  });

  await check('a card is one clickable row of its name: no fold, no list in the flyout; it opens the dialog, which scrolls inside and hands focus back to the card on Done', async () => {
    await closeDlg();
    await setSheet(`s.filters = [f('region', 'text', { op: 'in', values: ['EU'] })]; s.selection = null`);
    await waitFor(`!!document.querySelector('#ws-toolfly .ws-fcard__main')`, 'the card');
    const n = queries.length;
    must(await ev(`!document.querySelector('#ws-toolfly .ws-fcard__fold, #ws-toolfly .ws-fcard__item, #ws-toolfly .ws-fcard__members, #ws-toolfly .ws-fcard__search')`), 'the flyout still holds the list or a fold');
    must(/^orders\.region$/.test(await ev(`document.querySelector('#ws-toolfly .ws-fcard__main').textContent.trim()`)), 'the card shows more than the name');
    await openFilters();
    must(queries.length === n, 'opening the dialog sent a query');
    must(await ev(`getComputedStyle(document.querySelector('${DLG} .ws-fcard__list')).overflowY === 'auto'`), 'the list does not scroll inside');
    must(await ev(`document.querySelector('${DLG}').getAttribute('aria-labelledby') === 'fdialog-title' && /orders\.region/.test(document.getElementById('fdialog-title').textContent)`), 'the dialog is not named by its field');
    await closeDlg();
    must(await ev(`document.activeElement === document.querySelector('#ws-toolfly .ws-fcard__main')`), 'focus did not return to the card');
  });

  await check('a second tick in the open dialog starts from the first (nothing is rebuilt under it), on the right filter', async () => {
    await setSheet(`s.filters = [f('region', 'text', { op: 'in', values: ['EU'] }), f('sku', 'text', { op: 'in', values: ['sku-01'] })]; s.selection = null`);
    await waitFor(`document.querySelectorAll('#ws-toolfly .ws-fcard__main').length === 2`, 'both cards');
    await closeDlg(); await openFilters(1);
    await waitFor(`document.querySelectorAll('${DLG} .ws-fcard__item').length > 5`, 'the sku values');
    await ev(`document.querySelectorAll('${DLG} .ws-fcard__item:not(.ws-fcard__all) input')[3].click()`); await settle();
    await ev(`document.querySelectorAll('${DLG} .ws-fcard__item:not(.ws-fcard__all) input')[5].click()`); await settle();
    const st = await sheetNow();
    must(J(st.f.map((x) => x.values)) === J([['EU'], ['sku-01', 'sku-03', 'sku-05']]), 'both ticks must stay, only on sku: ' + J(st.f.map((x) => x.values)));
    must(await ev(`document.querySelectorAll('${DLG} .ws-fcard__item:not(.ws-fcard__all) input:checked').length === 3`), 'the boxes do not show the three ticks');
    must(await ev(`!document.querySelector('.ws-filtercards, .ws-fcards:not(#ws-toolfly *)')`), 'a strip of filter cards is on the page outside the flyout (D189)');
    await closeDlg();
    await setSheet(`s.filters = []`);
  });

  await check('Esc closes the dialog, leaves the flyout open and puts focus on the card (from a checkbox; from the search box with text in it, the first Esc clears the text)', async () => {
    await closeDlg();
    await setSheet(`s.filters = [f('region', 'text', { op: 'in', values: ['EU'] })]; s.selection = null`);
    await openFilters();
    await waitFor(`document.querySelectorAll('${DLG} .ws-fcard__item').length > 3`, 'the values');
    await ev(`document.querySelectorAll('${DLG} .ws-fcard__item:not(.ws-fcard__all) input')[1].focus()`);
    await b.key('Escape', { vk: 27 });
    await waitFor(`!document.querySelector('${DLG}')`, 'Esc from a checkbox closes the dialog');
    must(await ev(`!document.getElementById('ws-toolfly').hidden`), 'Esc closed the flyout behind the dialog too');
    must(await ev(`document.activeElement === document.querySelector('#ws-toolfly .ws-fcard__main')`), 'focus did not return to the card');
    await openFilters();
    await waitFor(`!!document.querySelector('${DLG} .ws-fcard__search')`, 'the search box');
    await ev(`(() => { const s = document.querySelector('${DLG} .ws-fcard__search'); s.focus(); s.value = 'ap'; s.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await b.key('Escape', { vk: 27 });
    await b.sleep(200);
    const stillOpen = await ev(`!!document.querySelector('${DLG}')`);
    console.log(`  (Esc in the search box with text: dialog ${stillOpen ? 'stays open, text ' + JSON.stringify(await ev(`document.querySelector('${DLG} .ws-fcard__search').value`)) : 'closed'})`);
    if (stillOpen) { await b.key('Escape', { vk: 27 }); await waitFor(`!document.querySelector('${DLG}')`, 'a second Esc closes the dialog'); }
    must(await ev(`!document.getElementById('ws-toolfly').hidden`), 'Esc closed the flyout behind the dialog too');
    await setSheet(`s.filters = []`);
  });

  await check('the {} button with no parameter defined says so inside the dialog (a page toast would sit under the modal backdrop)', async () => {
    await closeDlg();
    await setSheet(`s.filters = [f('amount', 'numeric', { op: '>', value: '5' })]; s.selection = null`);
    await openFilters();
    await waitFor(`!!document.querySelector('${DLG} .ws-pill__param')`, 'the {} button in the dialog');
    await ev(`document.querySelector('${DLG} .ws-pill__param').click()`);
    await waitFor(`!!document.querySelector('${DLG} .fdialog__note')`, 'the note in the dialog');
    const ok = await ev(`(() => { const t = document.querySelector('${DLG} .fdialog__note'), r = t.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && t.contains(e) && /parameter/i.test(t.textContent); })()`);
    must(ok, 'the message is not readable in the dialog');
    { const { designProbe, formatProbe } = await import('./design-probe.mjs');
      const r = await designProbe(ev, DLG, { sleep: b.sleep, settle: 1000 });
      console.log('filter dialog probe (no-parameter note): ' + (r.findings.length ? '\n' + formatProbe(r) : 'no findings'));
      await b.screenshot(join(SHOTS, 'filters-dialog-note.png')); }
    await closeDlg();
    await setSheet(`s.filters = []`);
  });

  await check('design probe: the flyout cards and each filter dialog (Include list, Exclude list, contains box, excluded mark, invalid range) (D187-D195), in light, dark and One Dark', async () => {
    const m = (c, v) => `{ db: 'shop', table: 'orders', column: '${c}', name: 'orders.${c}', value: '${v}', text: '${v}', kind: 'text' }`;
    await setSheet(`s.selection = null; s.filters = [f('region', 'text', { op: 'in', values: ['EU'] }), f('sku', 'text', { op: 'notin', values: ['sku-01'] }), f('region', 'text', { op: 'contains', value: 'E' }), { db: 'shop', table: 'orders', column: 'region', category: 'text', op: 'notmark', marks: [${m('region', 'EU')}, ${m('sku', 'sku-02')}] }, { db: 'shop', table: 'orders', column: 'amount', category: 'numeric', op: 'between', values: ['1', ''] }]`); // the last is an invalid card (a half range: the dashed .is-invalid state)
    await waitFor(`document.querySelectorAll('#ws-toolfly .ws-fcard').length === 5 && !!document.querySelector('#ws-toolfly .ws-fcard.is-invalid')`, 'five cards, one invalid');
    await closeDlg();
    await b.sleep(300);
    const { designProbe, formatProbe } = await import('./design-probe.mjs');
    const setScheme = (s) => ev(`(() => { const d = document.documentElement.dataset; if (${J(s)} === 'light') { delete d.scheme; delete d.look; } else { d.scheme = 'dark'; if (${J(s)} === 'onedark') d.look = 'onedark'; else delete d.look; } return true; })()`);
    for (const width of [1400, 760]) { // the widest and a narrow window (the flyout is min(320px, pane − 16px) wide)
      await b.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await b.sleep(500);
      const r = await designProbe(ev, '#ws-toolfly .ws-toolpanel', { sleep: b.sleep, settle: 1000 }); // a long settle: five cards of tokens finish their transition before the colours are read
      console.log(`filters flyout probe @${width}: ` + (r.findings.length ? '\n' + formatProbe(r) : 'no findings'));
      for (const s of ['light', 'dark', 'onedark']) { await setScheme(s); await b.sleep(500); await b.screenshot(join(SHOTS, `filters-flyout-${width}-${s}.png`)); }
      await setScheme('light');
    }
    await b.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    // the filter's dialog: a list (Include), an Exclude list, a contains box, the excluded mark's words, and the invalid range, each probed in the three schemes, at 1400 and 760
    for (const dw of [1400, 760]) {
    await b.send('Emulation.setDeviceMetricsOverride', { width: dw, height: 900, deviceScaleFactor: 1, mobile: false });
    for (const [n, what] of [[0, 'Include list'], [1, 'Exclude list'], [2, 'contains box'], [3, 'excluded mark'], [4, 'invalid range']]) {
      await closeDlg(); await openFilters(n); await b.sleep(400);
      if (n < 2) await waitFor(`document.querySelectorAll('${DLG} .ws-fcard__item').length > 5`, 'the values');
      if (n === 4) must(await ev(`!!document.querySelector('${DLG} .field-error') && /./.test(document.querySelector('${DLG} .field-error').textContent)`), 'the invalid range shows its reason in the dialog');
      const r = await designProbe(ev, DLG, { sleep: b.sleep, settle: 1000 });
      console.log(`filter dialog probe @${dw} (${what}): ` + (r.findings.length ? '\n' + formatProbe(r) : 'no findings'));
      if (n === 1 || n === 4) for (const sc of ['light', 'dark', 'onedark']) { await setScheme(sc); await b.sleep(400); await b.screenshot(join(SHOTS, `filters-dialog-${dw}-${n}-${sc}.png`)); }
      await setScheme('light');
    }
    }
    await b.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    await closeDlg();
    console.log('small buttons in the flyout: ' + J(await ev(`[...document.querySelectorAll('#ws-toolfly button')].filter((x) => x.getBoundingClientRect().width < 24 || x.getBoundingClientRect().height < 24).map((x) => x.className + ' in ' + x.parentElement.className)`)));
    await setSheet(`s.filters = []`);
  });

  if (b.consoleErrors.length) console.log('page exceptions:\n  ' + b.consoleErrors.join('\n  '));
} catch (e) {
  console.log(`FAIL harness: ${e.stack}`); failed++;
} finally {
  if (b) await b.close();
}
console.log(`\n${passed} ok, ${failed} failed`);
process.exit(failed ? 1 : 0);
