// Browser checks for the Exclude (not in) filter, made in the filter modal (D200): the real dev app (APP_URL, default http://localhost:5180) in headless
// Chromium, driven over the DevTools protocol (tests/live/cdp.mjs), with every /api/* call answered by a mock —
// nothing reaches a ClickHouse. Run:  node tests/live/notin-ui.mjs   (start the app first:
//   cd src/DashboardBuilder && dotnet run --no-launch-profile --urls http://localhost:5180 ; stop it with fuser -k 5180/tcp)
// Env: APP_URL, SHOTS_DIR (screenshot folder), CDP_PORT (default: a free port), CHROME_BIN.
import { launch } from './cdp.mjs';
import { NEW_CALC, PAGE_CHIP, relateTables } from './model.mjs';
import { writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.APP_URL ?? 'http://localhost:5180';
const SHOTS = process.env.SHOTS_DIR ?? join(tmpdir(), 'notin-ui-shots');
mkdirSync(SHOTS, { recursive: true });

// ---- the mocked server ------------------------------------------------------------------------------------
const COLUMNS = {
  orders: [['amount', 'Float64', 'numeric'], ['qty', 'Int32', 'numeric'], ['region', 'String', 'text'], ['discount', 'Float64', 'numeric'], ['placed', 'DateTime', 'temporal']],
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
    const n = dims.length ? REGIONS.length : 1;
    return { json: {
      rowDimensions: (body.rowDimensions ?? []).map((d) => d.column), columnDimensions: (body.columnDimensions ?? []).map((d) => d.column),
      measures: (body.measures ?? []).map((_, i) => `v${i}`),
      rows: Array.from({ length: n }, (_, r) => ({ keys: dims.map(() => REGIONS[r]), values: (body.measures ?? []).map((_, i) => 10 * (r + 1) + i) })),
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
  const shot = async (name) => { try { writeFileSync(join(SHOTS, name), Buffer.from((await b.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); } catch { /* optional */ } };

  // D200: a drop (or a flyout card) opens the filter modal, a DRAFT: nothing reaches the sheet until OK / Apply. The General tab's Exclude box (`.fmodal__row input[type=checkbox]`) makes the list a "not in".
  const CARD = '#ws-toolfly .ws-fcard__main', DLG = 'dialog.fdialog[open]', ITEMS = `${DLG} .ws-fcard__item`;
  const btn = (t) => `[...document.querySelectorAll('${DLG} button')].find((x) => x.textContent === ${J(t)})`;
  const closed = () => waitFor(`!document.querySelector('${DLG}')`, 'the modal closed');
  const click = (t) => ev(`${btn(t)}.click()`);
  const closeDlg = async () => { if (await ev(`!!document.querySelector('${DLG}')`)) { await click('Cancel'); await closed(); } };
  const dropField = async (name) => { await closeDlg(); await ev(`(() => { __t.drag(__t.chip(${J(name)}), ${filterTool}); return true; })()`); await waitFor(`!!document.querySelector('${DLG}')`, 'the modal a drop opens'); };
  const openCard = async () => { await closeDlg(); if (!(await ev(`!!document.querySelector('${CARD}')`))) await ev(`document.querySelector('.ws-tool[data-tool="filters"]').click()`); await waitFor(`!!document.querySelector('${CARD}')`, 'filter card'); await ev(`document.querySelector('${CARD}').click()`); await waitFor(`!!document.querySelector('${DLG}')`, 'filter modal'); };
  const exclude = `${DLG} .fmodal__row input[type=checkbox]`;
  const sheetFilters = () => ev(`import('/features/Core/store.js').then((m) => JSON.stringify(m.activeWorksheet().sheet.filters.map((f) => [f.op, f.values])))`).then(JSON.parse); // the sheet, not the last request: an identical query is served from the cache

  await check('not in: pick two members and Exclude, OK makes the card, the query carries op notin with both values', async () => {
    await dragChip('region', `__t.zone('rows')`);
    await dragChip('amount', `__t.zone('columns')`);
    await settle();
    await dropField('region');
    await waitFor(`document.querySelectorAll('${ITEMS}').length === 3 && document.querySelector('${ITEMS}').textContent.trim() === 'APAC'`, 'members listed (in the modal)');
    must(!(await ev(`!!document.querySelector('${CARD}')`)) && J(await sheetFilters()) === '[]', 'a drop makes no filter and no card until it is applied');
    must(!(await ev(`document.querySelector('${exclude}').checked`)), 'Exclude starts off');
    queries.length = 0;
    await ev(`(() => { const r = document.querySelectorAll('${ITEMS} input'); r[0].click(); r[2].click(); document.querySelector('${exclude}').click(); return true; })()`);
    must(J(await sheetFilters()) === '[]', 'ticking changes only the draft');
    await click('OK'); await closed();
    await settle(400);
    must(await ev(`!!document.querySelector('${CARD}')`), 'OK makes the filter card');
    const f = (lastQuery()?.filters ?? [])[0];
    must(f && f.op === 'notin' && J(f.values) === J(['APAC', 'US']), `filter sent: ${J(f)}`);
    await shot('notin-light.png');
  });

  await check('not in: survives a re-open with the same selection and Exclude', async () => {
    await openCard();
    await waitFor(`document.querySelectorAll('${ITEMS}').length === 3`, 'members listed again');
    must(await ev(`[...document.querySelectorAll('${ITEMS}')].map((r) => r.querySelector('input').checked).join() === 'true,false,true'`), 'a re-opened modal lost the ticks');
    must(await ev(`document.querySelector('${exclude}').checked`), 'a re-opened modal lost Exclude');
    must(await ev(`[...document.querySelectorAll('${DLG} .fdialog__sumrow')].some((r) => r.children[1].textContent === 'All except 2 values')`), 'the Summary says "All except 2 values"');
  });

  await check('not in: an empty selection sends no filter (no-op, not an error)', async () => {
    queries.length = 0;
    await ev(`(() => { const r = document.querySelectorAll('${ITEMS} input'); r[0].click(); r[2].click(); return true; })()`);
    await click('OK'); await closed();
    await settle(400);
    const held = await sheetFilters(); // emptying a list leaves one empty filter so the card stays; it filters nothing
    must(held.length === 1 && held[0][1].length === 0, `sheet filters: ${J(held)}`);
    must(queries.every((q) => (q.filters ?? []).every((f) => (f.values ?? []).length > 0 || !['in', 'notin'].includes(f.op))), `an empty list was sent: ${J(queries.map((q) => q.filters))}`);
  });

  await check('dark theme renders the not in control', async () => {
    await ev(`document.documentElement.setAttribute('data-theme', 'dark')`);
    await shot('notin-dark.png');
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
