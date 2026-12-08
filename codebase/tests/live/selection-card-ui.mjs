// Browser checks for the selection card (D180), the Filters flyout's member cards (D181, D187, D188) and the nested axis's field names and bands (D179), in real Chromium over CDP (tests/live/cdp.mjs), /api/* mocked.
// Region and channel on Columns, amount on Rows, a bar chart: a click on a mark opens a card at the click listing each dimension value, then ONE Keep only / Exclude for the whole mark (D184); Keep only saves one `in` list filter per key and the card goes (D188);
// the Filters flyout lists each as a foldable checklist; Esc inside the card clears the highlight. Run:  node tests/live/selection-card-ui.mjs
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
  const card = () => ev(`(() => { const c = document.querySelector('.ws-select--card'); if (!c) return null; const r = c.getBoundingClientRect(); return { left: r.left, top: r.top, w: r.width, h: r.height, rows: [...c.querySelectorAll('.ws-select__what')].map((x) => x.textContent), actions: [...c.querySelectorAll('.ws-select__btn')].map((x) => x.dataset.fk + (x.disabled ? ':disabled' : '')), pressed: [...c.querySelectorAll('.ws-select__btn')].map((x) => x.getAttribute('aria-pressed')) }; })()`);
  const filtersOf = () => J(lastQuery().filters.map((f) => [f.column, f.op, f.value]));
  const markPoint = (n) => ev(`(() => { const r = [...document.querySelectorAll('#ws-chart svg path')].filter((p) => { const b = p.getBoundingClientRect(); return b.width > 6 && b.height > 20 && b.width < 120; }); const p = r[${n}] ?? r[0]; const b = p.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  const click = async (p) => {
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y });
    await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
    await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
    await settle(500); await b.sleep(300);
  };
  let pt = null;

  await check('the nested axis names its fields (channel, region) in the gutter and shades alternate regions; no automatic X title', async () => {
    const t = await ev(`(() => { const inst = window.echarts.getInstanceByDom(document.querySelector('#ws-chart .ws-chart-canvas')); const o = inst.getOption(); const els = (o.graphic?.[0]?.elements ?? []); return { names: els.filter((e) => e.id.startsWith('nest-n-')).map((e) => e.style.text), bands: els.filter((e) => e.id.startsWith('nest-b-')).length, title: o.xAxis[0].name ?? null }; })()`);
    must(J(t.names) === J(['region', 'channel']) && t.bands >= 1 && !t.title, J(t));
  });
  await check('a click on a mark opens a card at the click: a line per key (region and channel) and one Keep only / Exclude pair, nothing filtered yet', async () => {
    pt = await markPoint(4);
    await click(pt);
    const c = await card();
    must(c && c.rows.length === 2 && /region/.test(c.rows[0]) && /channel/.test(c.rows[1]), J(c));
    must(c.pressed.every((x) => x === null), 'a button holds a pressed state (the choice is applied at once, D188): ' + J(c.pressed));
    must(J(c.actions.slice(0, 2)) === J(['keep', 'exclude']), 'Keep only and Exclude both offered for a mark of two values: ' + J(c.actions));
    must(J(lastQuery().filters) === '[]', 'a plain highlight filtered: ' + filtersOf());
    must(Math.abs(c.left - (pt.x + 12)) <= 1 || Math.abs(c.left + c.w - (pt.x - 12)) <= 1, `the card is not beside the click: ${c.left} vs ${pt.x}`);
    must(c.left >= 0 && c.top >= 0 && c.left + c.w <= 1400 && c.top + c.h <= 900, 'the card runs out of the window: ' + J(c));
    must(await ev(`document.querySelector('.ws-select--card').parentElement.id === 'worksheet-view'`), 'the card is not in the worksheet view');
    await shot('selection-0-card.png');
  });
  const filtersIn = () => J(lastQuery().filters.map((f) => [f.column, f.op, f.values ?? f.value]));
  const selNow = () => ev(`(async () => (await import('/features/Core/store.js')).activeWorksheet().sheet.selection ?? null)()`);
  const removeCard = async (i = 0) => { await ev(`document.querySelectorAll('#ws-toolfly .ws-fcard .ws-fcard__menu')[${i}].click()`); await waitFor(`!!document.querySelector('.ctx-menu')`, 'the card menu'); await ev(`[...document.querySelectorAll('.ctx-menu .menu__item')].find((x) => x.textContent.trim() === 'Remove filter').click()`); await settle(500); };
  const flyCards = () => ev(`[...document.querySelectorAll('#ws-toolfly .ws-fcard')].map((c) => ({ name: c.querySelector('.ws-fcard__name')?.textContent, open: c.querySelector('.ws-fcard__fold')?.getAttribute('aria-expanded'), listHidden: c.querySelector('.ws-fcard__members')?.hidden, all: c.querySelector('.ws-fcard__all input')?.checked, items: [...c.querySelectorAll('.ws-fcard__item:not(.ws-fcard__all)')].map((i) => [i.textContent, i.querySelector('input').checked]) }))`);
  await check('Keep only saves one `in` filter per key and the selection goes with its card; the Filters flyout opens on them', async () => {
    await ev(`document.querySelector('.ws-select--card [data-fk="keep"]').click()`); await settle(500);
    must(filtersIn() === J([['region', 'in', ['EU']], ['channel', 'in', ['app']]]), filtersIn());
    must(!(await card()) && (await selNow()) === null, 'the card or the selection stayed after Keep only (D188)');
    await waitFor(`!!${fly} && !${fly}.hidden && document.querySelectorAll('#ws-toolfly .ws-fcard').length === 2`, 'the flyout lists the two new filters as cards');
    must(await ev(`document.querySelectorAll('#ws-toolfly .ws-pill--mark, #ws-toolfly .ws-fcard--mark').length === 0`), 'a Selected mark pill or card is still there');
    await closePanels(); await settle(300);
    await click(await markPoint(0)); // the one bar left is just a fresh selection with its card: nothing reopens a closed card
    must(!!(await card()) && J((await card()).actions.slice(0, 2)) === J(['keep', 'exclude']), 'the second click did not open a fresh card');
    await ev(`document.querySelector('.ws-select--card [data-fk="clear"]').click()`); await settle(300);
    must(!(await card()) && filtersIn() === J([['region', 'in', ['EU']], ['channel', 'in', ['app']]]), 'clearing the highlight changed the filters');
  });
  await check('each filter card lists "(All)" and every distinct value with a checkbox (ticked = selected) and folds with its chevron', async () => {
    await openTile('filters');
    await waitFor(`document.querySelectorAll('#ws-toolfly .ws-fcard__item').length >= 8`, 'the member lists loaded');
    const cards = await flyCards();
    const region = cards.find((c) => /region/.test(c.name));
    must(region.items.length === 8 && region.all === false && J(region.items.filter((i) => i[1]).map((i) => i[0])) === J(['EU']), 'region list: ' + J(region));
    must(cards.every((c) => c.open === 'true' && !c.listHidden), 'a card is not open by default: ' + J(cards));
    await ev(`document.querySelector('#ws-toolfly .ws-fcard__fold').click()`);
    let c2 = await flyCards();
    must(c2[0].open === 'false' && c2[0].listHidden === true && c2[1].open === 'true' && c2[1].listHidden === false, 'folding the first card: ' + J(c2));
    must(/^Expand/.test(await ev(`document.querySelector('#ws-toolfly .ws-fcard__fold').getAttribute('aria-label')`)), 'the folded chevron does not offer Expand');
    const n = queries.length;
    await ev(`document.querySelector('#ws-toolfly .ws-fcard__fold').click()`);
    c2 = await flyCards();
    must(c2[0].open === 'true' && c2[0].listHidden === false && queries.length === n, 'expanding the first card again: ' + J(c2) + ' (folding is no query)');
    await shot('selection-1-filters.png');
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
    await ev(`document.querySelector('.ws-select--card [data-fk="exclude"]').click()`); await settle(500);
    const f = lastQuery().filters;
    must(f.length === 1 && f[0].column === 'Exclude selected mark' && f[0].db === '' && f[0].calc.k === 'not' && f[0].calc.arg.op === 'and', 'the request: ' + J(f)); // never a != per key
    must(!(await card()) && (await selNow()) === null, 'the card or the selection stayed after Exclude');
    await waitFor(`!!${fly} && !${fly}.hidden && document.querySelectorAll('#ws-toolfly .ws-fcard').length === 1`, 'the flyout lists the excluded mark');
    const text = await ev(`document.querySelector('#ws-toolfly .ws-fcard').textContent.replace(/\\s+/g, ' ').trim()`);
    must(/Excluded mark/.test(text) && /region = EU/.test(text) && /channel = app/.test(text), text);
    await removeCard(0);
    must(!(await card()) && (await selNow()) === null && (await ev(`(async () => (await import('/features/Core/store.js')).activeWorksheet().sheet.filters.length)()`)) === 0, 'something came back');
    await closePanels();
  });
  await check('Keep only on a second mark folds into the field\'s own list (Keep only replaces) and never shows a second card on one field', async () => {
    await click(pt);
    await ev(`document.querySelector('.ws-select--card [data-fk="keep"]').click()`); await settle(500);
    await click(await markPoint(5));
    await ev(`document.querySelector('.ws-select--card [data-fk="keep"]').click()`); await settle(500);
    const names = (await flyCards()).map((c) => c.name);
    must(names.length === 2 && new Set(names).size === 2, 'a field shows more than one card: ' + J(names));
    await removeCard(0);
    await removeCard(0);
    await closePanels();
  });
  await check('the card is symmetric: one 16px inset on the rows and the footer, the \u2715 equally far from the top and the right corner, the actions equally far from both edges', async () => {
    await click(pt);
    must(!!(await card()), 'the card did not open');
    const m = await ev(`(() => { const c = document.querySelector('.ws-select--card'), cr = c.getBoundingClientRect(), g = (el) => getComputedStyle(el);
      const pad = (el) => [g(el).paddingTop, g(el).paddingRight, g(el).paddingBottom, g(el).paddingLeft];
      const x = c.querySelector('.ws-select__close svg').getBoundingClientRect();
      const btns = [...c.querySelectorAll('.ws-select__foot .ws-select__btn')].map((b) => b.getBoundingClientRect());
      return { rows: pad(c.querySelector('.ws-select__rows')), foot: pad(c.querySelector('.ws-select__foot')), top: x.top - cr.top, right: cr.right - x.right, head: !!c.querySelector('.ws-select__head, .ws-select__title'), btnL: Math.min(...btns.map((r) => r.left)) - cr.left, btnR: cr.right - Math.max(...btns.map((r) => r.right)) }; })()`);
    must(J(m.rows) === J(['16px', '40px', '16px', '16px']) && J(m.foot) === J(['16px', '16px', '16px', '16px']), J(m)); // the rows leave room on the right for the \u2715
    must(!m.head, 'a header or title is still there (D190): ' + J(m));
    must(Math.abs(m.top - m.right) <= 1.5, 'the \u2715 is not equally far from the top and the right edge: ' + J(m));
    must(Math.abs(m.btnL - m.btnR) <= 1.5 && Math.abs(m.btnL - 17) <= 1.5, 'the actions are not centred on the 16px inset: ' + J(m));
    await shot('selection-0b-symmetry.png');
    const { designProbe, formatProbe } = await import('./design-probe.mjs');
    const r = await designProbe(ev, '.ws-select--card', { sleep: b.sleep });
    console.log('selection card probe: ' + (r.findings.length ? '\n' + formatProbe(r) : 'no findings'));
    // a narrow window: the card is capped at the window's width less 32px and placed inside it (opened at that width, as a person would)
    await ev(`document.querySelector('.ws-select--card [data-fk="clear"]').click()`); await settle(300);
    await b.send('Emulation.setDeviceMetricsOverride', { width: 420, height: 900, deviceScaleFactor: 1, mobile: false });
    await b.sleep(600);
    await ev(`(async () => { const st = await import('/features/Core/store.js'); const w = st.activeWorksheet(); const m = (c, v) => ({ db: 'shop', table: 'orders', column: c, name: 'orders.' + c, value: v, text: v, kind: 'text' }); st.updateSheet(w.id, { ...w.sheet, selection: { db: 'shop', table: 'orders', column: 'region', value: 'EU', label: 'region = EU, channel = app', marks: [m('region', 'EU'), m('channel', 'app')], at: { x: 400, y: 300 } } }); return true; })()`); // a click near the right edge of the narrow window
    await settle(500);
    const box = await ev(`(() => { const r = document.querySelector('.ws-select--card')?.getBoundingClientRect(); return r ? [r.left, r.right, innerWidth] : null; })()`);
    must(box && box[0] >= 0 && box[1] <= box[2], 'the card is missing or runs out of a narrow window: ' + J(box));
    const nr = await designProbe(ev, '.ws-select--card', { sleep: b.sleep });
    console.log('selection card probe @420: ' + (nr.findings.length ? '\n' + formatProbe(nr) : 'no findings'));
    await ev(`document.querySelector('.ws-select--card [data-fk="clear"]')?.click()`); await settle(300);
    await b.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    await b.sleep(600);
    pt = await markPoint(4); // the layout may have moved with the window: find the mark again
    await click(pt); // open again for the checks below
    must(!!(await card()), 'the card did not reopen');
  });
  await check('Esc inside the card clears the selection; Esc elsewhere leaves it', async () => {
    await ev(`document.activeElement?.blur?.()`);
    await b.key('Escape', { vk: 27 }); await b.sleep(300);
    must(!!(await card()), 'Esc outside the card cleared it');
    await ev(`document.querySelector('.ws-select--card [data-fk="keep"]').focus()`);
    await b.key('Escape', { vk: 27 }); await settle(500);
    must(!(await card()), 'Esc inside the card did not clear it');
  });
  await check('a second click on the same mark clears; the same region on another channel is another mark', async () => {
    await click(pt);
    must(!!(await card()), 'the first click did not select');
    await click(pt);
    must(!(await card()), 'the same mark again did not clear');
    await click(pt);
    const first = (await card()).rows.join('|');
    await click(await markPoint(5));
    must((await card()).rows.join('|') !== first, 'another mark kept the same card');
  });
} finally { await b?.close?.(); }
console.log(`\n${passed} ok, ${failed} failed`);
process.exit(failed ? 1 : 0);
