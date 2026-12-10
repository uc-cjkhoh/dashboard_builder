// Browser checks for the selection bar (D192, replacing the card at the click of D180 / D184), the Filters flyout's member cards (D181, D187, D188) and the nested axis's field names and bands (D179), in real Chromium over CDP (tests/live/cdp.mjs), /api/* mocked.
// Region and channel on Columns, amount on Rows, a bar chart: a click on a mark selects it and docks a bar under the chart (in the status line's slot, the same height, so the chart never moves) naming each dimension value, then ONE Keep only / Exclude for the marks as a whole (D184);
// Ctrl / Cmd / Shift adds or removes a mark; Keep only saves one `in` list filter per key (exact only for every combination of the values) and the bar goes (D188); Exclude saves one filter per mark; Esc clears the highlight. Run:  node tests/live/selection-bar-ui.mjs
// (start the app first: cd src/DashboardBuilder && dotnet run --no-launch-profile --urls http://localhost:5180). Env: APP_URL, SHOTS_DIR, CDP_PORT, CHROME_BIN, SCHEME=dark.
import { launch } from './cdp.mjs';
import { NEW_CALC, PAGE_CHIP, relateTables } from './model.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.APP_URL ?? 'http://localhost:5180';
const SHOTS = process.env.SHOTS_DIR ?? join(tmpdir(), 'selection-card-ui-shots');
mkdirSync(SHOTS, { recursive: true });
const LOOK = process.env.LOOK === 'onedark' ? 'onedark' : '';
const SCHEME = LOOK || process.env.SCHEME === 'dark' ? 'dark' : 'light'; // SCHEME=dark loads the page in the dark scheme (set before load)

// ---- the mocked server ------------------------------------------------------------------------------------
const COLUMNS = {
  orders: [['amount', 'Float64', 'numeric'], ['qty', 'Int32', 'numeric'], ['region', 'String', 'text'], ['channel', 'String', 'text'], ['discount', 'Float64', 'numeric'], ['placed', 'DateTime', 'temporal']],
  customers: [['country', 'String', 'text']],
};
const REGIONS = ['APAC', 'EU', 'US', 'LATAM', 'MEA', 'CA', 'UK', 'JP'];
const DIMVALS = { region: REGIONS, channel: ['web', 'shop', 'app'], country: ['DE', 'FR'] };
const queries = [];     // every /api/query body, in order
let tables = ['orders', 'customers'];
function answer({ method, path, body }) {
  if (path === '/api/connection' && method === 'GET') return { json: { connected: false } };
  if (path === '/api/connection') return { json: { connected: true, host: 'mock-ch', port: 8443, user: 'default', secure: true, allowInvalidCert: false } };
  if (path === '/api/databases') return { json: ['shop'] };
  if (path === '/api/databases/shop/tables') return { json: tables };
  const m = path.match(/^\/api\/databases\/shop\/tables\/(\w+)\/columns$/);
  if (m && COLUMNS[m[1]]) return { json: COLUMNS[m[1]].map(([name, type, category]) => ({ name, type, category })) };
  if (/\/columns\/\w+\/distinct/.test(path)) return { json: REGIONS };
  if (path === '/api/query') {
    queries.push(body);
    const dims = [...(body.rowDimensions ?? []), ...(body.columnDimensions ?? [])];
    // every dimension has its own members; several dimensions give the full product (a group per pair), the way a group-by does
    const members = dims.map((d) => DIMVALS[d.column] ?? REGIONS);
    let combos = [[]];
    for (const m of members) combos = combos.flatMap((c) => m.map((x) => [...c, x]));
    const value = (m, i, r) => (m.column === 'discount' ? (r - Math.floor(combos.length / 2)) * 10 : 10 * (r + 1) + i); // `discount` crosses zero; the rest are positive
    return { json: {
      rowDimensions: (body.rowDimensions ?? []).map((d) => d.column), columnDimensions: (body.columnDimensions ?? []).map((d) => d.column),
      measures: (body.measures ?? []).map((_, i) => `v${i}`),
      rows: combos.map((keys, r) => ({ keys, values: (body.measures ?? []).map((m, i) => value(m, i, r)) })),
      truncated: false } };
  }
  return null;
}

// ---- tiny test runner ---------------------------------------------------------------------------------------
let failed = 0, passed = 0;
async function check(name, fn) {
  try { await fn(); console.log(`ok ${name}`); passed++; }
  catch (e) { console.log(`FAIL ${name}: ${e.message}`); failed++; }
}
const must = (cond, msg) => { if (!cond) throw new Error(msg); };
const J = JSON.stringify;
let b = null;
try {
  b = await launch({ port: process.env.CDP_PORT ? Number(process.env.CDP_PORT) : undefined });
  await b.mock(answer);
  const ev = (s) => b.evaluate(s);
  const waitFor = (s, label) => b.waitFor(s, { label });
  const toastText = () => ev(`(document.getElementById('toast').hidden ? '' : document.getElementById('toast').textContent)`);

  // page helpers: HTML5 drag-and-drop with a real DataTransfer, text lookup, dialog typing
  const installHelpers = () => ev(`(() => {
    window.__t = {
      chip: ${PAGE_CHIP},
      drag(chip, target) {
        const dt = new DataTransfer();
        chip.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
        target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
        target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
        chip.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
      },
      zone: (kind) => document.querySelector('.ws-shelf--' + kind + ' .ws-shelf__zone'),
      pills: (kind) => [...document.querySelectorAll('.ws-shelf--' + kind + ' .ws-pill')].map((p) => p.querySelector('.ws-pill__text')?.textContent),
      btn: (text, root = document) => [...root.querySelectorAll('button')].find((x) => x.textContent.trim() === text || x.getAttribute('aria-label') === text),
    };
    return true; })()`);
  const dragChip = (name, target) => ev(`(() => { const c = __t.chip(${J(name)}); if (!c) throw new Error('no field chip ${name}'); __t.drag(c, ${target}); return true; })()`);
  const pills = (kind) => ev(`__t.pills(${J(kind)})`);
  const dlg = `document.querySelector('dialog.calc-dialog[open]')`;
  const focusAndType = async (sel, text) => {
    await ev(`(() => { const e = document.querySelector(${J(sel)}); e.focus(); e.select?.(); return true; })()`);
    await b.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 });
    await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 });
    await b.type(text);
  };
  const openNewDialog = async () => {
    await ev(NEW_CALC);
    await waitFor(`${dlg} !== null`, 'calc dialog open');
  };
  const fillDialog = async (name, formula) => {
    await focusAndType('.calc-dialog input.input', name);
    await focusAndType('.calc-dialog textarea.formula', formula);
    await ev(`document.querySelector('.calc-dialog textarea.formula').blur()`);
  };
  const saveDisabled = () => ev(`[...${dlg}.querySelectorAll('.dialog__foot button')].find((x) => x.textContent === 'Save').disabled`);
  const saveDialog = async () => {
    await ev(`[...${dlg}.querySelectorAll('.dialog__foot button')].find((x) => x.textContent === 'Save').click()`);
    await waitFor(`${dlg} === null`, 'dialog closed after save');
  };
  const newCalc = async (name, formula) => { await openNewDialog(); await fillDialog(name, formula); await saveDialog(); };
  const calcMenu = async (name, item) => {
    await ev(`(() => { const c = __t.chip(${J(name)}); c.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 })); return true; })()`);
    await ev(`(() => { const c = __t.chip(${J(name)}); [...document.querySelectorAll('.ctx-menu .menu__item')].find((x) => x.textContent.trim() === ${J(item)}).click(); return true; })()`);
  };
  const confirmOpen = `[...document.querySelectorAll('dialog[open]')].find((d) => !d.classList.contains('calc-dialog') && !d.classList.contains('calc-manager'))`;
  const chartText = () => ev(`document.getElementById('ws-chart').textContent`);
  const canvasDrawn = () => ev(`!!document.querySelector('#ws-chart canvas, #ws-chart svg')`);
  const until = async (fn, label, timeout = 8000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > timeout) throw new Error(`timed out waiting for: ${label}`); await b.sleep(50); } };
  // Wait until no new /api/query has arrived for `quiet` ms (polling, not a fixed sleep).
  const settle = async (quiet = 300) => { let n = -1; for (let i = 0; i < 60 && n !== queries.length; i++) { n = queries.length; await b.sleep(quiet); } };
  const lastQuery = () => queries[queries.length - 1];
  const hasKey = (o, k) => J(o).includes(`"${k}"`);

  // ---- setup: connect, add the two tables, open a worksheet -----------------------------------------------------
  if (SCHEME === 'dark') await b.send('Page.addScriptToEvaluateOnNewDocument', { source: "new MutationObserver((_, o) => { if (document.documentElement) { document.documentElement.setAttribute('data-scheme', 'dark'); o.disconnect(); } }).observe(document, { childList: true })" }); // read at load
  await b.goto(APP + '/');
  await waitFor(`!!document.getElementById('conn-connect')`, 'app loaded');
  await ev(`(() => { document.getElementById('conn-host').value = 'mock-ch'; document.getElementById('conn-password').value = 'x'; document.getElementById('conn-connect').click(); return true; })()`);
  await waitFor(`document.querySelectorAll('.db-row[data-db]').length > 0`, 'databases listed');
  await ev(`(() => { for (const r of document.querySelectorAll('.db-row[data-db]')) if ((r.dataset.db === 'shop') !== (r.getAttribute('aria-expanded') === 'true')) r.click(); return true; })()`);
  await waitFor(`document.querySelectorAll('.table-chip').length === 2`, 'tables listed');
  for (const t of ['orders', 'customers'])
    await ev(`document.dispatchEvent(new CustomEvent('table:add', { detail: { db: 'shop', table: ${J(t)} } }))`);
  await waitFor(`document.querySelectorAll('.entity').length === 2 && [...document.querySelectorAll('.entity__status')].every((s) => s.hidden)`, 'both tables loaded');
  await relateTables(ev, waitFor, ['orders', 'region', 'customers', 'country']); // an unrelated table is held out of the field pane
  await ev(`document.querySelector('.tab-add').click(); document.querySelector('[data-new-tab=worksheet]').click()`);
  await waitFor(`!document.getElementById('worksheet-view').hidden`, 'worksheet open');
  await installHelpers();
  await waitFor(`!!__t.chip('region')`, 'field pane filled');
  const fly = `document.getElementById('ws-toolfly')`;
  const fmtTool = `document.querySelector('.ws-viewbar__btn[aria-label="Format"]')`;
  const tile = (key) => `document.querySelector('.ws-tool[data-tool="${key}"]')`;
  const chartType = async (name) => {
    await ev(`document.querySelector('.ws-pick--chart .ws-pick__btn').click()`);
    await ev(`[...document.querySelectorAll('.ws-charttypes .menu__item')].find((x) => x.textContent.trim() === ${J(name)}).click()`);
    await settle(500);
  };
  const closePanels = async () => {
    await ev(`(() => { document.querySelector('#ws-toolfly .iconbtn[aria-label="Close editor"]')?.click(); if (document.querySelector('.ws-format')) ${fmtTool}.click(); return true; })()`);
    await b.sleep(150);
  };
  const openTile = async (key) => {
    await closePanels();
    await ev(`${tile(key)}.click()`);
    await waitFor(`!!${fly} && !${fly}.hidden && !!${fly}.querySelector('.ws-toolpanel')`, `${key} flyout open`);
    await b.sleep(450); // the flyout's entry motion
  };
  const openFormat = async () => {
    await closePanels();
    await ev(`${fmtTool}.click()`);
    await waitFor(`!!document.querySelector('.ws-format')`, 'format open');
  };
  const labels = (root) => ev(`[...document.querySelectorAll('${root} .ws-fmt-field, ${root} .ws-fmt-check')].map((l) => l.textContent.trim())`);
  const has = async (root, label) => (await labels(root)).some((t) => t.includes(label));
  const inFly = (label) => has('#ws-toolfly', label);
  const inFormat = (label) => has('.ws-format', label);
  const quiet = (key) => ev(`${tile(key)}.classList.contains('is-quiet')`);
  const slotOnly = () => ev(`!!${fly}.querySelector('.ws-toolpanel > .ws-toolpanel__slot') && !${fly}.querySelector('.ws-flyedit')`);

  await ev(`${fmtTool}`); // the worksheet toolbar is there
  await dragChip('region', `__t.zone('columns')`);
  await dragChip('amount', `__t.zone('rows')`);
  await settle(700);
  await chartType('Bar');
  await dragChip('channel', `__t.zone('columns')`);
  await settle(700);
  await b.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
  await b.sleep(500);
  if (SCHEME === 'dark') { await ev(`document.documentElement.setAttribute('data-scheme', 'dark')`); await b.sleep(400); } // the one scheme switch the app's tokens answer to
  const shot = async (name) => writeFileSync(join(SHOTS, name), Buffer.from((await b.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const card = () => ev(`(() => { const c = document.getElementById('ws-selbar'); if (!c || c.hidden) return null; const r = c.getBoundingClientRect(); return { left: r.left, top: r.top, w: r.width, h: r.height, count: c.querySelector('.ws-selbar__count')?.textContent ?? '', what: c.querySelector('.ws-selbar__what')?.textContent ?? '', actions: [...c.querySelectorAll('.ws-selbar__btn')].map((x) => x.dataset.fk + (x.getAttribute('aria-disabled') === 'true' ? ':disabled' : '')) }; })()`);
  const filtersOf = () => J(lastQuery().filters.map((f) => [f.column, f.op, f.value]));
  const markPoint = (n) => ev(`(() => { const r = [...document.querySelectorAll('#ws-chart svg path')].filter((p) => { const b = p.getBoundingClientRect(); return b.width > 6 && b.height > 20 && b.width < 120; }); const p = r[${n}] ?? r[0]; const b = p.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  const CTRL = 2, SHIFT = 8; // Input.dispatchMouseEvent modifier bits (Alt 1, Ctrl 2, Meta 4, Shift 8)
  const click = async (p, modifiers = 0) => {
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, modifiers });
    await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1, modifiers });
    await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1, modifiers });
    await settle(500); await b.sleep(300);
  };
  let pt = null;

  await check('the nested axis names its fields (channel, region) in the gutter and shades alternate regions; no automatic X title', async () => {
    const t = await ev(`(() => { const inst = window.echarts.getInstanceByDom(document.querySelector('#ws-chart .ws-chart-canvas')); const o = inst.getOption(); const els = (o.graphic?.[0]?.elements ?? []); return { names: els.filter((e) => e.id.startsWith('nest-n-')).map((e) => e.style.text), bands: els.filter((e) => e.id.startsWith('nest-b-')).length, title: o.xAxis[0].name ?? null }; })()`);
    must(J(t.names) === J(['region', 'channel']) && t.bands >= 1 && !t.title, J(t));
  });
  await check('a click on a mark selects it and docks a bar: how many marks, one line of values (region and channel) and one Keep only / Exclude pair beside View data, nothing filtered yet', async () => {
    pt = await markPoint(4);
    await click(pt);
    const c = await card();
    must(c && c.count === '1 mark' && /region = .*channel = /.test(c.what), J(c));
    must(J(c.actions.slice(0, 3)) === J(['keep', 'exclude', 'data']), 'Keep only, Exclude and View data are offered for one mark: ' + J(c.actions));
    must(J(lastQuery().filters) === '[]', 'a plain highlight filtered: ' + filtersOf());
    await click(pt);
    must(!(await card()), 'the same mark again did not clear');
    await click(pt);
    const first = (await card()).what;
    await click(await markPoint(5));
    must((await card()).what !== first && (await card()).count === '1 mark', 'another mark (a plain click) did not replace the selection');
    await click(pt);
  });
  const filtersIn = () => J(lastQuery().filters.map((f) => [f.column, f.op, f.values ?? f.value]));
  const selNow = () => ev(`(async () => (await import('/features/Core/store.js')).activeWorksheet().sheet.selection ?? null)()`);
  const removeCard = async (i = 0) => { await ev(`document.querySelectorAll('#ws-toolfly .ws-fcard .ws-fcard__menu')[${i}].click()`); await waitFor(`!!document.querySelector('.ctx-menu')`, 'the card menu'); await ev(`[...document.querySelectorAll('.ctx-menu .menu__item')].find((x) => x.textContent.trim() === 'Remove filter').click()`); await settle(500); };
  const flyCards = () => ev(`[...document.querySelectorAll('#ws-toolfly .ws-fcard')].map((c) => ({ name: c.querySelector('.ws-fcard__name')?.textContent }))`); // a card is its name alone (D195)
  const DLG = 'dialog.fdialog[open]';
  const closeDlg = async () => { if (await ev(`!!document.querySelector('${DLG}')`)) { await ev(`(document.querySelector('${DLG} .dialog__foot .btn:not(.btn--primary):not(.btn--quiet)') ?? document.querySelector('${DLG} .dialog__foot .btn--primary')).click()`); await waitFor(`!document.querySelector('${DLG}')`, 'dialog closed'); } };
  const openCard = async (n) => { await closeDlg(); await ev(`document.querySelectorAll('#ws-toolfly .ws-fcard__main')[${n}].click()`); await waitFor(`!!document.querySelector('${DLG}')`, 'filter dialog'); };
  const dlgItems = () => ev(`(() => { const d = document.querySelector('${DLG}'); return { items: [...d.querySelectorAll('.ws-fcard__item')].map((i) => [i.textContent, i.querySelector('input').checked]) }; })()`);
  await check('Keep only saves one `in` filter per key and the selection goes with its bar; the Filters flyout opens on them', async () => {
    await ev(`document.querySelector('#ws-selbar [data-fk="keep"]').click()`); await settle(500);
    must(filtersIn() === J([['region', 'in', ['EU']], ['channel', 'in', ['app']]]), filtersIn());
    must(!(await card()) && (await selNow()) === null, 'the card or the selection stayed after Keep only (D188)');
    await waitFor(`!!${fly} && !${fly}.hidden && document.querySelectorAll('#ws-toolfly .ws-fcard').length === 2`, 'the flyout lists the two new filters as cards');
    must(await ev(`document.querySelectorAll('#ws-toolfly .ws-pill--mark, #ws-toolfly .ws-fcard--mark').length === 0`), 'a Selected mark pill or card is still there');
    await closePanels(); await settle(300);
    await click(await markPoint(0)); // the one bar left is just a fresh selection with its card: nothing reopens a closed card
    must(!!(await card()) && J((await card()).actions.slice(0, 2)) === J(['keep', 'exclude']), 'the second click did not open a fresh card');
    await ev(`document.querySelector('#ws-selbar [data-fk="clear"]').click()`); await settle(300);
    must(!(await card()) && filtersIn() === J([['region', 'in', ['EU']], ['channel', 'in', ['app']]]), 'clearing the highlight changed the filters');
  });
  await check('each filter card is its name; its modal (D200) lists every distinct value with a checkbox (ticked = selected), no "(All)" row', async () => {
    await openTile('filters');
    await waitFor(`document.querySelectorAll('#ws-toolfly .ws-fcard__main').length === 2`, 'two cards');
    must(await ev(`!document.querySelector('#ws-toolfly .ws-fcard__item, #ws-toolfly .ws-fcard__fold, #ws-toolfly .ws-fcard__members')`), 'the flyout still lists values or folds');
    const names = (await flyCards()).map((c) => c.name);
    const at = names.findIndex((n) => /region/.test(n));
    await openCard(at);
    await waitFor(`document.querySelectorAll('${DLG} .ws-fcard__item').length >= 5`, 'the member list loaded');
    const region = await dlgItems();
    must(region.items.length === 8 && !(await ev(`!!document.querySelector('${DLG} .ws-fcard__all')`)) && J(region.items.filter((i) => i[1]).map((i) => i[0])) === J(['EU']), 'region list: ' + J(region));
    await shot('selection-1-filters.png');
    { const { designProbe, formatProbe } = await import('./design-probe.mjs');
      const r = await designProbe(ev, DLG, { sleep: b.sleep });
      console.log('filter dialog probe: ' + (r.findings.length ? '\n' + formatProbe(r) : 'no findings')); }
    await closeDlg();
    { const { designProbe, formatProbe } = await import('./design-probe.mjs');
      const r = await designProbe(ev, '#ws-toolfly .ws-toolpanel', { sleep: b.sleep });
      console.log('filters flyout probe: ' + (r.findings.length ? '\n' + formatProbe(r) : 'no findings')); }
  });
  await check('removing the filters from the flyout leaves nothing behind: no card, no selection, no pill', async () => {
    await removeCard(0);
    await removeCard(0);
    must(!(await card()) && (await selNow()) === null, 'the card or the selection came back: ' + J(await selNow()));
    must((await ev(`(async () => (await import('/features/Core/store.js')).activeWorksheet().sheet.filters.length)()`)) === 0, 'the sheet still holds a filter'); // the plain query is already cached, so there is no new request to read
    must(await ev(`document.querySelectorAll('#ws-toolfly .ws-fcard, #ws-toolfly .ws-pill--filter').length === 0`), 'a filter is still listed');
    await closePanels();
  });
  await check('Exclude on a mark of two values saves ONE excluded-mark filter (NOT (region AND channel)); the flyout names it; removing it leaves nothing behind (D189)', async () => {
    await click(pt);
    must(!!(await card()), 'the card did not open');
    await ev(`document.querySelector('#ws-selbar [data-fk="exclude"]').click()`); await settle(500);
    const f = lastQuery().filters;
    must(f.length === 1 && f[0].column === 'Exclude selected mark' && f[0].db === '' && f[0].calc.k === 'not' && f[0].calc.arg.op === 'and', 'the request: ' + J(f)); // never a != per key
    must(!(await card()) && (await selNow()) === null, 'the card or the selection stayed after Exclude');
    await waitFor(`!!${fly} && !${fly}.hidden && document.querySelectorAll('#ws-toolfly .ws-fcard').length === 1`, 'the flyout lists the excluded mark');
    must(/^Excluded mark$/.test(await ev(`document.querySelector('#ws-toolfly .ws-fcard__main').textContent.trim()`)), 'the card is its name alone');
    await openCard(0);
    const text = await ev(`document.querySelector('${DLG}').textContent.replace(/\\s+/g, ' ').trim()`);
    must(/Excluded mark/.test(text) && /region = EU/.test(text) && /channel = app/.test(text), text);
    await closeDlg();
    await removeCard(0);
    must(!(await card()) && (await selNow()) === null && (await ev(`(async () => (await import('/features/Core/store.js')).activeWorksheet().sheet.filters.length)()`)) === 0, 'something came back');
    await closePanels();
  });
  await check('Keep only on a second mark folds into the field\'s own list (Keep only replaces) and never shows a second card on one field', async () => {
    await click(pt);
    await ev(`document.querySelector('#ws-selbar [data-fk="keep"]').click()`); await settle(500);
    await click(await markPoint(5));
    await ev(`document.querySelector('#ws-selbar [data-fk="keep"]').click()`); await settle(500);
    const names = (await flyCards()).map((c) => c.name);
    must(names.length === 2 && new Set(names).size === 2, 'a field shows more than one card: ' + J(names));
    await removeCard(0);
    await removeCard(0);
    await closePanels();
  });
  const box = () => ev(`(() => { const r = document.getElementById('ws-chart').getBoundingClientRect(), sb = document.getElementById('ws-statusbar'), bar = document.getElementById('ws-selbar'); return { top: r.top, h: r.height, status: !sb.hidden, bar: !bar.hidden, sh: sb.hidden ? null : sb.getBoundingClientRect().height, bh: bar.hidden ? null : bar.getBoundingClientRect().height }; })()`);
  await check('the bar takes the status line\'s slot at the same height: selecting a mark never moves the chart', async () => {
    await ev(`document.querySelector('#ws-selbar [data-fk="clear"]')?.click()`); await settle(400);
    const before = await box();
    must(before.status && !before.bar, 'with nothing selected the status line shows alone: ' + J(before));
    await click(await markPoint(4));
    const after = await box();
    must(!after.status && after.bar, 'with a mark selected the bar replaces the status line: ' + J(after));
    must(Math.abs(before.h - after.h) < 0.5 && Math.abs(before.top - after.top) < 0.5, 'the chart moved: ' + J([before, after]));
    must(Math.abs(before.sh - after.bh) < 0.5, 'the bar and the status line differ in height: ' + J([before, after]));
    await shot('selection-0b-bar.png');
    const { designProbe, formatProbe } = await import('./design-probe.mjs');
    const r = await designProbe(ev, '#ws-selbar', { sleep: b.sleep });
    console.log('selection bar probe: ' + (r.findings.length ? '\n' + formatProbe(r) : 'no findings'));
  });
  // every control of the bar sits inside the bar AND inside the chart card (an ancestor clips what runs out, so the bar's own width proves nothing), and nothing inside is clipped
  const fits = () => ev(`(() => { const bar = document.getElementById('ws-selbar'), card = bar.closest('.ws-chart-card'), br = bar.getBoundingClientRect(), cr = card.getBoundingClientRect(), acts = bar.querySelector('.ws-selbar__acts'); const out = [...bar.querySelectorAll('button')].map((x) => { const r = x.getBoundingClientRect(); return { fk: x.dataset.fk, w: Math.round(r.width), inBar: r.left >= br.left - 0.5 && r.right <= br.right + 0.5, inCard: r.left >= cr.left - 0.5 && r.right <= cr.right + 0.5 }; }); return { bar: [Math.round(br.width), Math.round(cr.width)], clear: out.find((x) => x.fk === 'clear') ?? null, bad: out.filter((x) => !x.inBar || !x.inCard || x.w < 24).map((x) => x.fk), clipped: acts.scrollWidth > acts.clientWidth + 0.5, labelHidden: getComputedStyle(bar.querySelector('.ws-selbar__label')).display === 'none', sw: document.documentElement.scrollWidth, vw: innerWidth, name: bar.querySelector('[data-fk="keep"]').getAttribute('aria-label') }; })()`);
  const seedSelection = async () => { await ev(`(async () => { const st = await import('/features/Core/store.js'); const w = st.activeWorksheet(); const m = (c, v) => ({ db: 'shop', table: 'orders', column: c, name: 'orders.' + c, value: v, text: v, kind: 'text' }); st.updateSheet(w.id, { ...w.sheet, selection: { db: 'shop', table: 'orders', column: 'region', value: 'EU', label: 'orders.region = EU, orders.channel = app', marks: [m('region', 'EU'), m('channel', 'app')], at: null } }); return true; })()`); await settle(500); };
  await check('the bar fits the CARD at every width: labels while the card is over 640 px, icons (named, titled) at or under it, the clear button always there and nothing clipped or scrolling sideways', async () => {
    await ev(`document.querySelector('#ws-selbar [data-fk="clear"]')?.click()`); await settle(300);
    await click(await markPoint(4));
    let f = await fits();
    must(!f.labelHidden && f.bad.length === 0 && !f.clipped && f.clear, 'at 1400 the labelled bar does not fit its card: ' + J(f));
    await ev(`document.querySelector('#ws-selbar [data-fk="clear"]')?.click()`); await settle(300);
    for (const [w, h] of [[1000, 900], [800, 900], [420, 900]]) {
      await b.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await b.sleep(600);
      await seedSelection();
      f = await fits();
      must(f.clear && f.bad.length === 0 && !f.clipped && f.sw <= f.vw, `at ${w} px a control runs out of the bar or the card (or the page scrolls sideways): ` + J(f));
      must(f.labelHidden === (f.bar[1] <= 640) && f.name === 'Keep only', `at ${w} px (card ${f.bar[1]} px) the labels are not hidden exactly when the card is 640 px or less, or an action lost its name: ` + J(f));
      const { designProbe, formatProbe } = await import('./design-probe.mjs');
      const nr = await designProbe(ev, '#ws-selbar', { sleep: b.sleep });
      console.log(`selection bar probe @${w}: ` + (nr.findings.length ? '\n' + formatProbe(nr) : 'no findings'));
      if (w === 420) await shot('selection-0c-bar-narrow.png');
      await ev(`document.querySelector('#ws-selbar [data-fk="clear"]')?.click()`); await settle(300);
    }
    await b.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    await b.sleep(600);
    pt = await markPoint(4); // the layout may have moved with the window: find the mark again
    await click(pt); // open again for the checks below
    must(!!(await card()), 'the bar did not reselect');
  });
  await check('Esc clears the selection from the page or the chart; a control in something else keeps its own Esc', async () => {
    await ev(`document.activeElement?.blur?.()`);
    await b.key('Escape', { vk: 27 }); await settle(500);
    must(!(await card()), 'Esc with nothing focused did not clear the selection');
    await click(pt);
    await ev(`(() => { const i = document.createElement('input'); i.id = 'tmp-esc'; document.body.append(i); i.focus(); })()`);
    await b.key('Escape', { vk: 27 }); await b.sleep(300);
    must(!!(await card()), 'Esc inside an unrelated field cleared the selection');
    await ev(`document.getElementById('tmp-esc')?.remove(); document.querySelector('#ws-selbar [data-fk="keep"]').focus()`);
    await b.key('Escape', { vk: 27 }); await settle(500);
    must(!(await card()), 'Esc inside the bar did not clear the selection');
  });
  // which mark is where: click each bar and read what it selects, so the checks below pick marks by their values (the picker skips bars too short to click, so an index is no region)
  const survey = async () => {
    const out = [];
    for (let i = 0; i < 14; i++) {
      const p = await markPoint(i); await click(p);
      const sel = await selNow();
      if (sel) { out.push({ p, region: sel.marks.find((m) => m.column === 'region')?.text, channel: sel.marks.find((m) => m.column === 'channel')?.text }); await click(p); } // the same mark again clears
    }
    return out;
  };
  const pick = (all) => { // two marks of one region (a grid of 1 x 2) and one of another region
    const a1 = all[0], a2 = all.find((m) => m !== a1 && m.region === a1.region), other = all.find((m) => m.region !== a1.region);
    return { a1, a2, other, third: all.find((m) => m !== a1 && m !== a2 && m !== other && m.region === other.region) };
  };
  const marksNow = async () => { const sel = await selNow(); return sel ? [sel, ...(sel.also ?? [])].map((x) => x.marks.map((m) => m.text).join('/')) : []; };
  // how many bars the chart draws faded (the unselected ones, selection-dim.js) out of how many it draws
  const dimmed = () => ev(`(() => { const o = window.echarts.getInstanceByDom(document.querySelector('#ws-chart .ws-chart-canvas')).getOption(); const d = o.series?.[0]?.data ?? []; return { n: d.length, dimmed: d.filter((x) => x && typeof x === 'object' && x.itemStyle && x.itemStyle.opacity < 1).length }; })()`);
  await check('Ctrl / Cmd / Shift adds a mark and takes it out again; a plain click on another mark replaces the selection', async () => {
    const { a1, a2, other } = pick(await survey());
    must(a1 && a2 && other, 'the chart does not offer two marks of one region and one of another');
    await click(a1.p);
    await click(a2.p, CTRL);
    let c = await card();
    must(c.count === '2 marks' && (await marksNow()).length === 2, 'Ctrl click did not add a second mark: ' + J([c, await marksNow()]));
    let dm = await dimmed();
    must(dm.n > 2 && dm.dimmed === dm.n - 2, 'the two selected bars stay at full strength and every other fades: ' + J(dm));
    must(!c.actions.includes('data') && c.actions.includes('keep') && c.actions.includes('exclude'), 'View data is for one mark only: ' + J(c.actions));
    must(new RegExp('region = ' + a1.region).test(c.what) && !/·.*·/.test(c.what), 'two marks of one region read as one region and two channels: ' + c.what);
    await click(a2.p, SHIFT);
    c = await card();
    must(c.count === '1 mark' && c.actions.includes('data'), 'Shift click on a selected mark did not take it out: ' + J(c));
    dm = await dimmed();
    must(dm.dimmed === dm.n - 1, 'one selected bar stays at full strength: ' + J(dm));
    await click(a2.p, SHIFT);
    must((await card()).count === '2 marks', 'Shift click did not add it back');
    await click(other.p, CTRL);
    must((await card()).count === '3 marks', 'a third mark was not added: ' + J(await card()));
    await click(other.p);
    c = await card();
    must(c.count === '1 mark' && (await marksNow()).length === 1, 'a plain click on a mark of a several-mark selection did not make it the only one: ' + J(c));
    await shot('selection-0d-multi.png');
    await ev(`document.querySelector('#ws-selbar [data-fk="clear"]')?.click()`); await settle(300);
    must((await dimmed()).dimmed === 0, 'clearing the selection left bars faded');
  });
  await check('Keep only on several marks is exact: refused (with the reason) unless the marks are every combination of their values; then one list per key', async () => {
    const { a1, a2, other } = pick(await survey());
    await click(a1.p);
    await click(a2.p, CTRL);
    await click(other.p, CTRL); // two marks of one region and one of another: two regions x two or three channels would be kept, only 3 marks selected
    let c = await card();
    must(c.actions.includes('keep:disabled') && c.actions.includes('exclude'), 'Keep only is not marked unavailable for a non-grid: ' + J(c));
    await ev(`document.querySelector('#ws-selbar [data-fk="keep"]').click()`); await b.sleep(300);
    const toast = await ev(`(document.getElementById('toast').hidden ? '' : document.getElementById('toast').textContent)`);
    const before = filtersIn();
    must(/every combination/.test(toast) && (await card()), 'pressing the unavailable Keep only did not say why, or cleared the selection: ' + toast);
    await click(other.p, SHIFT); // back to the two marks of one region: a grid of 1 x 2
    c = await card();
    must(c.count === '2 marks' && !c.actions.includes('keep:disabled'), 'the grid of two marks did not enable Keep only: ' + J(c));
    const channels = (await marksNow()).map((m) => m.split('/')[1]);
    await ev(`document.querySelector('#ws-selbar [data-fk="keep"]').click()`); await settle(500);
    must(filtersIn() === J([['region', 'in', [a1.region]], ['channel', 'in', channels]]), filtersIn() + ' vs ' + J(channels) + ' (before: ' + before + ')');
    must(!(await card()) && (await selNow()) === null, 'the bar or the selection stayed after Keep only (D188)');
    await waitFor(`!!${fly} && !${fly}.hidden`, "the flyout is open on the new filters"); await removeCard(0); await removeCard(0); await closePanels();
  });
  await check('Exclude on several marks of two values is one excluded-mark filter per mark', async () => {
    const { a1, other } = pick(await survey());
    await click(a1.p);
    await click(other.p, CTRL);
    await ev(`document.querySelector('#ws-selbar [data-fk="exclude"]').click()`); await settle(500);
    const f = lastQuery().filters;
    must(f.length === 2 && f.every((x) => x.column === 'Exclude selected mark' && x.calc.k === 'not'), 'the request: ' + J(f));
    must(!(await card()) && (await selNow()) === null, 'the bar or the selection stayed after Exclude');
    await waitFor(`!!${fly} && !${fly}.hidden`, "the flyout is open on the new filters"); await removeCard(0); await removeCard(0); await closePanels();
    must((await ev(`(async () => (await import('/features/Core/store.js')).activeWorksheet().sheet.filters.length)()`)) === 0, 'a filter came back');
  });
} finally { await b?.close?.(); }
console.log(`\n${passed} ok, ${failed} failed`);
process.exit(failed ? 1 : 0);
