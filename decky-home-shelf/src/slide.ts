/**
 * Moves a layer (the page up and down, the recently played row sideways) as a GPU animation.
 *
 * A single press eases in and out gently. A press that comes while the layer is still moving
 * (holding the D-pad, quick taps) carries on at the speed it's already going and eases out at the
 * new place, so the motion never stops and restarts between presses and never falls far behind.
 * The browser's compositor draws it, so it stays smooth even while Steam is busy.
 */

type Curve = [number, number, number, number];
/** From standing still: gentle start, gentle stop. */
const REST: Curve = [0.45, 0.05, 0.25, 1];
const REST_SLOPE = REST[1] / REST[0];

/** A CSS cubic-bezier timing function: progress at time p, and how fast it's changing there. */
function bezier([x1, y1, x2, y2]: Curve) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (u: number) => ((ax * u + bx) * u + cx) * u;
  const Y = (u: number) => ((ay * u + by) * u + cy) * u;
  const dX = (u: number) => (3 * ax * u + 2 * bx) * u + cx;
  const dY = (u: number) => (3 * ay * u + 2 * by) * u + cy;
  const solve = (x: number) => {
    let u = x;
    for (let i = 0; i < 8; i++) {
      const e = X(u) - x;
      const d = dX(u);
      if (Math.abs(e) < 1e-7 || Math.abs(d) < 1e-6) break;
      u -= e / d;
    }
    if (u >= 0 && u <= 1 && Math.abs(X(u) - x) < 1e-4) return u;
    let lo = 0, hi = 1;
    u = x;
    for (let i = 0; i < 40; i++) {
      if (X(u) < x) lo = u;
      else hi = u;
      u = (lo + hi) / 2;
    }
    return u;
  };
  return {
    at: (p: number) => Y(solve(p)),
    slope: (p: number) => {
      const u = solve(p);
      const d = dX(u);
      return d > 1e-6 ? dY(u) / d : 0;
    },
  };
}

type Run = { from: number; to: number; dur: number; curve: Curve; start: number; anim?: Animation };
const runs = new WeakMap<HTMLElement, Run>();
const targets = new WeakMap<HTMLElement, number>();

const transform = (axis: "x" | "y", v: number) => (axis === "y" ? `translate3d(0, ${-v}px, 0)` : `translate3d(${-v}px, 0, 0)`);
const now = (el: HTMLElement) => (el.ownerDocument.defaultView ?? window).performance.now();

/** Where the layer is drawn right now (pixels moved), and how fast it's going (pixels per ms). */
export function where(el: HTMLElement): { at: number; speed: number } {
  const run = runs.get(el);
  const target = targets.get(el) ?? 0;
  if (!run) return { at: target, speed: 0 };
  // The animation's own clock: it only starts counting once it's actually on screen.
  const t = run.anim ? (typeof run.anim.currentTime === "number" ? run.anim.currentTime : 0) : now(el) - run.start;
  if (t >= run.dur) return { at: run.to, speed: 0 };
  const b = bezier(run.curve);
  const p = Math.max(0, t / run.dur);
  const d = run.to - run.from;
  return { at: run.from + d * b.at(p), speed: (d * b.slope(p)) / run.dur };
}

/**
 * Moves `el` so it's shifted `to` pixels (up for "y", left for "x").
 * `rest`: how long a move from standing still takes; `moving`: a move that takes over from one
 * still running. `animate: false` jumps there (arriving on Home, following a finger).
 */
export function slide(el: HTMLElement, axis: "x" | "y", to: number, { animate = true, rest = 520, moving = 380 } = {}) {
  const { at, speed } = where(el);
  const run = runs.get(el);
  targets.set(el, to);
  el.style.transform = transform(axis, to);
  if (run) {
    run.anim?.cancel();
    runs.delete(el);
  }
  const d = to - at;
  if (!animate || (Math.abs(d) < 0.5 && Math.abs(speed) < 0.02)) {
    if (typeof el.animate !== "function") {
      // Fallback mode (CSS transition): apply now, without animating.
      el.style.transition = "none";
      void el.offsetWidth;
    }
    return;
  }

  const fast = Math.abs(speed) > 0.05;
  const dur = fast ? moving : rest;
  let curve = REST;
  if (Math.abs(d) >= 1) {
    // Start at the speed it's already going: the curve's starting slope is that speed.
    const s = (speed * dur) / d;
    if (s > REST_SLOPE || s < 0) {
      const x1 = s > 0 ? Math.min(0.33, 0.95 / s) : 0.33;
      curve = [x1, Math.max(-1, Math.min(1, s * x1)), 0.25, 1];
    }
  }
  const easing = `cubic-bezier(${curve.map((n) => +n.toFixed(4)).join(", ")})`;

  if (typeof el.animate === "function") {
    const anim = el.animate([{ transform: transform(axis, at) }, { transform: transform(axis, to) }], { duration: dur, easing });
    // `at` is where the last frame drew it. Start the new move on that same clock, so the next
    // frame carries straight on from there instead of standing still for a frame.
    const clock = el.ownerDocument.timeline?.currentTime;
    if (typeof clock === "number") anim.startTime = clock;
    const r: Run = { from: at, to, dur, curve, start: now(el), anim };
    runs.set(el, r);
    anim.onfinish = () => {
      if (runs.get(el) === r) runs.delete(el);
    };
  } else {
    // No Web Animations: a CSS transition from where it is now.
    el.style.transition = "none";
    el.style.transform = transform(axis, at);
    void el.offsetWidth;
    el.style.transition = `transform ${dur}ms ${easing}`;
    el.style.transform = transform(axis, to);
    runs.set(el, { from: at, to, dur, curve, start: now(el) });
  }
}
