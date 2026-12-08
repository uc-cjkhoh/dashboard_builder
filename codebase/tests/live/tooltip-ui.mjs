// Browser checks for the Edit tooltip editor in the Tooltip flyout (T01-19): the Tooltip flyout is Tableau's Edit Tooltip as a .ws-flyedit (toolbar, lines, Insert menu, preview, behaviour, Reset) that commits live. The real dev app (APP_URL, default http://localhost:5184) in headless
// Chromium, driven over the DevTools protocol (tests/live/cdp.mjs), with every /api/* call answered by a mock —
// nothing reaches a ClickHouse. Run:  node tests/live/tooltip-ui.mjs   (start the app first:
//   cd src/DashboardBuilder && dotnet run --no-launch-profile --urls http://localhost:5184 ; stop it with fuser -k 5180/tcp)
// Env: APP_URL, SHOTS_DIR (screenshot folder), CDP_PORT (default: a free port), CHROME_BIN.
import { launch } from './cdp.mjs';
import { NEW_CALC, PAGE_CHIP, relateTables } from './model.mjs';
import { writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.APP_URL ?? 'http://localhost:5184';
const SHOTS = process.env.SHOTS_DIR ?? join(tmpdir(), 'tooltip-ui-shots');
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
      rows: Array.from({ length: n }, (_, r) => ({ keys: dims.map((d) => (d.column === 'placed' ? ['2024-03-15', '2024-04-15', '2024-05-15'][r] : REGIONS[r])), values: (body.measures ?? []).map((_, i) => 10 * (r + 1) + i) })),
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
  const opSelect = `document.querySelector('select[aria-label^="Filter operator for"]')`;
  const shot = async (name) => { try { writeFileSync(join(SHOTS, name), Buffer.from((await b.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); } catch { /* optional */ } };

  const tipTool = `document.querySelector('.ws-tool[aria-label^="Tooltip"]')`;
  const tdlg = `document.querySelector('#ws-toolfly .ws-tipedit')`;
  const showTip = async () => {
    await waitFor(`!!document.querySelector('.ws-chart-canvas') && !!window.echarts.getInstanceByDom(document.querySelector('.ws-chart-canvas'))`, 'chart drawn');
    for (let i = 0; i < 6; i++) {
      await ev(`window.echarts.getInstanceByDom(document.querySelector('.ws-chart-canvas')).dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: 1 })`);
      await b.sleep(400);
      const h = await tipHtml();
      if (h) return h;
    }
    return '';
  };
  const tipHtml = () => {
    return ev(`(() => { const t = [...document.querySelectorAll('.ws-chart-canvas div')].find((d) => d.style.position === 'absolute' && d.textContent.trim() && getComputedStyle(d).opacity !== '0' && d.querySelector('b, span')); return t ? t.innerHTML : ''; })()`);
  };
  const key = (k, mods = 0) => b.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code: k, windowsVirtualKeyCode: { ArrowUp: 38, ArrowDown: 40, Escape: 27 }[k], modifiers: mods })
    .then(() => b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: { ArrowUp: 38, ArrowDown: 40, Escape: 27 }[k], modifiers: mods }));
  const press = async (k, vk, extra = {}) => { await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: vk, ...extra }); await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: vk }); await b.sleep(80); };
  const enter = () => press('Enter', 13, { text: '\r' });
  const backspace = () => press('Backspace', 8);
  // the editor is one contenteditable surface with a block per line (no inputs): lines are read from its blocks, text goes in through real input events
  const DOC = `document.querySelector('#ws-toolfly .ws-tipedit__doc')`;
  const lineEl = (i) => `${DOC}.children[${i}]`;
  const lineTexts = () => ev(`[...${DOC}.children].map((d) => d.textContent)`);
  const selectLine = (i, collapse) => ev(`(() => { const d = ${lineEl(i)}; const r = document.createRange(); r.selectNodeContents(d); if (${J(collapse ?? false)}) r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; })()`);
  const setLine = async (i, v) => { await ev(`${DOC}.focus()`); await selectLine(i); if (v === '') await backspace(); else await b.type(v); await b.sleep(60); };
  const caretLine = () => ev(`(() => { let n = getSelection().anchorNode; while (n && n.parentNode !== ${DOC}) n = n.parentNode; return n ? [...${DOC}.children].indexOf(n) : -1; })()`);
  // the editor is the Tooltip flyout itself: opened by the tile, kept for as long as the flyout stays open, committing live
  const flyHidden = () => ev(`document.getElementById('ws-toolfly').hidden`);
  const openEditor = async () => {
    if (!(await ev(`${tdlg} !== null`))) { await ev(`${tipTool}.click()`); await waitFor(`${tdlg} !== null`, 'the tooltip editor in the flyout'); }
  };
  const closeEditor = async () => { await ev(`document.querySelector('#ws-toolfly .iconbtn[aria-label="Close editor"]').click()`); await waitFor(`document.getElementById('ws-toolfly').hidden`, 'flyout closed'); await settle(400); };
  const committed = async () => { await b.sleep(700); await settle(500); }; // the text group commits a moment after typing stops
  const focusLine = async (i) => { // a real press, so the editor gets focus and its selection
    const r = await ev(`(() => { const x = ${lineEl(i)}.getBoundingClientRect(); return { x: x.left + 12, y: x.top + x.height / 2 }; })()`);
    await b.click(r.x, r.y);
  };
  const tool = (label) => `document.querySelector('#ws-toolfly .ws-tipedit [aria-label=${J(label)}]')`;
  const setColour = async (label) => { // the Colour control is a palette: open it, press the swatch (or Auto colour) by name
    await ev(`document.querySelector('#ws-toolfly .ws-tipedit [aria-label="Colour"]').click()`);
    await ev(`(() => { const b = [...document.querySelectorAll('#ws-toolfly .ws-tipedit__palette button')].find((x) => (x.getAttribute('aria-label') ?? x.textContent) === ${J(label)}); if (!b) throw new Error('no swatch ${label}'); b.click(); return true; })()`);
  };
  const setSel = (label, v) => ev(`(() => { const s = ${tool(label)}; if (!s) throw new Error('no control ${label}'); s.value = ${J(v)}; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  const insert = async (name) => {
    await ev(`document.querySelector('.ws-tipedit__insertbtn').click()`);
    await ev(`[...document.querySelectorAll('.ws-tipedit__item')].find((x) => x.textContent === ${J(name)}).click()`);
  };

  await check('the Tooltip flyout is the editor itself (a wider .ws-flyedit): focused, the preview always shown, no modal', async () => {
    await dragChip('region', `__t.zone('rows')`);
    await dragChip('amount', `__t.zone('columns')`);
    await settle(400);
    await ev(`${tipTool}.click()`);
    await waitFor(`${tdlg} !== null`, 'the editor in the flyout');
    must(await ev(`!!document.querySelector('#ws-toolfly .ws-flyedit.ws-tipedit') && !document.querySelector('dialog[open]') && !document.querySelector('#ws-toolfly .ws-tipedit__modal, #ws-toolfly .ws-addfield, #ws-toolfly textarea')`), 'a modal, a button or a slot is left');
    must(await ev(`document.getElementById('ws-toolfly').getBoundingClientRect().width > 400`), 'the Tooltip flyout is wider than the 320px of the other tiles');
    await settle(600); // the flyout's entrance animation scales it: measure once it has stopped
    { // the toolbar is a grid of square-button columns: every control is n squares wide plus the n-1 gaps between them (40n - 8 px at 32px squares), and every row ends flush with the bar's right edge
      const g = await ev(`(() => { const bar = document.querySelector('#ws-toolfly .ws-tipedit__bar'), B = bar.getBoundingClientRect(), cs = getComputedStyle(bar), gap = parseFloat(cs.columnGap), unit = parseFloat(getComputedStyle(document.querySelector('#ws-toolfly .ws-tipedit__tog')).height), by = {};
        const items = [...bar.children].map((c) => { const r = c.getBoundingClientRect(); by[Math.round(r.top)] = Math.max(by[Math.round(r.top)] ?? 0, r.right); return (r.width + gap) / (unit + gap); });
        const squares = [...bar.querySelectorAll('.ws-tipedit__tog')].map((t) => t.getBoundingClientRect().width / unit);
        return { items, squares, unit, gap, rows: Object.values(by).map((right) => B.right - right) }; })()`);
      must(g.items.every((n) => Math.abs(n - Math.round(n)) < 0.02), 'each toolbar control is a whole number of square buttons wide (with the gaps): ' + J(g.items));
      must(g.squares.every((n) => Math.abs(n - 1) < 0.02), 'every toggle is one square: ' + J(g.squares));
      must(g.rows.length >= 2 && g.rows.every((gap) => Math.abs(gap) <= 0.5), 'each toolbar row ends at the bar\'s right edge: ' + J(g.rows));
    }
    must(await ev(`document.activeElement.classList.contains('ws-tipedit__doc')`), 'the editor is not focused');
    must(await ev(`document.querySelector('.ws-tipedit__preview').textContent`) === 'Automatic tooltip', 'preview');
    must((await ev(`[...document.querySelectorAll('#ws-toolfly .ws-flyedit__group')].map((g) => g.dataset.section)`)).join() === 'Text,Preview,Behaviour,More', 'sections');
    await shot('tooltip-modal-light.png');
  });

  await check('Insert adds <field> at the caret; the live preview shows the sample value', async () => {
    await insert('orders.region');
    must((await lineTexts())[0] === '<orders.region>', `text: ${J(await lineTexts())}`);
    must(await ev(`document.querySelector('.ws-tipedit__preview b')?.textContent`) === 'APAC', 'sample is the first mark value');
  });

  await check('the chart tooltip renders the template; user HTML is escaped', async () => {
    await setLine(0, 'Region <orders.region> / <script>alert(1)</script> "q" <nope>');
    await committed();
    const html = await showTip();
    must(html.includes('<b>EU</b>'), `tooltip: ${html}`);
    must(!/<script/i.test(html), `raw script in tooltip: ${html}`);
    must(html.includes('&lt;script&gt;'), `escaped script missing: ${html}`);
    must(html.includes('&lt;nope&gt;'), 'unknown field is literal');
    await shot('tooltip-light.png');
  });

  await check('an empty template falls back to the automatic tooltip', async () => {
    await openEditor(); await setLine(0, ''); await committed();
    const html = await showTip();
    must(html.includes('EU') && !html.includes('Region'), `automatic tooltip: ${html}`);
  });

  await check('type two lines; style them (font, size, bold, italic, underline, colour, centre) and reorder; the preview and the lines follow; the chart follows', async () => {
    await openEditor();
    await setLine(0, '<orders.region>');
    await enter();
    await b.type('Total <orders.region>');
    must((await lineTexts()).join('|') === '<orders.region>|Total <orders.region>', `two lines: ${J(await lineTexts())}`);
    await focusLine(0);
    await setSel('Font size', '24'); await setColour('Accent'); await setSel('Font', 'serif');
    for (const l of ['Bold', 'Italic', 'Underline', 'Align center']) await ev(`${tool(l)}.click()`);
    { const cl = await caretLine(); must(cl === 0, 'the toolbar gave the selection back to line 0: ' + cl + ' ' + J(await lineTexts())); }
    const css = await ev(`document.querySelector('.ws-tipedit__preview div')?.getAttribute('style')`);
    must(css === 'font-family:var(--font-serif);text-align:center;font-size:24px;font-weight:700;font-style:italic;text-decoration:underline;color:var(--accent-ink)', `preview style: ${css}`);
    must(await ev(`${lineEl(0)}.style.textAlign === 'center'`), 'the line shows its own alignment');
    must(await ev(`${lineEl(1)}.style.cssText === ''`), 'the other line is untouched');
    // Alt+ArrowDown on line 0 moves it below line 1, with its style
    await key('ArrowDown', 1);
    must((await lineTexts()).join('|') === 'Total <orders.region>|<orders.region>', `order: ${J(await lineTexts())}`);
    must(await ev(`${lineEl(1)}.style.fontSize === '24px'`), 'style moved with its line');
    must(await caretLine() === 1, 'the caret follows the moved line');
    must(await ev(`${tool('Font size')}.value`) === '24', 'the toolbar shows the caret line\'s size');
    await shot('tooltip-styled.png');
    await committed();
    must(await ev(`document.activeElement === ${DOC}`), 'the caret stays in the editor across the commit and its re-render');
    const html = await showTip();
    must(html.includes('font-size:24px') && html.includes('font-weight:700') && html.includes('text-decoration:underline') && html.includes('text-align:center') && html.includes('var(--accent-ink)'), `tooltip style: ${html}`);
    must(html.includes('<b>EU</b>'), 'values still rendered');
  });

  await check('the surface is a text editor: Enter continues the format, Backspace joins lines, a selection over lines is replaced, undo and redo, paste is plain text', async () => {
    await openEditor();
    await focusLine(1);
    await ev(`${tool('Clear formatting of the selected text')}.click()`);
    must(await ev(`${lineEl(1)}.style.cssText === ''`), 'style cleared');
    await focusLine(0); await selectLine(0, true);
    await ev(`${tool('Bold')}.click()`);
    await enter();
    must((await lineTexts()).length === 3, `Enter adds a line: ${J(await lineTexts())}`);
    must(await ev(`${lineEl(1)}.style.fontWeight === '700'`), 'the new line continues the format of the one it split');
    await backspace();
    must((await lineTexts()).length === 2, `Backspace at the start of a line joins it to the one above: ${J(await lineTexts())}`);
    await ev(`(() => { const r = document.createRange(); r.setStart(${lineEl(0)}.firstChild, 2); r.setEnd(${lineEl(1)}.firstChild, 3); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; })()`);
    await b.type('X');
    const t = await lineTexts();
    must(t.length === 1 && t[0].startsWith('To') && t[0].includes('X'), `a selection over two lines is replaced by one edit: ${J(t)}`);
    await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 }); await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 }); await b.sleep(80); // Ctrl+Z
    must((await lineTexts()).length === 2, `undo restores the lines: ${J(await lineTexts())}`);
    await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'y', code: 'KeyY', windowsVirtualKeyCode: 89, modifiers: 2 }); await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'y', code: 'KeyY', windowsVirtualKeyCode: 89, modifiers: 2 }); await b.sleep(80);
    must((await lineTexts()).length === 1, `redo repeats the edit: ${J(await lineTexts())}`);
    must(await ev(`!${DOC}.querySelector('b, i, span, img, script')`), 'no markup in the surface');
    await closeEditor();
  });

  await check('typing across live commits keeps the editor in place (same node, focus, caret); undo works after a commit; a commit waits for a composition', async () => {
    const tipNow = async () => { // the chart's tooltip text for the second mark, whatever its markup
      await ev(`window.echarts.getInstanceByDom(document.querySelector('.ws-chart-canvas')).dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: 1 })`);
      await b.sleep(500);
      return ev(`(() => { const t = [...document.querySelectorAll('.ws-chart-canvas div')].find((d) => d.style.position === 'absolute' && d.textContent.trim() && getComputedStyle(d).opacity !== '0'); return t ? t.textContent.trim() : '(none)'; })()`);
    };
    const st = () => ev(`(() => { const d = ${DOC}; const s = getSelection(); return { text: [...d.children].map((x) => x.textContent).join('|'), focused: document.activeElement === d, caret: s.anchorNode && d.contains(s.anchorNode) ? s.anchorOffset : null, same: d === window.__keepDoc }; })()`);
    await openEditor();
    await setLine(0, ''); await committed();
    await ev(`window.__keepDoc = ${DOC}`);
    let typed = '';
    for (const c of ['Hello ', 'world ', 'and <orders.region>']) { // each chunk is typed, then left alone past the commit delay: the commit re-renders the worksheet in between
      await b.type(c); typed += c; await b.sleep(650);
      const r = await st();
      must(r.same && r.focused && r.text === typed && r.caret === typed.length, `after ${J(c)}: ${J(r)}`);
    }
    must((await tipNow()) === 'Hello world and EU', 'the chart tooltip shows the committed text');
    await press('z', 90, { modifiers: 2 }); await b.sleep(700);
    must((await st()).text === 'Hello world ' && (await tipNow()) === 'Hello world', 'undo after a commit steps back one edit, and that is committed too');
    await ev(`${DOC}.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))`);
    await b.type('X'); await b.sleep(700);
    must((await tipNow()) === 'Hello world', 'nothing is committed while a composition is open');
    await ev(`${DOC}.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))`); await b.sleep(700);
    must((await tipNow()) === 'Hello world X', 'the composition is committed when it ends');
    must((await st()).same, 'the editor node survived every commit');
  });

  await check('Escape commits the last typing and closes the flyout; Reset asks once and applies an empty tooltip', async () => {
    await openEditor();
    await setLine(0, 'kept by Escape');
    await key('Escape'); // at once: inside the debounce, so the close itself has to commit it
    await waitFor(`document.getElementById('ws-toolfly').hidden`, 'closed by Escape');
    await settle(500);
    must((await showTip()).includes('kept by Escape'), 'Escape committed the typing');
    await openEditor();
    must((await lineTexts())[0] === 'kept by Escape', 'the committed text is what reopens');
    await ev(`document.querySelector('.ws-tipedit__reset').click()`);
    await waitFor(`!!(${confirmOpen})`, 'Reset asks first');
    await ev(`[...(${confirmOpen}).querySelectorAll('button')].find((x) => x.textContent === 'Reset').click()`);
    await waitFor(`!(${confirmOpen})`, 'confirm closed'); await settle(500);
    must(await ev(`document.querySelector('.ws-tipedit__preview').textContent`) === 'Automatic tooltip', 'reset previews automatic');
    must((await lineTexts()).join('|') === '', 'template cleared');
    must(!(await showTip()).includes('kept by Escape'), 'the chart is automatic again');
    await closeEditor();
  });

  await check('a highlight formats only the highlighted text (a style run); with no highlight the whole line is formatted; Align is always the line', async () => {
    await openEditor();
    const selectAll = () => ev(`(() => { const r = document.createRange(); r.selectNodeContents(${DOC}); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; })()`);
    await setLine(0, ''); await b.sleep(80);
    await ev(`${tool('Clear formatting of the selected text')}.click()`); await focusLine(0);
    await b.type('hello world'); await b.sleep(80); await enter(); await b.type('second line'); await b.sleep(80);
    must((await lineTexts()).join('|') === 'hello world|second line', 'two plain lines: ' + J(await lineTexts()));
    const range = async (i, a, z) => { await rangeNow(i, a, z); await b.sleep(80); }; // `selectionchange` is queued: give the toolbar a beat to follow
    const rangeNow = (i, a, z) => ev(`(() => { // a line with runs holds several text nodes: find the one each offset falls in
      const d = ${lineEl(i)}, at = (off) => { const w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT); let left = off, t; while ((t = w.nextNode())) { if (left <= t.length) return [t, left]; left -= t.length; } };
      const [sn, so] = at(${a}), [en, eo] = at(${z}), r = document.createRange(); r.setStart(sn, so); r.setEnd(en, eo); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; })()`);
    const prevHtml = () => ev(`document.querySelector('.ws-tipedit__preview').innerHTML`);
    await focusLine(0); await range(0, 6, 11);
    { // a real press on the button (mousedown moves focus, as a user's click does): the highlight must not collapse to a caret on the way
      const r = await ev(`(() => { const x = ${tool('Bold')}.getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2 }; })()`);
      await b.click(r.x, r.y); await b.sleep(80);
    }
    must(await ev(`getSelection().toString()`) === 'world', 'the highlight survives the format: ' + await ev(`getSelection().toString()`));
    must(await ev(`${lineEl(0)}.style.fontWeight === ''`), 'the line itself is not bold');
    must(await ev(`${lineEl(0)}.querySelectorAll('span').length === 1 && ${lineEl(0)}.querySelector('span').textContent === 'world' && ${lineEl(0)}.querySelector('span').style.fontWeight === '700'`), 'only "world" is bold');
    must(await ev(`${tool('Bold')}.getAttribute('aria-pressed')`) === 'true', 'Bold shows pressed for the highlight');
    let h = await prevHtml();
    must(h.includes('hello <span style="font-weight:700">world</span>'), 'the preview draws the run: ' + h);
    // a size on "hello" only; the toolbar shows the highlight's size, then mixed ("Auto") over both
    await range(0, 0, 5); await setSel('Font size', '24');
    must(await ev(`${tool('Font size')}.value`) === '24', 'the toolbar shows the highlight\'s size');
    await range(0, 0, 11);
    must(await ev(`${tool('Font size')}.value`) === '', 'mixed sizes read as Auto');
    must(await ev(`${tool('Bold')}.getAttribute('aria-pressed')`) === 'false', 'Bold is not pressed when only part of the highlight is bold');
    // Bold over the whole line: not all bold -> on; once all bold, the next click turns it off for the highlight only
    await ev(`${tool('Bold')}.click()`);
    must(await ev(`${lineEl(0)}.style.fontWeight === '700'`), 'bold over the whole line is the line\'s own style');
    await range(0, 0, 5); await ev(`${tool('Bold')}.click()`);
    h = await prevHtml();
    must(h.includes('<span style="font-size:24px">hello</span><span style="font-weight:700"> world</span>'), 'bold went off for "hello" only: ' + h);
    { // design review: the editor with styled runs and a highlight on screen, in every scheme, at the usual width and a narrow one
      const { designProbe, formatProbe } = await import('./design-probe.mjs');
      // runs of different sizes share a baseline and so differ in top and bottom by design (the user's own content, not the editor's layout): probed with sizes alike
      await range(0, 0, 5); await setSel('Font size', ''); await range(0, 6, 11); await setColour('Accent'); await range(0, 0, 5);
      for (const [w, label] of [[1280, 'wide'], [700, 'narrow']]) {
        await b.send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: false }); await settle(400);
        await shot(`tooltip-runs-${label}.png`);
        const r = await designProbe(ev, '#ws-toolfly .ws-tipedit', { sleep: b.sleep });
        if (r.findings.length) console.log(`tooltip editor with runs, ${label}\n` + formatProbe(r));
        must(r.findings.length === 0, `tooltip editor with runs (${label}): ${r.findings.length} finding(s): ` + J(r.findings.map((x) => x.rule + ': ' + x.msg).slice(0, 4)));
      }
      await b.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }); await settle(400);
      await range(0, 0, 5); await setSel('Font size', '24');
    }
    // Ctrl+B follows the same rule: every highlighted character bold -> off
    await range(0, 5, 11); await press('b', 66, { modifiers: 2 }); await b.sleep(120);
    must(!(await prevHtml()).includes('font-weight:700'), 'Ctrl+B over a bold highlight turned it off: ' + await prevHtml());
    // no highlight: a caret formats the whole line (and the other line is untouched)
    await range(0, 3, 3); await ev(`${tool('Underline')}.click()`);
    h = await prevHtml();
    must(/text-decoration:underline/.test(h) && !h.includes('second line</span>'), 'underline reaches the whole line: ' + h);
    must(await ev(`${lineEl(1)}.style.cssText === '' && ${lineEl(1)}.children.length === 0`), 'the other line is untouched');
    // alignment is a whole-line style even with a highlight
    await range(0, 2, 4); await ev(`${tool('Align right')}.click()`);
    must(await ev(`${lineEl(0)}.style.textAlign === 'right'`), 'a highlight still aligns the whole line');
    // it commits and survives: the chart tooltip draws the run
    await committed();
    const html = await showTip();
    must(html.includes('world') && html.includes('font-size:24px'), 'the chart tooltip carries the runs: ' + html);
    await ev(`${DOC}.focus()`); await range(0, 0, 11);
    await ev(`${tool('Clear formatting of the selected text')}.click()`);
    must(await ev(`${lineEl(0)}.children.length === 0 && ${lineEl(0)}.style.fontWeight === ''`), 'clearing a highlight over the line leaves it plain');
    await selectAll(); await backspace(); // leave the sheet as it was found
    await committed(); await closeEditor();
  });

  await check('text over the limit and more than 12 lines are never committed (the error says why); closing with one reverts it; HTML stays escaped in the preview', async () => {
    await openEditor();
    await setLine(0, '<img src=x onerror=1> ');
    must(await ev(`document.querySelector('.ws-tipedit__preview img') === null`), 'raw img in preview');
    await setLine(0, 'x'.repeat(301));
    await committed();
    must(/at most 300/.test(await ev(`document.querySelector('.ws-tipedit__error').textContent`)), 'no reason shown');
    must(!(await showTip()).includes('xxxxxxxx'), 'an over-long draft was committed');
    await setLine(0, 'a' + '\n'.repeat(12));
    await committed();
    must((await lineTexts()).length === 13, 'thirteen lines');
    must(/at most 12 lines/.test(await ev(`document.querySelector('.ws-tipedit__error').textContent`)), 'the reason for 13 lines');
    await ev(`document.documentElement.setAttribute('data-scheme', 'dark')`);
    await b.sleep(600);
    await shot('tooltip-modal-dark.png');
    must(await ev(`getComputedStyle(${DOC}).backgroundColor !== 'rgb(255, 255, 255)'`), 'the editor keeps light colours in dark theme');
    await ev(`document.documentElement.removeAttribute('data-scheme')`);
    await closeEditor();
    must(/not saved/.test(await toastText()), `closing an invalid draft says so: ${await toastText()}`);
    await openEditor();
    must((await lineTexts())[0] === '', `the invalid draft was reverted: ${J(await lineTexts())}`);
    await closeEditor();
  });

  const fsel = (label, v) => ev(`(() => { const s = document.querySelector('.ws-tipedit select[aria-label=${J(label)}]'); if (!s) throw new Error('no select ${label}'); s.value = ${J(v)}; s.dispatchEvent(new Event('change')); return true; })()`);
  let measureName = '';
  await check('the editor offers a per-field number format for a measure; preview and chart tooltip apply it', async () => {
    await openEditor(); await setLine(0, '<orders.region>: <v0>'); // the mock names the measure v0
    await ev(`document.querySelector('.ws-tipedit__formats').open = true`);
    const sels = await ev(`[...document.querySelectorAll('.ws-tipedit__formats select')].map((s) => s.getAttribute('aria-label'))`);
    measureName = (sels.find((l) => l.startsWith('Number format for ')) ?? '').slice('Number format for '.length);
    must(measureName && sels.includes(`Decimals for ${measureName}`), `format controls: ${J(sels)}`);
    must(!sels.some((l) => l.startsWith('Date format')), 'a text group-by gets no date format');
    const before = await ev(`document.querySelector('.ws-tipedit__preview').textContent`);
    await fsel(`Number format for ${measureName}`, 'percent');
    await fsel(`Decimals for ${measureName}`, '1'); // a choice from a list commits at once
    const after = await ev(`document.querySelector('.ws-tipedit__preview').textContent`);
    must(after !== before && after.includes('%') && after.includes('.0%'), `preview: ${before} -> ${after}`);
    await shot('tooltip-formats-light.png');
    await committed();
    const html = await showTip();
    must(html.includes('<b>EU</b>') && html.includes('2,000.0%'), `chart tooltip: ${html}`);
  });

  await check('a date group-by gets a date format; formats are dropped when the field leaves the template', async () => {
    await ev(`(() => { const c = __t.chip('placed'); __t.drag(c, __t.zone('rows')); return true; })()`);
    await settle(500);
    await openEditor();
    await insert('orders.placed');
    await ev(`document.querySelector('.ws-tipedit__formats').open = true`);
    const sels = await ev(`[...document.querySelectorAll('.ws-tipedit__formats select')].map((s) => s.getAttribute('aria-label'))`);
    must(sels.some((l) => l.startsWith('Date format for ')), `date control: ${J(sels)}`);
    await fsel(sels.find((l) => l.startsWith('Date format for ')), 'year');
    const txt = await ev(`document.querySelector('.ws-tipedit__preview').textContent`);
    must(/\b2024\b/.test(txt) && !txt.includes('2024-'), 'preview shows the year only: ' + txt);
    await shot('tooltip-formats-dark.png');
    await committed();
    await openEditor(); await setLine(0, 'only <orders.region>');
    must(await ev(`document.querySelector('.ws-tipedit__formats').hidden`), 'no field to format -> the section is hidden');
    await ev(`document.querySelector('.ws-tipedit__reset').click()`);
    await closeEditor();
  });

  await check('Colour is a palette: Auto and eight swatches, a custom #rrggbb (hex field or picker) colours the highlight and the chart tooltip, a bad hex is refused, Escape and an outside press close it', async () => {
    await ev(`document.querySelectorAll('dialog[open]').forEach((d) => d.close())`); // a confirm left open by an earlier check would own the keyboard
    await openEditor(); await setLine(0, 'Alpha beta'); await focusLine(0);
    const btn = `document.querySelector('#ws-toolfly .ws-tipedit [aria-label="Colour"]')`, pal = `document.querySelector('#ws-toolfly .ws-tipedit__palette')`;
    const open = async () => { await ev(`${btn}.click()`); must(await ev(`!${pal}.hidden && ${btn}.getAttribute('aria-expanded') === 'true'`), 'the palette opens'); };
    const hexIn = `${pal}.querySelector('.ws-tipedit__hex')`;
    const type = (v) => ev(`(() => { const h = ${hexIn}; h.value = ${J(v)}; h.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    must(await ev(`${btn}.title`) === 'Colour: Auto colour', 'the control names Auto colour in its title');
    await open();
    must(await ev(`${pal}.querySelectorAll('.ws-tipedit__swatch[aria-label]').length`) === 8 && await ev(`${pal}.querySelector('.ws-tipedit__auto').getAttribute('aria-pressed')`) === 'true', 'Auto colour and eight swatches, Auto pressed');
    await shot('tooltip-palette.png');
    await ev(`${pal}.querySelector('.ws-tipedit__swatch[aria-label="Green"]').click()`);
    must(await ev(`${pal}.hidden`), 'a swatch closes the palette');
    must(await ev(`${lineEl(0)}.style.color`) === 'var(--ok-ink)' && await ev(`${btn}.title`) === 'Colour: Green', 'the swatch colours the line and the control names it');
    await open();
    must(await ev(`${pal}.querySelector('.ws-tipedit__swatch[aria-label="Green"]').getAttribute('aria-pressed')`) === 'true', 'the swatch in use is pressed');
    await type('red'); must(await ev(`!${pal}.hidden && !${pal}.querySelector('.ws-tipedit__error').hidden && ${hexIn}.getAttribute('aria-invalid') === 'true'`), 'a bad hex is refused with a message and the palette stays open');
    must(await ev(`${lineEl(0)}.style.color`) === 'var(--ok-ink)', 'a refused hex changes nothing');
    await type('#A1B2C3');
    must(await ev(`${pal}.hidden`) && await ev(`${lineEl(0)}.style.color`) === 'rgb(161, 178, 195)' && await ev(`${btn}.title`) === 'Colour: #a1b2c3', 'a valid hex colours the line (stored lowercase) and the control shows it');
    await committed();
    must((await showTip()).includes('color:#a1b2c3'), 'the chart tooltip carries the custom colour');
    await open();
    must(await ev(`${hexIn}.value`) === '#a1b2c3' && await ev(`${pal}.querySelector('.ws-tipedit__customswatch').dataset.custom`) === 'true', 'the custom colour in use is shown in the field and its swatch');
    await ev(`(() => { const p = ${pal}.querySelector('.ws-tipedit__picker'); p.value = '#00ff7f'; p.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    must(await ev(`${lineEl(0)}.style.color`) === 'rgb(161, 178, 195)', 'the picker only previews while it is open');
    await ev(`${pal}.querySelector('.ws-tipedit__picker').dispatchEvent(new Event('change', { bubbles: true }))`);
    must(await ev(`${lineEl(0)}.style.color`) === 'rgb(0, 255, 127)', 'closing the picker applies the colour');
    await open();
    await ev(`${pal}.querySelector('.ws-tipedit__auto').click()`);
    must(await ev(`${lineEl(0)}.style.color`) === '' && await ev(`${btn}.title`) === 'Colour: Auto colour', 'Auto colour clears it');
    await open(); await key('Escape');
    must(await ev(`${pal}.hidden`) && await ev(`!!document.querySelector('#ws-toolfly .ws-tipedit')`) , 'Escape closes the palette and leaves the flyout open');
    await open(); await ev(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
    must(await ev(`${pal}.hidden`), 'a press outside closes the palette');
    { // a real user: highlight "Alpha", press the Colour button and the hex field, type a hex and press Enter: only the highlight takes it
      await ev(`(() => { const t = ${lineEl(0)}.firstChild; const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, 5); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; })()`); await b.sleep(150);
      const at = (sel) => ev(`(() => { const r = document.querySelector(${J(sel)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      let p = await at('#ws-toolfly .ws-tipedit [aria-label="Colour"]'); await b.click(p.x, p.y);
      p = await at('#ws-toolfly .ws-tipedit__hex'); await b.click(p.x, p.y);
      must(await ev(`document.activeElement === ${pal}.querySelector('.ws-tipedit__hex')`), 'a real press put the focus in the hex field');
      await b.type('#a1b2c3');
      for (const type of ['keyDown', 'keyUp']) await b.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) });
      await b.sleep(200);
      const r = await ev(`(() => { const l = ${lineEl(0)}, sp = l.querySelector('span'); return { closed: ${pal}.hidden, spans: l.querySelectorAll('span').length, text: sp?.textContent, color: sp && getComputedStyle(sp).color, tail: l.lastChild?.nodeType === 3 ? l.lastChild.textContent : null, line: l.style.color }; })()`);
      must(r.closed && r.spans === 1 && r.text === 'Alpha' && r.color === 'rgb(161, 178, 195)' && r.tail === ' beta' && r.line === '', 'Enter applied the hex to the highlighted "Alpha" only: ' + J(r));
    }
    { // a swatch keeps its colour under the pointer (the button state ladder must not repaint it), and its tick is legible in every scheme
      await ev(`${btn}.click()`);
      const sw = await ev(`(() => { const e = ${pal}.querySelector('.ws-tipedit__swatch[aria-label="Violet"]'), r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, bg: getComputedStyle(e).backgroundColor }; })()`);
      await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: sw.x, y: sw.y }); await b.sleep(300);
      must(await ev(`getComputedStyle(${pal}.querySelector('.ws-tipedit__swatch[aria-label="Violet"]')).backgroundColor`) === sw.bg, 'a hovered swatch keeps its colour: ' + sw.bg);
      await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
      for (const [scheme, look] of [['light', null], ['dark', null], ['dark', 'onedark']]) {
        await ev(`(() => { const d = document.documentElement.dataset; ${scheme === 'light' ? 'delete d.scheme;' : "d.scheme = 'dark';"} ${look ? `d.look = ${J(look)};` : 'delete d.look;'} return true; })()`);
        await b.sleep(1400); // the theme's colour transitions finish; the palette is rebuilt each time it opens, and reads the tick ink from the colours as drawn
        await ev(`${btn}.click(); ${btn}.click(); true`);
        const bad = await ev(`(() => { const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
          const lum = (css) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = css; ctx.fillRect(0, 0, 1, 1); const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data; const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
          const dark = lum(getComputedStyle(document.documentElement).getPropertyValue('--print-ink')), pale = lum(getComputedStyle(document.documentElement).getPropertyValue('--print-paper'));
          const ratio = (a, z) => (Math.max(a, z) + .05) / (Math.min(a, z) + .05); const out = [];
          for (const e of ${pal}.querySelectorAll('.ws-tipedit__swatch[aria-label]')) { const bg = lum(getComputedStyle(e).backgroundColor), tick = lum(getComputedStyle(e.querySelector('.ws-tipedit__tick')).color); if (ratio(bg, tick) < 3) out.push(e.getAttribute('aria-label') + ' ' + ratio(bg, tick).toFixed(2)); }
          return out; })()`);
        must(bad.length === 0, `${scheme}${look ? '/' + look : ''}: the tick needs 3:1 on its swatch, short on: ` + J(bad));
      }
      await ev(`(() => { const d = document.documentElement.dataset; delete d.scheme; delete d.look; ${btn}.click(); return true; })()`); await b.sleep(900);
    }
    { // design review: the open palette on screen in every scheme, wide and narrow
      const { designProbe, formatProbe } = await import('./design-probe.mjs');
      await open();
      for (const [w, label] of [[1280, 'wide'], [700, 'narrow']]) {
        await b.send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: false }); await settle(400);
        await shot(`tooltip-palette-${label}.png`);
        const r = await designProbe(ev, '#ws-toolfly .ws-tipedit__colourwrap', { sleep: b.sleep });
        const real = r.findings.filter((f) => !(f.rule === 'colour' && /ws-tipedit__(swatch|customswatch|dot)/.test(f.el ?? ''))); // the swatches ARE the user's colours (tokens, or their custom hex as data)
        must(real.length === 0, `the open palette at ${w}px:\n` + formatProbe({ ...r, findings: real }));
      }
      await b.send('Emulation.clearDeviceMetricsOverride');
    }
  });

  await check('an empty sheet offers no stale fields in Insert', async () => {
    await ev(`document.querySelector('.tab-add').click(); document.querySelector('[data-new-tab=worksheet]').click()`);
    await settle(400);
    await openEditor();
    await ev(`document.querySelector('.ws-tipedit__insertbtn').click()`);
    must(await ev(`document.querySelectorAll('.ws-tipedit__item').length`) === 0, 'stale fields offered');
    must((await ev(`document.querySelector('.ws-tipedit__menu').textContent`)).includes('Add fields'), 'empty state text');
    await key('Escape'); await key('Escape');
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
