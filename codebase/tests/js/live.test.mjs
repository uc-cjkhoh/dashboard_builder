import test from "node:test";
import assert from "node:assert/strict";
import { isLive, liveFrames } from "../../src/DashboardBuilder/Features/Core/live.js";

const fakeFrames = () => {
  const queue = new Map(); let next = 1;
  return {
    raf: (fn) => { queue.set(next, fn); return next++; },
    caf: (id) => queue.delete(id),
    flush: () => { const fns = [...queue.values()]; queue.clear(); fns.forEach((f) => f()); },
    pending: () => queue.size,
  };
};

test("ticks coalesce to one apply per frame, with the newest value, under isLive()", () => {
  const f = fakeFrames(), seen = [];
  const frames = liveFrames((v) => seen.push([v, isLive()]), f.raf, f.caf);
  frames.push(10); frames.push(20); frames.push(30);
  assert.equal(f.pending(), 1);
  assert.deepEqual(seen, []);
  f.flush();
  assert.deepEqual(seen, [[30, true]]);
  assert.equal(isLive(), false);
});

test("a later push schedules a new frame", () => {
  const f = fakeFrames(), seen = [];
  const frames = liveFrames((v) => seen.push(v), f.raf, f.caf);
  frames.push(1); f.flush(); frames.push(2); f.flush();
  assert.deepEqual(seen, [1, 2]);
});

test("cancel drops the pending frame (the release commits the final value)", () => {
  const f = fakeFrames(), seen = [];
  const frames = liveFrames((v) => seen.push(v), f.raf, f.caf);
  frames.push(5); frames.cancel();
  assert.equal(f.pending(), 0);
  f.flush();
  assert.deepEqual(seen, []);
  frames.cancel(); // nothing pending: harmless
});

test("isLive() is reset even when apply throws", () => {
  const f = fakeFrames();
  const frames = liveFrames(() => { throw new Error("boom"); }, f.raf, f.caf);
  frames.push(1);
  assert.throws(() => f.flush(), /boom/);
  assert.equal(isLive(), false);
});
