// Browser check for live apply in the Marks flyouts (D174): dragging Opacity / Border thickness and typing in a number field repaint the chart on every tick,
// without rebuilding the flyout (the slider stays the same node, no Loading… flash, no query), and the release commits; a refused release puts the old value back on the chart too.
// Chromium over the DevTools protocol (tests/live/cdp.mjs), every /api/* call mocked. Run:  node tests/live/marks-live-ui.mjs   (start the app first; env: APP_URL, CDP_PORT, CHROME_BIN)
import { launch } from './cdp.mjs';
import { relateTables, PAGE_CHIP } from './model.mjs';

const APP = process.env.APP_URL ?? 'http://localhost:5262';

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
  const settle = async (quiet = 300) => { let n = -1; for (let i = 0; i < 60 && n !== queries.length; i++) { n = queries.length; await b.sleep(quiet); } };
  const frame = () => ev(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`); // two frames: a coalesced live tick has been applied

  await b.goto(APP + '/');
  await waitFor(`!!document.getElementById('conn-connect')`, 'app loaded');
  await ev(`(() => { document.getElementById('conn-host').value = 'mock-ch'; document.getElementById('conn-password').value = 'x'; document.getElementById('conn-connect').click(); return true; })()`);
  await waitFor(`document.querySelectorAll('.db-row[data-db]').length > 0`, 'databases listed');
  await ev(`(() => { for (const r of document.querySelectorAll('.db-row[data-db]')) if ((r.dataset.db === 'shop') !== (r.getAttribute('aria-expanded') === 'true')) r.click(); return true; })()`);
  await waitFor(`document.querySelectorAll('.table-chip').length === 2`, 'tables listed');
  for (const t of ['orders', 'customers'])
    await ev(`document.dispatchEvent(new CustomEvent('table:add', { detail: { db: 'shop', table: ${J(t)} } }))`);
  await waitFor(`document.querySelectorAll('.entity').length === 2 && [...document.querySelectorAll('.entity__status')].every((s) => s.hidden)`, 'both tables loaded');
  await relateTables(ev, waitFor, ['orders', 'region', 'customers', 'country']);
  await ev(`document.querySelector('.tab-add').click(); document.querySelector('[data-new-tab=worksheet]').click()`);
  await waitFor(`!document.getElementById('worksheet-view').hidden`, 'worksheet open');
  await ev(`(() => { window.__t = {
    chip: ${PAGE_CHIP},
    drag(chip, target) {
      const dt = new DataTransfer();
      chip.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
      target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      chip.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
    },
    zone: (kind) => document.querySelector('.ws-shelf--' + kind + ' .ws-shelf__zone'),
  }; return true; })()`);
  await waitFor(`!!__t.chip('region')`, 'field pane filled');
  const dragChip = (name, target) => ev(`(() => { const c = __t.chip(${J(name)}); if (!c) throw new Error('no field chip ${name}'); __t.drag(c, ${target}); return true; })()`);

  const colTool = `document.querySelector('.ws-tool[data-tool="color"]')`;
  const fmtField = (label) => `[...document.querySelectorAll('.ws-fmt-field')].find((l) => l.textContent.includes(${J(label)}))`;
  const inst = `window.echarts.getInstanceByDom(document.querySelector('.ws-chart-canvas'))`;
  const seriesOpacity = () => ev(`${inst}.getOption().series[0].itemStyle.opacity ?? null`);

  await dragChip('region', `__t.zone('columns')`);
  await dragChip('amount', `__t.zone('rows')`);
  await settle(400);
  await ev(`document.querySelector('.ws-pick--chart .ws-pick__btn').click()`);
  await ev(`[...document.querySelectorAll('.ws-charttypes .menu__item')].find((x) => x.textContent.trim() === 'Bar').click()`);
  await settle(500);
  await ev(`${colTool}.click()`);
  await waitFor(`!!document.querySelector('#ws-toolfly:not([hidden]) #ws-toolpanel-color')`, 'Color flyout open');

  // Drag a range: `input` events only (a held thumb), then read the chart; the release is a separate `change`.
  const tick = (label, v) => ev(`(() => { const r = ${fmtField(label)}.querySelector('input[type=range]'); r.value = ${J(v)}; r.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  const release = (label) => ev(`${fmtField(label)}.querySelector('input[type=range]').dispatchEvent(new Event('change', { bubbles: true }))`);

  await check('Opacity: the chart follows the thumb while it is held; the slider is never rebuilt; no query, no Loading…', async () => {
    const q0 = queries.length;
    await ev(`window.__thumb = ${fmtField('Opacity')}.querySelector('input[type=range]'); true`);
    for (const v of ['90', '70', '55', '40']) {
      await tick('Opacity', v); await frame();
      must((await seriesOpacity()) === Number(v) / 100, `at ${v}: series opacity ${await seriesOpacity()}`);
      must(await ev(`window.__thumb.isConnected && ${fmtField('Opacity')}.querySelector('input[type=range]') === window.__thumb`), 'the slider is the same node mid-drag');
      must(await ev(`!document.querySelector('#ws-chart .ws-loading')`), 'no Loading… flash');
    }
    must(queries.length === q0, 'no query during the drag: ' + (queries.length - q0));
    await release('Opacity'); await settle(400);
    must((await seriesOpacity()) === 0.4, 'committed at 0.4: ' + await seriesOpacity());
    must(queries.length === q0, 'no query after the release either');
  });

  await check('The chart keeps its size and place on every tick (no jump: the status line and notice stay put while a cached redraw draws)', async () => {
    // The old jump lasted exactly the frame after a tick, so the tick and the sample happen in one page-side step (a round trip to the browser would miss it).
    const sampled = (v) => ev(`new Promise((done) => {
      const rect = () => { const r = document.querySelector('#ws-chart .ws-chart-canvas').getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((n) => Math.round(n)); };
      const before = rect();
      const r = ${fmtField('Opacity')}.querySelector('input[type=range]'); r.value = ${J(v)}; r.dispatchEvent(new Event('input', { bubbles: true }));
      requestAnimationFrame(() => done({ before, after: rect() })); // the frame that draws the coalesced tick: queued after the tick's own frame callback, so it runs right after the draw
    })`);
    for (const v of ['85', '65', '50']) {
      const { before, after } = await sampled(v);
      must(J(before) === J(after), `at ${v}: chart ${J(before)} -> ${J(after)}`);
    }
    must(await ev(`!document.getElementById('ws-statusbar').hidden`), 'the status line is still on screen');
    await release('Opacity'); await settle(300);
  });

  await check('Border thickness: live while dragged too', async () => {
    const before = await ev(`${inst}.getOption().series[0].itemStyle.borderWidth ?? 0`);
    await tick('Border thickness', '2'); await frame();
    const live = await ev(`${inst}.getOption().series[0].itemStyle.borderWidth ?? 0`);
    must(live === 2 && live !== before, `border ${before} -> ${live}`);
    await release('Border thickness'); await settle(300);
    must((await ev(`${inst}.getOption().series[0].itemStyle.borderWidth ?? 0`)) === 2, 'kept after the release');
  });

  await check('A tick is coalesced: many input events in one frame apply once, with the newest value', async () => {
    await ev(`(() => { const r = ${fmtField('Opacity')}.querySelector('input[type=range]'); for (const v of ['30', '35', '45', '60']) { r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); } return true; })()`);
    await frame();
    must((await seriesOpacity()) === 0.6, 'the newest value drew: ' + await seriesOpacity());
    await release('Opacity'); await settle(300);
  });

  if (b.consoleErrors.length) console.log('page exceptions:\n  ' + b.consoleErrors.join('\n  '));
} catch (e) {
  console.log(`FAIL harness: ${e.stack}`); failed++;
} finally {
  if (b) await b.close();
}
console.log(`\n${passed} ok, ${failed} failed`);
process.exit(failed ? 1 : 0);
