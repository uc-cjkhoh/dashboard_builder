// Browser checks for the nested category axis (docs/development/backlog/category-axis-nesting.md): two dimensions on Columns of a bar chart draw each
// outer value once in a row under the inner labels, not a joined "APAC / web" label per bar; the joined name stays in the tooltip; one dimension is unchanged.
// Chromium over the DevTools protocol (tests/live/cdp.mjs); every /api/* call is answered by a mock, nothing reaches a ClickHouse. Run:  node tests/live/category-nest-ui.mjs
//   (start the app first: cd src/DashboardBuilder && dotnet run --no-launch-profile --urls http://localhost:5262 ; stop it with fuser -k 5262/tcp)
// Env: APP_URL, SHOTS_DIR (screenshot folder), CDP_PORT (default: a free port), CHROME_BIN.
import { launch } from './cdp.mjs';
import { PAGE_CHIP } from './model.mjs';
import { designProbe, formatProbe } from './design-probe.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.APP_URL ?? 'http://localhost:5262';
const SHOTS = process.env.SHOTS_DIR ?? join(tmpdir(), 'category-nest-ui-shots');
mkdirSync(SHOTS, { recursive: true });

// ---- the mocked server ------------------------------------------------------------------------------------
const COLUMNS = { orders: [['amount', 'Float64', 'numeric'], ['region', 'String', 'text'], ['channel', 'String', 'text']] };
const DIMVALS = { region: ['APAC', 'EU', 'US', 'LATAM', 'MEA', 'CA', 'UK', 'JP'], channel: ['web', 'shop', 'app'] };
const queries = [];
function answer({ method, path, body }) {
  if (path === '/api/connection' && method === 'GET') return { json: { connected: false } };
  if (path === '/api/connection') return { json: { connected: true, host: 'mock-ch', port: 8443, user: 'default', secure: true, allowInvalidCert: false } };
  if (path === '/api/databases') return { json: ['shop'] };
  if (path === '/api/databases/shop/tables') return { json: ['orders'] };
  const m = path.match(/^\/api\/databases\/shop\/tables\/(\w+)\/columns$/);
  if (m && COLUMNS[m[1]]) return { json: COLUMNS[m[1]].map(([name, type, category]) => ({ name, type, category })) };
  if (/\/columns\/\w+\/distinct/.test(path)) return { json: DIMVALS.region };
  if (path === '/api/query') {
    queries.push(body);
    const dims = [...(body.rowDimensions ?? []), ...(body.columnDimensions ?? [])];
    let combos = [[]];
    for (const d of dims) combos = combos.flatMap((c) => (DIMVALS[d.column] ?? DIMVALS.region).map((x) => [...c, x])); // a group per pair
    return { json: {
      rowDimensions: (body.rowDimensions ?? []).map((d) => d.column), columnDimensions: (body.columnDimensions ?? []).map((d) => d.column),
      measures: (body.measures ?? []).map((_, i) => `v${i}`),
      rows: combos.map((keys, r) => ({ keys, values: (body.measures ?? []).map((_, i) => 10 * (r + 1) + i) })), truncated: false } };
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
    };
    return true; })()`);
  const dragChip = (name, target) => ev(`(() => { const c = __t.chip(${J(name)}); if (!c) throw new Error('no field chip ${name}'); __t.drag(c, ${target}); return true; })()`);
  const settle = async (quiet = 300) => { let n = -1; for (let i = 0; i < 60 && n !== queries.length; i++) { n = queries.length; await b.sleep(quiet); } };
  const inst = `window.echarts.getInstanceByDom(document.querySelector('.ws-chart-canvas'))`;
  const chartTexts = () => ev(`[...document.querySelectorAll('#ws-chart svg text')].map((t) => t.textContent)`);
  const nestIds = () => ev(`(${inst}.getOption().graphic ?? []).flatMap((g) => g.elements ?? []).map((e) => e.id).filter((id) => String(id).startsWith('nest-'))`);
  const chartType = async (name) => {
    await ev(`document.querySelector('.ws-pick--chart .ws-pick__btn').click()`);
    await ev(`[...document.querySelectorAll('.ws-charttypes .menu__item')].find((x) => x.textContent.trim() === ${J(name)}).click()`);
    await settle(500);
  };
  const shot = async (name) => { try { writeFileSync(join(SHOTS, `${name}.png`), Buffer.from((await b.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); } catch { /* optional */ } };

  // ---- setup: connect, add the table, open a worksheet -----------------------------------------------------------
  await b.goto(APP + '/');
  await waitFor(`!!document.getElementById('conn-connect')`, 'app loaded');
  await ev(`(() => { document.getElementById('conn-host').value = 'mock-ch'; document.getElementById('conn-password').value = 'x'; document.getElementById('conn-connect').click(); return true; })()`);
  await waitFor(`document.querySelectorAll('.db-row[data-db]').length > 0`, 'databases listed');
  await ev(`(() => { for (const r of document.querySelectorAll('.db-row[data-db]')) if ((r.dataset.db === 'shop') !== (r.getAttribute('aria-expanded') === 'true')) r.click(); return true; })()`);
  await waitFor(`document.querySelectorAll('.table-chip').length === 1`, 'table listed');
  await ev(`document.dispatchEvent(new CustomEvent('table:add', { detail: { db: 'shop', table: 'orders' } }))`);
  await waitFor(`document.querySelectorAll('.entity').length === 1 && [...document.querySelectorAll('.entity__status')].every((s) => s.hidden)`, 'table loaded');
  await ev(`document.querySelector('.tab-add').click(); document.querySelector('[data-new-tab=worksheet]').click()`);
  await waitFor(`!document.getElementById('worksheet-view').hidden`, 'worksheet open');
  await installHelpers();
  await waitFor(`!!__t.chip('region')`, 'field pane filled');

  await chartType('Bar');
  await dragChip('amount', `__t.zone('rows')`);
  await dragChip('region', `__t.zone('columns')`);
  await settle(600);

  // Draw the chart again in `scheme` (the app's own scheme signal, once the tokens have settled) and probe it; the tooltip's ECharts-default pointer and box are hidden.
  const SCHEMES = ['light', 'dark', 'onedark'];
  const inScheme = async (scheme) => {
    await ev(`(() => { const d = document.documentElement.dataset; if (${J(scheme)} === 'light') { delete d.scheme; delete d.look; } else { d.scheme = 'dark'; if (${J(scheme)} === 'onedark') d.look = 'onedark'; else delete d.look; } return true; })()`);
    await b.sleep(700); // the scheme's tokens transition: the chart must read the settled values
    await ev(`(async () => { const { bus } = await import('/features/Core/store.js'); bus.dispatchEvent(new CustomEvent('scheme:changed')); bus.dispatchEvent(new CustomEvent('theme:changed')); return true; })()`);
    await settle(500);
    await ev(`${inst}.dispatchAction({ type: 'hideTip' })`);
  };
  // Every rule's findings, as 'rule: message' (the probe's own report is printed for light), so the nested chart is compared with the one-dimension chart on alignment, gaps, type and overflow too.
  const probeIn = async (scheme, print) => {
    await inScheme(scheme);
    const r = await designProbe(ev, '.ws-chart-canvas', { schemes: [scheme], sleep: b.sleep });
    if (print) console.log(print + '\n' + formatProbe(r));
    return r.findings.map((f) => `${f.rule}: ${f.msg}`);
  };
  const baseline = {}; // the findings of the one-dimension chart per scheme: what the chart already has, nested or not

  await check('one dimension: the labels are the plain values and nothing is nested', async () => {
    await waitFor(`!!document.querySelector('#ws-chart svg')`, 'chart drawn');
    const t = await chartTexts();
    must(t.includes('APAC') && t.includes('JP'), 'the region labels are drawn: ' + J(t));
    must((await nestIds()).length === 0, 'no nested rows with one dimension');
  });

  for (const sc of SCHEMES) baseline[sc] = await probeIn(sc, sc === 'light' ? 'probe, one dimension (light):' : '');
  await inScheme('light');
  await dragChip('channel', `__t.zone('columns')`);
  await settle(800);

  await check('two dimensions: each outer value is drawn once, in a row under the inner labels', async () => {
    await waitFor(`${inst}.getOption().xAxis[0].data.length === 24`, '24 categories (8 regions x 3 channels)');
    const t = await chartTexts();
    const count = (s) => t.filter((x) => x === s).length;
    must(count('APAC') === 1 && count('JP') === 1, `each region once: APAC ${count('APAC')}, JP ${count('JP')}`);
    must(count('web') === 8 && count('shop') === 8 && count('app') === 8, `the inner value once per group: web ${count('web')}, shop ${count('shop')}, app ${count('app')}`);
    must(!t.some((x) => x.includes(' / ')), 'no joined "APAC / web" label: ' + J(t.filter((x) => x.includes(' / ')).slice(0, 3)));
    const ids = await nestIds();
    must(ids.filter((i) => i.startsWith('nest-t-')).length === 8, 'eight outer labels: ' + J(ids));
    must(ids.filter((i) => i.startsWith('nest-d-')).length === 7, 'seven dividers between eight groups');
    await shot('nested');
  });

  await check('the outer labels sit under the plot, centred on their groups', async () => {
    const geo = await ev(`(() => {
      const i = ${inst}; const rect = i.getModel().getComponent('grid', 0).coordinateSystem.getRect();
      const els = (i.getOption().graphic ?? []).flatMap((g) => g.elements ?? []).filter((e) => String(e.id).startsWith('nest-t-'));
      return { left: rect.x, width: rect.width, bottom: rect.y + rect.height, xs: els.map((e) => e.x), ys: els.map((e) => e.y) };
    })()`);
    const band = geo.width / 24;
    must(geo.ys.every((y) => y > geo.bottom), 'every outer label is below the axis line');
    geo.xs.forEach((x, g) => { const want = geo.left + (g * 3 + 1.5) * band; must(Math.abs(x - want) < 1, `group ${g} is centred (${x} vs ${want})`); });
  });

  await check('the tooltip still names the whole path', async () => {
    await ev(`${inst}.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: 0 })`); await b.sleep(250);
    const tip = await ev(`[...document.querySelectorAll('.ws-chart-canvas div')].map((d) => d.innerText).filter((t) => t && t.includes('\\n')).pop() ?? ''`);
    must(tip.includes('APAC / web'), 'the tip head is the joined name: ' + J(tip));
  });

  // The design check (docs/development/design-review.md): the nested chart in each scheme, screenshotted and probed; the axis adds no colour or contrast finding the one-dimension chart does not already have.
  for (const scheme of SCHEMES) {
    await check(`the nested axis in ${scheme}: outer labels and rows add no colour or contrast finding`, async () => {
      await waitFor(`${inst}.getOption().xAxis[0].data.length === 24`, 'nested chart on screen');
      const found = await probeIn(scheme, scheme === 'light' ? 'probe, nested axis (light):' : '');
      await shot(`nested-${scheme}`);
      // The probe's palette does not list the --chart-* family in the One Dark look (the chart's own axis, grid, muted and series colours are flagged the same way before any nesting),
      // so a colour counts as a token when it equals a chart token's computed value in this scheme: what the outer rows are drawn with.
      const chartTokens = await ev(`(() => { const cs = getComputedStyle(document.documentElement), h = document.createElement('i'); document.body.append(h);
        const out = ['--chart-label', '--chart-axis', '--chart-grid', '--chart-muted', '--chart-series'].map((n) => { h.style.color = 'var(' + n + ')'; return getComputedStyle(h).color; }); h.remove(); return out; })()`);
      const added = found.filter((m) => !baseline[scheme].includes(m) && !chartTokens.some((c) => m.includes(c)));
      console.log(`  ${scheme}: ${found.length} finding(s), ${baseline[scheme].length} already on the one-dimension chart, ${added.length} added that are not a chart token (${chartTokens.join(' ')})`);
      if (added.length) console.log('  added: ' + J(added));
      must(!added.some((m) => m.startsWith('colour') || m.startsWith('contrast')), 'colour / contrast findings the nested axis adds: ' + J(added));
    });
  }
  await inScheme('light');

  await check('a plain bar chart still draws one set of marks (the strip does not collapse the plot)', async () => {
    const h = await ev(`(() => { const r = ${inst}.getModel().getComponent('grid', 0).coordinateSystem.getRect(); return r.height; })()`);
    must(h > 120, 'the plot keeps a usable height: ' + h);
  });
  await check('widening the pane redraws joined labels as the nested axis, leaving one chart host', async () => {
    // straight through chart.js into a fixed-size host (as axis-labels-ui does): mostly one-category groups, so the labels only fit a wide pane
    await ev(`(async () => {
      const { renderChart } = await import('/features/Dashboard/chart.js');
      document.querySelectorAll('#nest-host').forEach((e) => e.remove());
      const host = document.createElement('div'); host.id = 'nest-host';
      host.style.cssText = 'position:fixed;left:280px;top:70px;z-index:99999;width:380px;height:420px;background:#fff';
      document.body.append(host);
      const t = [['EMEA', 'France'], ['EMEA', 'Spain'], ['EMEA', 'UK'], ['APAC', 'Japan'], ['AMER', 'USA'], ['LATAM', 'Brazil'], ['MEA', 'UAE']];
      renderChart(host, { type: 'bar', categories: t.map((x) => x.join(' / ')), categoryTuples: t, series: [{ name: 'v', data: t.map((_, i) => i + 1) }], format: {} });
      return true; })()`);
    await b.sleep(900);
    const state = () => ev(`(() => { const h = document.getElementById('nest-host'); const i = window.echarts.getInstanceByDom(h.querySelector('.ws-chart-canvas'));
      const ids = (i.getOption().graphic ?? []).flatMap((g) => g.elements ?? []).map((e) => String(e.id)).filter((x) => x.startsWith('nest-'));
      return { nest: ids.length, hosts: h.querySelectorAll('.ws-chart-canvas').length, labels: [].concat(i.getOption().xAxis)[0].data.length }; })()`);
    const narrow = await state();
    must(narrow.nest === 0 && narrow.hosts === 1, 'narrow: joined labels, one host: ' + J(narrow));
    await ev(`document.getElementById('nest-host').style.width = '900px'`);
    let wide = await state();
    for (let i = 0; i < 20 && wide.nest === 0; i++) { await b.sleep(150); wide = await state(); }
    must(wide.nest > 0 && wide.hosts === 1, 'wide: nested rows, still one host: ' + J(wide));
    await ev(`document.getElementById('nest-host').style.width = '380px'`);
    let back = await state();
    for (let i = 0; i < 20 && back.nest > 0; i++) { await b.sleep(150); back = await state(); }
    must(back.nest === 0 && back.hosts === 1, 'narrow again: joined labels, one host: ' + J(back));
    await ev(`document.getElementById('nest-host').remove()`);
  });

  if (b.consoleErrors.length) console.log('page exceptions:\n  ' + b.consoleErrors.join('\n  '));
} catch (e) {
  console.log(`FAIL harness: ${e.stack}`); failed++;
} finally {
  if (b) await b.close();
}
console.log(`\n${passed} ok, ${failed} failed`);
process.exit(failed ? 1 : 0);
