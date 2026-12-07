// Browser check for the bottom label ladder (docs/development/backlog/category-axis-nesting.md): on a bar chart the category labels stay level, centred under their bar, and are never turned:
// one line when they fit, two lines when every label can wrap, else the slot widens (the pane scrolls, up to 112px) and a label that still does not fit ends in an ellipsis;
// under Fit width the slot cannot widen, so crowded labels are thinned out with their full text; the axis text is 14px.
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
  crowd: Array.from({ length: 40 }, (_, i) => 'cat' + i),
};

const b = await launch({});
try {
  await b.mock(({ path }) => (path === '/api/connection' ? { json: { connected: false } } : null));
  await b.goto(APP + '/');
  await b.waitFor(`!!window.echarts`, { label: 'echarts' });
  await b.evaluate(`(async () => { window.__chart = await import('/features/Dashboard/chart.js'); return true; })()`);

  // Draw a bar chart of `set` in a w x h host; report the ladder rung the axis took, the label font and where the first label sits.
  const draw = (set, w, h = 420, format = {}) => b.evaluate(`(async () => {
    document.querySelectorAll('#lad-host').forEach((e) => e.remove());
    const host = document.createElement('div'); host.id = 'lad-host';
    host.style.cssText = 'position:fixed;left:280px;top:70px;z-index:99999;width:${w}px;height:${h}px;background:#fff';
    document.body.append(host);
    const cats = ${JSON.stringify(SETS)}[${J(set)}];
    window.__chart.renderChart(host, { type: 'bar', categories: cats, series: [{ name: 'v', data: cats.map((_, i) => i + 1) }], format: ${J(format)} });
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
    const canvas = host.querySelector('.ws-chart-canvas');
    const boxes = [...host.querySelectorAll('svg text')].filter((t) => /^cat\\d+$/.test(t.textContent)).map((t) => t.getBoundingClientRect());
    let overlap = false; for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (boxes[i].left < boxes[j].right - 0.5 && boxes[j].left < boxes[i].right - 0.5) overlap = true;
    return { rotate: label.rotate, wrapped, fontSizes: [...new Set(sizes)], firstLeft: fr ? fr.left - H.left : null, hostW: H.width, canvasW: canvas.clientWidth, ellipsis: [...host.querySelectorAll('svg text')].some((t) => t.textContent.includes('…') || t.textContent.includes('...')), catLabels: boxes.length, overlap };
  })()`);

  await check('labels that fit stay on one line, level', async () => {
    const r = await draw('short', 520);
    must(r.rotate === 0 && !r.wrapped, 'one level line: ' + J(r));
  });
  await check('two-word labels that do not fit one line wrap onto two when each half fits', async () => {
    const r = await draw('twoWords', 640, 260);
    must(r.rotate === 0 && r.wrapped, 'two lines, level: ' + J(r));
  });
  await check('labels that cannot wrap into the slot widen it: the pane scrolls, nothing is turned', async () => {
    for (const [set, w] of [['long', 420], ['long', 360], ['firstLong', 360]]) {
      const r = await draw(set, w);
      must(r.rotate === 0, `${set} at ${w}: labels are never turned (${J(r)})`);
      must(r.canvasW > r.hostW - 32 + 1, `${set} at ${w}: the chart is wider than its pane (canvas ${r.canvasW}, pane ${r.hostW - 32})`);
      must(r.canvasW <= 5 * 112 + 96 + 1, `${set} at ${w}: the slot stays within 112px (canvas ${r.canvasW})`);
    }
  });
  await check('a label wider than two lines of the widest slot ends in an ellipsis', async () => {
    const r = await draw('firstLong', 360);
    must(r.ellipsis, 'a cut label shows an ellipsis: ' + J(r));
  });
  await check('the first label stays inside the chart, centred under its own bar', async () => {
    for (const [set, w] of [['firstLong', 360], ['long', 420], ['long', 340]]) {
      const r = await draw(set, w);
      must(r.firstLeft !== null && r.firstLeft >= 0, `${set} at ${w}: the first label starts at x=${r.firstLeft} (host width ${r.hostW})`);
    }
  });
  await check('Fit width cannot widen the slot: crowded labels keep their full text and the overlapping ones are thinned out', async () => {
    const r = await draw('crowd', 700, 420, { fit: 'width' });
    must(r.canvasW <= r.hostW - 32 + 1, `the chart stays in its pane: ${J(r)}`);
    must(r.catLabels >= 3 && r.catLabels < 40, `thinned, not all and not none: ${r.catLabels} of 40 shown`);
    must(!r.overlap, 'no two shown labels overlap');
  });
  await check('the axis text is 14px, the design scale', async () => {
    const r = await draw('short', 520);
    must(r.fontSizes.every((s) => s === 14), 'every chart text is 14px: ' + J(r.fontSizes));
  });
  await check('a short dashboard tile asks for fewer value ticks: the labels keep 24px between their centres; a tall chart keeps its usual ticks', async () => {
    const ticks = (w, h, widget) => b.evaluate(`(async () => {
      document.querySelectorAll('#lad-host').forEach((e) => e.remove());
      const host = document.createElement('div'); host.id = 'lad-host';
      host.className = ${J(widget ? 'board-widget__body ws-chart' : 'ws-chart')};
      host.style.cssText = 'position:fixed;left:280px;top:70px;z-index:99999;width:${w}px;height:${h}px;background:#fff';
      document.body.append(host);
      window.__chart.renderChart(host, { type: 'bar', categories: ['Indonesia', 'Malaysia', 'Philippines'], series: [{ name: 'q', data: [5, 4, 7] }], format: {} });
      await new Promise((r) => setTimeout(r, 800));
      const c = [...host.querySelectorAll('svg text')].filter((t) => /^[0-9]+$/.test(t.textContent)).map((t) => { const r = t.getBoundingClientRect(); return (r.top + r.bottom) / 2; }).sort((a, b) => a - b);
      return { n: c.length, gap: c.length > 1 ? Math.min(...c.slice(1).map((y, i) => y - c[i])) : null }; })()`);
    const tile = await ticks(300, 150, true);
    must(tile.n >= 2 && tile.gap >= 24, 'a 150px tile: ' + J(tile));
    const tall = await ticks(400, 420, false);
    must(tall.n >= 5 && tall.gap >= 24, 'a 420px chart keeps its ticks: ' + J(tall));
  });
  await check('widening the pane takes the ladder back down: a wider slot, then two lines, then one line', async () => {
    const at = {};
    for (const w of [380, 640, 900]) at[w] = await draw('twoWords', w);
    must(at[380].wrapped && at[380].canvasW > at[380].hostW - 32 + 1, 'at 380: two lines in a widened slot: ' + J(at[380]));
    must(at[640].wrapped && at[640].canvasW <= at[640].hostW - 32 + 1, 'at 640: two lines, the pane holds them: ' + J(at[640]));
    must(!at[900].wrapped, 'at 900: one line: ' + J(at[900]));
  });
  if (b.consoleErrors.length) console.log('page exceptions:\n  ' + b.consoleErrors.join('\n  '));
} catch (e) {
  console.log(`FAIL harness: ${e.stack}`); failed++;
} finally {
  await b.close();
}
console.log(`\n${passed} ok, ${failed} failed`);
process.exit(failed ? 1 : 0);
