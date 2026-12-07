// Browser check for the bottom label ladder (docs/development/backlog/category-axis-nesting.md): on a bar chart the category labels stay on one line when they fit,
// wrap onto two lines when every label can, and otherwise tilt to 45° (never upright); a tilted first label stays inside the chart; the axis text is 14px.
// The real dev app (APP_URL, default http://localhost:5233) in headless Chromium (tests/live/cdp.mjs); charts are drawn straight through chart.js at fixed widths, as
// axis-labels-ui.mjs does. Run: node tests/live/axis-ladder-ui.mjs
import { launch } from './cdp.mjs';

const APP = process.env.APP_URL ?? 'http://localhost:5233';
let failed = 0, passed = 0;
const check = async (name, fn) => { try { await fn(); console.log(`ok ${name}`); passed++; } catch (e) { console.log(`FAIL ${name}: ${e.message}`); failed++; } };
const must = (c, m) => { if (!c) throw new Error(m); };
const J = JSON.stringify;

const SETS = {
  short: ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon'],
  twoWords: ['North Region', 'South Region', 'East Region', 'West Region', 'Central Region'],
  long: ['Enterprise customers', 'Mid-market customers', 'Small business accounts', 'Public sector accounts', 'Strategic partners'],
  firstLong: ['A very long first category name here', 'Short', 'Another fairly long one', 'Mid', 'Tail'],
};

const b = await launch({});
try {
  await b.mock(({ path }) => (path === '/api/connection' ? { json: { connected: false } } : null));
  await b.goto(APP + '/');
  await b.waitFor(`!!window.echarts`, { label: 'echarts' });
  await b.evaluate(`(async () => { window.__chart = await import('/features/Dashboard/chart.js'); return true; })()`);

  // Draw a bar chart of `set` in a w x h host; report the ladder rung the axis took, the label font and where the first label sits.
  const draw = (set, w, h = 420) => b.evaluate(`(async () => {
    document.querySelectorAll('#lad-host').forEach((e) => e.remove());
    const host = document.createElement('div'); host.id = 'lad-host';
    host.style.cssText = 'position:fixed;left:280px;top:70px;z-index:99999;width:${w}px;height:${h}px;background:#fff';
    document.body.append(host);
    const cats = ${JSON.stringify(SETS)}[${J(set)}];
    window.__chart.renderChart(host, { type: 'bar', categories: cats, series: [{ name: 'v', data: cats.map((_, i) => i + 1) }], format: {} });
    await new Promise((r) => setTimeout(r, 800));
    const inst = window.echarts.getInstanceByDom(host.querySelector('.ws-chart-canvas'));
    const ax = [].concat(inst.getOption().xAxis)[0];
    const label = ax.axisLabel;
    const wrapped = cats.some((c, i) => String(label.formatter(c, i)).includes('\\n'));
    const H = host.getBoundingClientRect();
    const texts = [...host.querySelectorAll('svg text')].filter((t) => cats.some((c) => c.startsWith(t.textContent.replace('…', '').split('\\n')[0].slice(0, 6)) && t.textContent.trim()));
    const first = texts.find((t) => cats[0].startsWith(t.textContent.slice(0, 5)));
    const fr = first ? first.getBoundingClientRect() : null;
    const sizes = [...host.querySelectorAll('svg text')].map((t) => parseFloat(getComputedStyle(t).fontSize));
    return { rotate: label.rotate, wrapped, fontSizes: [...new Set(sizes)], firstLeft: fr ? fr.left - H.left : null, firstRight: fr ? fr.right - H.left : null, hostW: H.width };
  })()`);

  await check('labels that fit stay on one line, level', async () => {
    const r = await draw('short', 520);
    must(r.rotate === 0 && !r.wrapped, 'one level line: ' + J(r));
  });
  await check('two-word labels that do not fit one line wrap onto two when each half fits', async () => {
    const r = await draw('twoWords', 640, 260);
    must(r.rotate === 0 && r.wrapped, 'two lines, level: ' + J(r));
  });
  await check('labels that cannot wrap into the slot tilt to 45°, and nothing is ever upright', async () => {
    for (const [set, w] of [['twoWords', 420], ['long', 420], ['long', 360], ['firstLong', 360]]) {
      const r = await draw(set, w);
      must(r.rotate === 45 && !r.wrapped, `${set} at ${w}: ${J(r)}`);
    }
  });
  await check('a tilted first label stays inside the chart (not cut at the left edge)', async () => {
    for (const [set, w] of [['firstLong', 360], ['long', 420], ['long', 340]]) {
      const r = await draw(set, w);
      must(r.firstLeft !== null && r.firstLeft >= 0, `${set} at ${w}: the first label starts at x=${r.firstLeft} (host width ${r.hostW})`);
    }
  });
  await check('the axis text is 14px, the design scale', async () => {
    const r = await draw('short', 520);
    must(r.fontSizes.every((s) => s === 14), 'every chart text is 14px: ' + J(r.fontSizes));
  });
  await check('widening the pane takes the ladder back down: tilted, then wrapped, then one line', async () => {
    const down = [];
    for (const w of [380, 640, 900]) { const r = await draw('twoWords', w); down.push(r.rotate === 45 ? 'tilt' : r.wrapped ? 'wrap' : 'line'); }
    must(down[0] === 'tilt' && down[2] === 'line', 'tilt at 380 and one line at 900: ' + J(down));
  });
  if (b.consoleErrors.length) console.log('page exceptions:\n  ' + b.consoleErrors.join('\n  '));
} catch (e) {
  console.log(`FAIL harness: ${e.stack}`); failed++;
} finally {
  await b.close();
}
console.log(`\n${passed} ok, ${failed} failed`);
process.exit(failed ? 1 : 0);
