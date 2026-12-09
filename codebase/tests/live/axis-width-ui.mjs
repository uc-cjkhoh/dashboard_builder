// Browser check for the draggable Y-axis width (D193): the real dev app (APP_URL, default http://localhost:5287) in headless Chromium
// (tests/live/cdp.mjs). Draws charts straight through chart.js and drags / keys the handle. Run: node tests/live/axis-width-ui.mjs
// (start the app first: cd src/DashboardBuilder && dotnet run --no-launch-profile --urls http://localhost:5287 ; stop it with fuser -k 5287/tcp)
import { launch } from './cdp.mjs';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.APP_URL ?? 'http://localhost:5287';
const SHOTS = process.env.SHOTS_DIR ?? join(tmpdir(), 'axis-width-shots');
mkdirSync(SHOTS, { recursive: true });
let failed = 0;
const check = async (name, fn) => { try { await fn(); console.log(`ok ${name}`); } catch (e) { console.log(`FAIL ${name}: ${e.message}`); failed++; } };
const must = (c, m) => { if (!c) throw new Error(m); };
const near = (a, b, tol, m) => must(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b}`);

const b = await launch({});
try {
  await b.mock(({ path }) => (path === '/api/connection' ? { json: { connected: false } } : null));
  await b.goto(APP + '/');
  await b.waitFor(`!!window.echarts`, { label: 'echarts' });
  await b.evaluate(`(async () => { window.__chart = await import('/features/Dashboard/chart.js'); return true; })()`);

  // Draw (or redraw, as the editor does after a commit) a chart; `o.editor` adds the onAxisWidth hook, which records and redraws with the new width.
  await b.evaluate(`window.__ax = { calls: [], o: null, fmt: {} }; window.__draw = () => {
    const o = window.__ax.o;
    let host = document.getElementById('ax-host');
    if (!host) { host = document.createElement('div'); host.id = 'ax-host'; host.style.cssText = 'position:fixed;left:280px;top:70px;z-index:99999;width:' + o.w + 'px;height:' + o.h + 'px;background:#fff'; document.body.append(host); }
    host.querySelectorAll('.ws-chart-canvas').forEach((e) => e.remove());
    window.__chart.renderChart(host, { type: o.type ?? 'bar', orientation: o.orient ?? 'vertical', categories: o.cats, series: [{ name: 'v', data: o.cats.map((_, i) => (i + 1) * 1234567.5) }, ...(o.two ? [{ name: 'w', data: o.cats.map((_, i) => (5 - i) * 98765.5) }] : [])], ...(o.spec ?? {}),
      format: { ...(o.format ?? {}), ...window.__ax.fmt }, ...(o.editor ? { onAxisWidth: (px) => { window.__ax.calls.push(px); window.__ax.fmt = px === null ? {} : { yAxisWidth: px }; setTimeout(window.__draw, 0); } } : {}) });
  };`);
  const draw = async (o, fmt = {}) => {
    await b.evaluate(`document.getElementById('ax-host')?.remove(); window.__ax.o = ${JSON.stringify(o)}; window.__ax.fmt = ${JSON.stringify(fmt)}; window.__ax.calls = []; window.__draw();`);
    await settle();
  };
  const settle = () => b.evaluate(`new Promise((r) => setTimeout(r, 900))`);
  // The plot's left edge, the handle, the Y-axis labels' extent (px relative to the host) and the lowest label's bottom edge.
  const probe = () => b.evaluate(`(() => {
    const host = document.getElementById('ax-host'), H = host.getBoundingClientRect(), canvas = host.querySelector('.ws-chart-canvas'), C = canvas.getBoundingClientRect();
    const inst = window.echarts.getInstanceByDom(canvas);
    const r = inst.getModel().getComponent('grid', 0).coordinateSystem.getRect();
    const handle = host.querySelector('.ws-axis-resizer'), hb = handle?.getBoundingClientRect();
    const texts = [...canvas.querySelectorAll('svg text')].map((t) => ({ s: t.textContent, b: t.getBoundingClientRect() }));
    const yl = texts.filter((t) => /\\d/.test(t.s) && t.b.right <= C.left + r.x + 1);
    return { x: r.x, y: r.y, h: r.height, right: r.x + r.width, optWidth: inst.getOption().yAxis[0].axisLabel.width, canvasLeft: C.left - H.left, handle: handle ? { cx: (hb.left + hb.right) / 2 - C.left, top: hb.top - C.top, h: hb.height, w: hb.width, role: handle.getAttribute('role'), now: handle.getAttribute('aria-valuenow'), focused: document.activeElement === handle } : null,
      labels: yl.map((t) => t.s), widest: Math.max(0, ...yl.map((t) => t.b.width)), leftmost: Math.min(...yl.map((t) => t.b.left - C.left)), bottomMost: Math.max(...texts.map((t) => t.b.bottom - H.top)), hostH: H.height,
      shown: texts.map((t) => t.s) };
  })()`);
  const cats = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  const longCats = ['north-east region long name', 'south-west region long name', 'central region long name', 'overseas territories long', 'online only'];
  const L0 = 6; // chart.js: the grid's left offset with no left legend

  let auto;
  await check('automatic: the gutter fits the labels, the editor chart carries a keyboard-focusable separator on the plot edge', async () => {
    await draw({ w: 700, h: 380, cats, editor: true });
    auto = await probe();
    must(auto.handle, 'no handle'); must(auto.handle.role === 'separator', 'role'); must(auto.handle.w >= 6, 'hit strip too thin');
    near(auto.handle.cx, auto.x, 1.5, 'handle sits on the plot edge'); near(auto.handle.h, auto.h, 1.5, 'handle spans the plot');
    must(auto.x > 60 && auto.x < 130, `natural gutter ${auto.x}`);
    await b.screenshot(join(SHOTS, 'auto.png'));
  });

  for (const w of [160, 280]) await check(`a saved ${w}px width pushes the plot right of the widest label (${w}px strip)`, async () => {
    await draw({ w: 700, h: 380, cats }, { yAxisWidth: w });
    const p = await probe();
    near(p.x, L0 + w, 2, 'plot left'); must(!p.handle, 'no handle without the editor hook (board / story)');
    must(p.leftmost >= p.canvasLeft - 1, 'labels inside the chart'); await b.screenshot(join(SHOTS, `saved-${w}.png`));
  });

  await check('a saved width below the labels truncates them (ellipsis) and keeps the plot where it was asked to be', async () => {
    await draw({ w: 700, h: 380, cats }, { yAxisWidth: 36 });
    const p = await probe();
    near(p.x, L0 + 36, 2, 'plot left'); must(p.widest <= 36 - 8 + 1, `label ${p.widest}px wider than the cap`); must(p.labels.some((s) => s.includes('...') || s.includes('…')), `no ellipsis in ${p.labels}`);
    await b.screenshot(join(SHOTS, 'narrow.png'));
  });

  await check('a width wider than half the pane is fitted for drawing (the saved value is untouched)', async () => {
    await draw({ w: 300, h: 380, cats }, { yAxisWidth: 320 });
    const p = await probe(); const pane = 300 - 32; // the canvas inset
    near(p.x, L0 + Math.floor(pane / 2), 2, 'fitted to half the pane');
  });

  await check('upright category labels still sit inside the chart with a custom width (bottom stays contained)', async () => {
    await draw({ w: 420, h: 360, cats: longCats }, { yAxisWidth: 150 });
    const p = await probe(); must(p.bottomMost <= p.hostH + 0.5, `a label reaches ${p.bottomMost} in a ${p.hostH}px chart`);
    await draw({ w: 420, h: 360, cats: longCats }, {});
    const q = await probe(); near(q.bottomMost, p.bottomMost, 8, 'same bottom with and without the width');
  });

  const mouse = (type, x, y, extra = {}) => b.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra });
  await check('dragging the handle moves the plot with the pointer and saves once, on release', async () => {
    await draw({ w: 700, h: 380, cats, editor: true });
    const p0 = await probe(); const hostLeft = 280 + p0.canvasLeft; // page px of the canvas's left edge
    const y = 70 + p0.canvasLeft + p0.y + p0.h / 2;
    await mouse('mouseMoved', hostLeft + p0.x, y); await mouse('mousePressed', hostLeft + p0.x, y);
    for (const w of [60, 110, 160]) await mouse('mouseMoved', hostLeft + L0 + w, y);
    await mouse('mouseMoved', hostLeft + L0 + 200, y);
    const mid = await probe();
    near(mid.x, L0 + 200, 2, 'plot follows the pointer during the drag'); must((await b.evaluate(`window.__ax.calls.length`)) === 0, 'saved before release');
    await mouse('mouseReleased', hostLeft + L0 + 200, y);
    await settle();
    const calls = await b.evaluate(`window.__ax.calls`);
    must(calls.length === 1 && calls[0] === 200, `saved ${JSON.stringify(calls)}`);
    const after = await probe(); near(after.x, L0 + 200, 2, 'redrawn at the saved width'); must(after.handle, 'handle back after the redraw');
    await b.screenshot(join(SHOTS, 'dragged.png'));
  });

  await check('the arrow keys widen / narrow by 16px, and the redrawn handle keeps the focus', async () => {
    await draw({ w: 700, h: 380, cats, editor: true }, { yAxisWidth: 120 });
    await b.evaluate(`document.querySelector('.ws-axis-resizer').focus()`);
    await b.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    await settle();
    must(JSON.stringify(await b.evaluate(`window.__ax.calls`)) === '[136]', `calls ${JSON.stringify(await b.evaluate(`window.__ax.calls`))}`);
    let p = await probe(); near(p.x, L0 + 136, 2, 'plot'); must(p.handle.focused, 'focus lost after the redraw');
    await b.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
    await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
    await settle();
    p = await probe(); near(p.x, L0 + 120, 2, 'plot after ArrowLeft'); must(p.handle.focused, 'focus lost again');
  });

  const realClick = async (n) => { // real pointer events on the handle (n = 1 or 2 clicks), not a synthetic dblclick
    const p = await probe(); const x = 280 + p.canvasLeft + p.x, y = 70 + p.canvasLeft + p.y + p.h / 2;
    await mouse('mouseMoved', x, y);
    for (let i = 1; i <= n; i++) { await mouse('mousePressed', x, y, { clickCount: i }); await mouse('mouseReleased', x, y, { clickCount: i }); }
    await settle();
  };
  await check('a plain click on the handle saves nothing (automatic stays automatic; a saved width stays put)', async () => {
    await draw({ w: 700, h: 380, cats, editor: true });
    await realClick(1);
    must((await b.evaluate(`window.__ax.calls.length`)) === 0, `a click saved ${await b.evaluate(`JSON.stringify(window.__ax.calls)`)}`);
    await draw({ w: 700, h: 380, cats, editor: true }, { yAxisWidth: 150 });
    await realClick(1);
    must((await b.evaluate(`window.__ax.calls.length`)) === 0, 'a click on a saved width saved again');
  });

  await check('a real double-click returns to automatic, with exactly one save', async () => {
    await draw({ w: 700, h: 380, cats, editor: true }, { yAxisWidth: 250 });
    must((await probe()).x > 200, 'starts wide');
    await realClick(2);
    must((await b.evaluate(`JSON.stringify(window.__ax.calls)`)) === '[null]', `saved ${await b.evaluate(`JSON.stringify(window.__ax.calls)`)}`);
    near((await probe()).x, auto.x, 2, 'back to the natural gutter');
  });

  await check('a window resize leaves an automatic axis automatic (no cap, same gutter) and a saved width in place', async () => {
    await draw({ w: 700, h: 380, cats, editor: true });
    await b.evaluate(`window.dispatchEvent(new Event('resize'))`); await settle();
    let p = await probe(); must(p.optWidth === undefined, `the axis labels got a cap of ${p.optWidth}`); near(p.x, auto.x, 1, 'gutter');
    await draw({ w: 700, h: 380, cats, editor: true }, { yAxisWidth: 150 });
    await b.evaluate(`window.dispatchEvent(new Event('resize'))`); await settle();
    p = await probe(); near(p.x, L0 + 150, 2, 'saved width after a window resize');
  });

  await check('a dual-axis chart: the left axis takes the width; the right axis keeps its own', async () => {
    const o = { w: 700, h: 380, cats, type: 'line', two: true, format: { dualAxis: true }, editor: true };
    await draw(o); const a0 = await probe();
    await draw(o, { yAxisWidth: 200 }); const p = await probe();
    near(p.x, L0 + 200, 2, 'plot left'); near(p.right, a0.right, 2, 'the right axis is untouched'); must(p.handle, 'handle');
  });

  await check('with the legend on the left, the strip is measured from the plot offset (drag and saved width agree)', async () => {
    const o = { w: 700, h: 380, cats, two: true, format: { legend: 'left' }, editor: true };
    await draw(o, { yAxisWidth: 150 }); const p = await probe();
    near(p.x, L0 + 96 + 150, 2, 'plot left = legend allowance + width');
    const hostLeft = 280 + p.canvasLeft, y = 70 + p.canvasLeft + p.y + p.h / 2;
    await mouse('mouseMoved', hostLeft + p.x, y); await mouse('mousePressed', hostLeft + p.x, y);
    await mouse('mouseMoved', hostLeft + L0 + 96 + 90, y); await mouse('mouseReleased', hostLeft + L0 + 96 + 90, y); await settle();
    must((await b.evaluate(`JSON.stringify(window.__ax.calls)`)) === '[90]', `saved ${await b.evaluate(`JSON.stringify(window.__ax.calls)`)}`);
  });

  await check('a nested category axis keeps its outer rows and takes the width', async () => {
    const tuples = [['North', 'a'], ['North', 'b'], ['South', 'a'], ['South', 'b'], ['East', 'a']];
    const o = { w: 700, h: 380, cats: tuples.map((t) => t.join(' · ')), spec: { categoryTuples: tuples, categoryNames: ['Region', 'Item'] }, editor: true };
    await draw(o); const a0 = await probe();
    await draw(o, { yAxisWidth: 200 }); const p = await probe();
    must(p.x > a0.x + 40, `plot did not move right (${a0.x} → ${p.x})`); near(p.handle.cx, p.x, 1.5, 'handle on the plot edge'); near(p.right, a0.right, 2, 'right edge');
    must(p.bottomMost <= p.hostH + 0.5, 'bottom rows inside the chart');
  });

  await check('a horizontal bar (left axis = categories) takes no width and gets no handle', async () => {
    await draw({ w: 700, h: 380, cats, orient: 'horizontal', editor: true }, { yAxisWidth: 200 });
    const p = await probe(); must(!p.handle, 'horizontal bar has a handle'); must(p.x < 150, `horizontal bar's gutter ${p.x} took the width`);
  });

  await check('the redrawn chart leaves no stray window listeners or hosts behind (rebuilt 30 times)', async () => {
    await draw({ w: 700, h: 380, cats, editor: true });
    await b.evaluate(`(() => { for (let i = 0; i < 30; i++) window.__draw(); })()`); await settle();
    must((await b.evaluate(`document.querySelectorAll('#ax-host .ws-axis-resizer').length`)) === 1, 'handles piled up');
    await b.evaluate(`window.dispatchEvent(new Event('resize'))`); await settle(); // would throw on a disposed instance if a listener leaked
    const errs = b.consoleErrors; must(errs.length === 0, `console errors: ${errs.join(' | ')}`);
  });
} finally { await b.close?.(); }
console.log(failed ? `${failed} FAILED` : 'all ok'); process.exit(failed ? 1 : 0);
