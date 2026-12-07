// Live apply for a control being dragged or typed in (D174). A tick runs the control's own commit with `isLive()` true, so the commit is
// marked live (store.updateSheet) and the view repaints without rebuilding the control. Ticks are coalesced to one per animation frame;
// the release cancels the pending frame and commits the final value for real.

let live = false;

/** True while a live tick is being applied (read by the commit that the tick runs). */
export const isLive = () => live;

/**
 * `apply(value)` runs at most once per animation frame, with the newest value pushed since, under `isLive()`.
 * `cancel()` drops a pending frame (the release is about to commit the final value).
 * `raf` / `caf` are injectable for tests.
 */
export function liveFrames(apply, raf = (fn) => requestAnimationFrame(fn), caf = (id) => cancelAnimationFrame(id)) {
  let frame = 0, latest;
  return {
    push(value) {
      latest = value;
      if (frame) return;
      frame = raf(() => {
        frame = 0;
        live = true;
        try { apply(latest); } finally { live = false; }
      });
    },
    cancel() { if (frame) { caf(frame); frame = 0; } },
  };
}
