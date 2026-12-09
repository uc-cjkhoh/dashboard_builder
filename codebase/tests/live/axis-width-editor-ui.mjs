// Browser check for the Y-axis width handle through the real worksheet editor (D193): the real dev app (APP_URL, default http://localhost:5287) in headless
// Chromium (tests/live/cdp.mjs), every /api/* call answered by a mock. Builds a vertical bar, drags the handle, changes Format, and reads the saved sheet. Run: node tests/live/axis-width-editor-ui.mjs
// (start the app first: cd src/DashboardBuilder && dotnet run --no-launch-profile --urls http://localhost:5287 ; stop it with fuser -k 5287/tcp)
// Env: APP_URL, SHOTS_DIR, CDP_PORT, CHROME_BIN.

import { launch } from './cdp.mjs';
import { NEW_CALC, PAGE_CHIP, relateTables } from './model.mjs';
import { designProbe, formatProbe } from './design-probe.mjs';
import { writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.APP_URL ?? 'http://localhost:5287';
const SHOTS = process.env.SHOTS_DIR ?? join(tmpdir(), 'axis-width-editor-shots');
mkdirSync(SHOTS, { recursive: true });

// ---- the mocked server ------------------------------------------------------------------------------------
const COLUMNS = {
  orders: [['amount', 'Float64', 'numeric'], ['qty', 'Int32', 'numeric'], ['region', 'String', 'text'], ['discount', 'Float64', 'numeric'], ['channel', 'String', 'text'], ['placed', 'DateTime', 'temporal']],
  customers: [['country', 'String', 'text']],
};
const REGIONS = ['APAC', 'EU', 'US'];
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
    const nd = dims.length;
    const combos = nd >= 2 ? REGIONS.flatMap((a) => REGIONS.map((c) => [a, c])) : dims.length ? REGIONS.map((a) => [a]) : [[]];
    return { json: {
      rowDimensions: (body.rowDimensions ?? []).map((d) => d.column), columnDimensions: (body.columnDimensions ?? []).map((d) => d.column),
      measures: (body.measures ?? []).map((_, i) => `v${i}`),
      rows: combos.map((keys, r) => ({ keys, values: (body.measures ?? []).map((_, i) => (i === 0 ? 10 * (r + 1) : 15 * (r + 1) + 5)) })),
      truncated: false } };
  }
  return null;
}

// ---- tiny test runner ---------------------------------------------------------------------------------------
let failed = 0, passed = 0;
async function check(name, fn) {
  try { await fn(); console.log(`ok ${name}`); passed++; }
  catch (e) { console.log(`FAIL ${name}: ${e.message}`); failed++; await globalThis.__failShot?.(name); }
}
const must = (cond, msg) => { if (!cond) throw new Error(msg); };
const J = JSON.stringify;

let wbDir = null, b = null;
try {
  wbDir = mkdtempSync(join(tmpdir(), 'calc-wb-'));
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

  const filterTool = `document.querySelector('.ws-tool[aria-label^="Filters"]')`;
  const opSelect = `document.querySelector('select[aria-label^="Filter operator for"]')`;
  const shot = async (name) => { try { writeFileSync(join(SHOTS, name), Buffer.from((await b.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); } catch { /* optional */ } };

  const fmtTool = `document.querySelector('.ws-viewbar__btn[aria-label="Format"]')`;
  const setType = async (label) => {
    await ev(`document.querySelector('.ws-pick--chart .ws-pick__btn').click()`);
    await ev(`[...document.querySelectorAll('.ws-charttypes .menu__item')].find((x) => x.textContent.trim() === ${J(label)}).click()`);
    await settle(400);
  };
  const opt = () => ev(`window.echarts.getInstanceByDom(document.querySelector('.ws-chart-canvas')).getOption()`);
  const openFormat = async () => {
    if (!(await ev(`!!document.querySelector('.ws-format')`))) await ev(`${fmtTool}.click()`);
    await waitFor(`!!document.querySelector('.ws-format')`, 'format panel');
  };
  // Line style moved to the Path tile's flyout (D151); Format and a flyout are never open together, so a helper opens the panel that holds its label (everything else stays in Format).
  const FLY_OF = { 'Line style': 'path' };
  const flyOpen = (k) => ev(`!!document.querySelector('#ws-toolfly:not([hidden]) #ws-toolpanel-${k}')`);
  const ensure = async (label) => {
    const k = FLY_OF[label];
    if (!k) return openFormat();
    if (!(await flyOpen(k))) await ev(`document.querySelector('.ws-tool[data-tool="${k}"]').click()`);
    await waitFor(`!!document.querySelector('#ws-toolfly:not([hidden]) #ws-toolpanel-${k}')`, `${k} flyout open`); await settle(150);
  };
  const pick = async (label, value) => {
    await ensure(label);
    await ev(`(() => { const s = [...document.querySelectorAll('.ws-fmt-field')].find((l) => l.querySelector('.ws-fmt-label').textContent === ${J(label)}).querySelector('select'); s.value = ${J(value)}; s.dispatchEvent(new Event('change')); return true; })()`);
    await settle(400);
  };
  const hasField = async (label) => { await ensure(label); return ev(`[...document.querySelectorAll('.ws-fmt-field')].some((l) => l.querySelector('.ws-fmt-label').textContent === ${J(label)})`); };
  const theme = async (t) => { await ev(`document.documentElement.setAttribute('data-scheme', ${J(t)})`); await settle(500); };
  const chartReady = () => waitFor(`!!document.querySelector('.ws-chart-canvas') && !!window.echarts.getInstanceByDom(document.querySelector('.ws-chart-canvas'))`, 'chart drawn');

const near = (a, c, t, m) => must(Math.abs(a - c) <= t, `${m}: ${a} vs ${c}`);

  const mouse = (type, x, y, extra = {}) => b.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra });
  const handleBox = () => ev(`(() => { const h = document.querySelector('.ws-axis-resizer'); if (!h) return null; const r = h.getBoundingClientRect(); return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }; })()`);
  const plotX = () => ev(`(() => { const c = document.querySelector('.ws-chart-canvas'); const r = window.echarts.getInstanceByDom(c).getModel().getComponent('grid', 0).coordinateSystem.getRect(); return r.x; })()`);
  const savedWidth = async () => ev(`(async () => { const st = await import('/features/Core/store.js'); return st.activeWorksheet()?.sheet.format.yAxisWidth ?? null; })()`);
  const drag = async (dx) => {
    const h = await handleBox(); must(h, 'no handle in the editor');
    await mouse('mouseMoved', h.x, h.y); await mouse('mousePressed', h.x, h.y);
    await mouse('mouseMoved', h.x + dx / 2, h.y); await mouse('mouseMoved', h.x + dx, h.y); await mouse('mouseReleased', h.x + dx, h.y);
    await settle(400); await chartReady();
  };

  await check('a vertical bar in the editor has the handle; dragging it saves one yAxisWidth into the active worksheet and redraws', async () => {
    await dragChip('region', `__t.zone('columns')`);
    await dragChip('amount', `__t.zone('rows')`);
    await settle(400);
    await setType('Bar'); await chartReady();
    must(await ev(`!!document.querySelector('.ws-axis-resizer')`), 'no handle on a vertical bar in the editor');
    const x0 = await plotX();
    must((await savedWidth()) === null, 'a width saved before any drag');
    await drag(80);
    const w = await savedWidth(); must(Number.isInteger(w) && w > 24, `saved ${w}`);
    must(Math.abs((await plotX()) - (x0 + 80)) <= 3, `plot moved ${(await plotX()) - x0}px for an 80px drag`);
    must(await ev(`!!document.querySelector('.ws-axis-resizer')`), 'handle gone after the redraw');
    await shot('axis-width-dragged.png');
  });

  await check('a later Format change keeps the dragged width (the panel was not holding the old format)', async () => {
    const w0 = await savedWidth(), x0 = await plotX();
    await pick('Legend', 'top'); await chartReady();
    must((await savedWidth()) === w0, `Legend change dropped the width: ${await savedWidth()}`);
    near(await plotX(), x0, 3, 'plot after Legend');
    await pick('Legend', 'auto'); await chartReady();
    must((await savedWidth()) === w0, 'width lost after Legend → Auto');
  });

  await check('a plain click saves nothing; double-click returns to automatic and drops the key', async () => {
    const h = await handleBox(); const w0 = await savedWidth();
    await mouse('mouseMoved', h.x, h.y); await mouse('mousePressed', h.x, h.y); await mouse('mouseReleased', h.x, h.y); await settle(300);
    must((await savedWidth()) === w0, 'a click changed the saved width');
    const g = await handleBox();
    for (const i of [1, 2]) { await mouse('mousePressed', g.x, g.y, { clickCount: i }); await mouse('mouseReleased', g.x, g.y, { clickCount: i }); }
    await settle(400); await chartReady();
    must((await savedWidth()) === null, `still saved: ${await savedWidth()}`);
  });

  await check('the key is in the saved sheet\'s format, and a switch to a line chart keeps the handle', async () => {
    await drag(60);
    const w = await savedWidth(); must(Number.isInteger(w), 'no width saved');
    const json = await ev(`(async () => { const st = await import('/features/Core/store.js'); return JSON.stringify(st.activeWorksheet().sheet.format); })()`);
    must(json.includes('"yAxisWidth"'), 'format lost the key');
    await setType('Line'); await chartReady();
    must(await ev(`!!document.querySelector('.ws-axis-resizer')`), 'a line chart keeps the handle');
  });
  await check('the handle is a quiet 6px strip on the plot edge: the accent line shows on focus, in light and dark (design probe)', async () => {
    await setType('Bar'); await chartReady();
    await ev(`document.querySelector('.ws-axis-resizer').focus()`);
    const line = () => ev(`getComputedStyle(document.querySelector('.ws-axis-resizer'), '::after').backgroundColor`);
    const lit = await line(); must(lit !== 'rgba(0, 0, 0, 0)', `no accent line on focus: ${lit}`);
    await shot('axis-width-focus-light.png');
    await theme('dark'); await ev(`document.querySelector('.ws-axis-resizer').focus()`); await shot('axis-width-focus-dark.png');
    must((await line()) !== 'rgba(0, 0, 0, 0)', 'no accent line in dark'); await theme('light');
    console.log(formatProbe(await designProbe(ev, '.ws-axis-resizer', { sleep: b.sleep })));
  });
  if (b.consoleErrors.length) console.log('page exceptions:\n  ' + b.consoleErrors.join('\n  '));
} catch (e) {
  console.log(`FAIL harness: ${e.stack}`); failed++;
} finally {
  if (b) await b.close();
  if (wbDir) rmSync(wbDir, { recursive: true, force: true });
}
console.log(`\n${passed} ok, ${failed} failed`);
process.exit(failed ? 1 : 0);

