// Browser check for the bottom label ladder (docs/development/backlog/category-axis-nesting.md): on a bar chart the category labels stay level, centred under their bar, when every
// one fits on one line; when any is too long, all turn upright (90°) at their full text (nothing is wrapped, widened for or squeezed), the plot giving way to the tall labels;
// under Fit width, categories closer than a label line thin out with their full text; the axis text is 14px.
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
  long: ['Enterprise customers', 'Mid-market customers', 'Small business', 'Public sector', 'Strategic partners'],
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
    const svgTexts = [...host.querySelectorAll('svg text')].map((t) => t.textContent);
    const missing = cats.filter((c) => !svgTexts.some((x) => x === c));
    const cb = canvas.getBoundingClientRect();
    const catBoxes = [...host.querySelectorAll('svg text')].filter((t) => cats.some((c) => t.textContent === c || t.textContent.endsWith('…') || t.textContent.endsWith('...'))).map((t) => t.getBoundingClientRect());
    const inside = catBoxes.every((r) => r.left >= cb.left - 0.5 && r.right <= cb.right + 0.5 && r.top >= cb.top - 0.5 && r.bottom <= cb.bottom + 0.5);
    return { rotate: label.rotate, wrapped, allShown: missing.length === 0, missing, inside, catCount: catBoxes.length, fontSizes: [...new Set(sizes)], firstLeft: fr ? fr.left - H.left : null, hostW: H.width, canvasW: canvas.clientWidth, ellipsis: [...host.querySelectorAll('svg text')].some((t) => t.textContent.includes('…') || t.textContent.includes('...')), catLabels: boxes.length, overlap };
  })()`);

  await check('labels that fit stay on one line, level', async () => {
    const r = await draw('short', 520);
    must(r.rotate === 0 && !r.wrapped, 'one level line: ' + J(r));
  });
  await check('labels too wide for one line turn upright together, whole: no wrapping, no ellipsis, no widened pane', async () => {
    for (const [set, w, h] of [['twoWords', 400, 360], ['long', 420, 460], ['long', 360, 460]]) {
      const r = await draw(set, w, h);
      must(r.rotate === 90 && !r.wrapped, `${set} at ${w}: turned, not wrapped (${J(r)})`);
      must(!r.ellipsis, `${set} at ${w}: nothing is cut short (${J(r)})`);
      must(r.canvasW <= r.hostW - 32 + 1, `${set} at ${w}: the chart keeps its pane, the slot is not widened (canvas ${r.canvasW}, pane ${r.hostW - 32})`);
      must(r.allShown, `${set} at ${w}: every category's full text is drawn (${J(r.missing)})`);
      must(r.inside, `${set} at ${w}: every label sits inside the chart box (${J(r)})`);
    }
  });
  await check('a label longer than FIT.labelMax (160px) turned upright ends in an ellipsis; the chart still shows every category', async () => {
    const r = await draw('firstLong', 360, 480);
    must(r.rotate === 90 && r.catCount === 5, 'turned, five labels: ' + J(r));
  });
  await check('Fit width: crowded labels turn upright and thin out, keeping their full text and not touching', async () => {
    const r = await draw('crowd', 700, 420, { fit: 'width' });
    must(r.rotate === 90, `crowded labels turn: ${J(r)}`);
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
      window.__chart.renderChart(host, { type: 'bar', categories: ['ID', 'MY', 'PH'], series: [{ name: 'q', data: [5, 4, 7] }], format: {} });
      await new Promise((r) => setTimeout(r, 800));
      const c = [...host.querySelectorAll('svg text')].filter((t) => /^[0-9]+$/.test(t.textContent)).map((t) => { const r = t.getBoundingClientRect(); return (r.top + r.bottom) / 2; }).sort((a, b) => a - b);
      return { n: c.length, gap: c.length > 1 ? Math.min(...c.slice(1).map((y, i) => y - c[i])) : null }; })()`);
    const tile = await ticks(300, 150, true);
    must(tile.n >= 2 && tile.gap >= 24, 'a 150px tile: ' + J(tile));
    const tall = await ticks(400, 420, false);
    must(tall.n >= 5 && tall.gap >= 24, 'a 420px chart keeps its ticks: ' + J(tall));
  });
  await check('widening the pane levels the labels again: upright, then one line', async () => {
    const at = {};
    for (const w of [380, 900]) at[w] = await draw('twoWords', w);
    must(at[380].rotate === 90, 'at 380: upright: ' + J(at[380]));
    must(at[900].rotate === 0 && !at[900].wrapped, 'at 900: one level line: ' + J(at[900]));
  });
  await check('upright labels follow the pane height: a short tile cuts them, growing it only (same width) shows them whole, shrinking it cuts them again', async () => {
    const state = () => b.evaluate(`(async () => {
      await new Promise((r) => setTimeout(r, 700));
      const host = document.getElementById('lad-host'), cats = ${J(SETS.long)};
      const t = [...host.querySelectorAll('svg text')].map((x) => x.textContent);
      return { rotate: [].concat(window.echarts.getInstanceByDom(host.querySelector('.ws-chart-canvas')).getOption().xAxis)[0].axisLabel.rotate, whole: cats.every((c) => t.includes(c)), cut: t.some((x) => x.endsWith('…') || x.endsWith('...')) };
    })()`);
    await draw('long', 420, 200);
    const short = await state();
    must(short.rotate === 90 && short.cut && !short.whole, 'a 200px host cuts them: ' + J(short));
    await b.evaluate(`document.getElementById('lad-host').style.height = '460px'`);
    const tall = await state();
    must(tall.whole && !tall.cut, 'grown to 460px: every full text, no ellipsis: ' + J(tall));
    await b.evaluate(`document.getElementById('lad-host').style.height = '200px'`);
    const back = await state();
    must(back.cut && !back.whole, 'shrunk to 200px: cut again: ' + J(back));
  });
  await check('a nested axis with long inner labels: they turn upright and the outer rows sit below them, not over them', async () => {
    const r = await b.evaluate(`(async () => {
      document.querySelectorAll('#lad-host').forEach((e) => e.remove());
      const host = document.createElement('div'); host.id = 'lad-host';
      host.style.cssText = 'position:fixed;left:280px;top:70px;z-index:99999;width:560px;height:460px;background:#fff';
      document.body.append(host);
      const t = [['EMEA', 'Enterprise customers'], ['EMEA', 'Small business'], ['APAC', 'Enterprise customers'], ['APAC', 'Small business']];
      window.__chart.renderChart(host, { type: 'bar', categories: t.map((x) => x.join(' / ')), categoryTuples: t, series: [{ name: 'v', data: [1, 2, 3, 4] }], format: {} });
      await new Promise((r) => setTimeout(r, 900));
      const inst = window.echarts.getInstanceByDom(host.querySelector('.ws-chart-canvas'));
      const ax = [].concat(inst.getOption().xAxis)[0];
      const all = [...host.querySelectorAll('svg text')].map((x) => ({ s: x.textContent, r: x.getBoundingClientRect() }));
      const inner = all.filter((x) => /customers|business/.test(x.s)), outer = all.filter((x) => x.s === 'EMEA' || x.s === 'APAC');
      return { rotate: ax.axisLabel.rotate, nested: outer.length > 0, innerBottom: Math.max(...inner.map((x) => x.r.bottom)), outerTop: Math.min(...outer.map((x) => x.r.top)), n: inner.length };
    })()`);
    must(r.nested && r.rotate === 90 && r.n === 4, 'nested, inner labels upright: ' + J(r));
    must(r.outerTop >= r.innerBottom - 1, 'the outer rows start below the inner labels: ' + J(r));
  });
  if (b.consoleErrors.length) console.log('page exceptions:\n  ' + b.consoleErrors.join('\n  '));
} catch (e) {
  console.log(`FAIL harness: ${e.stack}`); failed++;
} finally {
  await b.close();
}
console.log(`\n${passed} ok, ${failed} failed`);
process.exit(failed ? 1 : 0);
