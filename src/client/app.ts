import { CSS, progress, REDUCED_MOTION } from './theme.ts';

/** Where and when a touch, click or pen landed. `at` is its performance.now() time; `id` tells fingers apart. */
export type Touch = { x: number; y: number; at: number; id: number };

/**
 * One screen of the game. `frame` runs every animation frame with the page already cleared.
 * `still` returning true lets the loop keep the last picture instead of redrawing an unchanged one.
 */
export type Scene = {
  enter(): void;
  frame(c: CanvasRenderingContext2D, now: number, dt: number): void;
  still?(now: number): boolean;
  down?(t: Touch): void;
  move?(t: Touch): void;
  up?(t: Touch): void;
  cancel?(id: number): void;
  resize?(): void;
};

export type SceneName =
  'Boot' | 'Menu' | 'Demo' | 'Battle' | 'Results' | 'Leaderboard';

const FADE_MS = 220; // each scene fades in from a blank page
const MAX_DPR = 2; // the battle redraws the whole screen every frame; 3× DPR fills 9× the pixels

/** Screen size in CSS pixels; all drawing and pointer coordinates use these. */
export const screen = { width: 1, height: 1 };

const el = document.getElementById('game');
if (!(el instanceof HTMLCanvasElement)) throw new Error('missing #game canvas');
const canvas = el;
const ctx = canvas.getContext('2d', { alpha: false });
if (!ctx) throw new Error('2D canvas unavailable');

let scenes: Record<SceneName, Scene> | null = null;
let current: Scene | null = null;
let enteredAt = -Infinity;
let fade = false;
let dpr = 1;
let last = performance.now();
const shaking = { until: 0, mag: 0 };
/** Something changed outside the scene's own animation (input, resize), so the next frame must draw. */
let dirty = true;

export function isScene(name: string): name is SceneName {
  return scenes !== null && name in scenes;
}

export function isCurrent(scene: Scene): boolean {
  return current === scene;
}

export function go(name: SceneName): void {
  if (!scenes) return;
  current = scenes[name];
  fade = name !== 'Boot';
  enteredAt = performance.now();
  dirty = true;
  current.enter();
}

/** Asks for a redraw on the next frame (for changes a scene makes outside its animation, like data arriving). */
export function invalidate(): void {
  dirty = true;
}

/** Jolts everything drawn by `mag` px for `ms`. Skipped under reduced motion. */
export function shake(mag: number, ms: number): void {
  if (REDUCED_MOTION) return;
  shaking.mag = mag;
  shaking.until = performance.now() + ms;
}

function resize() {
  const r = canvas.getBoundingClientRect();
  screen.width = Math.max(1, r.width);
  screen.height = Math.max(1, r.height);
  dpr = Math.min(MAX_DPR, devicePixelRatio || 1);
  canvas.width = Math.round(screen.width * dpr);
  canvas.height = Math.round(screen.height * dpr);
  dirty = true;
  current?.resize?.();
  watchDpr();
}

let watchedDpr = 0;
/** Moving to a screen with another pixel density changes no CSS size, so the observer misses it. */
function watchDpr() {
  const d = devicePixelRatio || 1;
  if (d === watchedDpr) return;
  watchedDpr = d;
  matchMedia(`(resolution: ${d}dppx)`).addEventListener('change', resize, {
    once: true,
  });
}

function touch(e: PointerEvent): Touch {
  const r = canvas.getBoundingClientRect();
  const now = performance.now();
  // The event's own time, not when the handler ran: taps queue behind a busy frame.
  const at = e.timeStamp > 0 && e.timeStamp <= now ? e.timeStamp : now;
  return { x: e.clientX - r.left, y: e.clientY - r.top, at, id: e.pointerId };
}

function loop(t: number) {
  requestAnimationFrame(loop); // first, so an error in one frame can't stop the game
  const dt = Math.min(100, Math.max(0, t - last));
  last = t;
  if (shaking.until && t >= shaking.until) {
    shaking.until = 0;
    dirty = true; // draw once more without the offset
  }
  const still =
    !dirty &&
    t >= shaking.until &&
    (!fade || t - enteredAt > FADE_MS) &&
    (current?.still?.(t) ?? false);
  if (still || !ctx) return;
  dirty = false;
  try {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = CSS.bg;
    ctx.fillRect(0, 0, screen.width, screen.height);
    if (t < shaking.until)
      ctx.translate(
        (Math.random() * 2 - 1) * shaking.mag,
        (Math.random() * 2 - 1) * shaking.mag
      );
    current?.frame(ctx, t, dt);
    const veil = fade ? 1 - progress(t, enteredAt, FADE_MS) : 0;
    if (veil > 0) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = veil;
      ctx.fillStyle = CSS.bg;
      ctx.fillRect(0, 0, screen.width, screen.height);
      ctx.globalAlpha = 1;
    }
  } catch (err) {
    console.error('frame failed', err);
    ctx.globalAlpha = 1;
  }
}

/** Sizes the canvas, wires input and starts the frame loop on `first`. */
export function start(all: Record<SceneName, Scene>, first: SceneName): void {
  scenes = all;
  resize();
  new ResizeObserver(resize).observe(canvas);
  // Every finger counts, so a fast player can tap with both thumbs.
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return; // right or middle mouse button
    e.preventDefault(); // no focus ring, no text selection, no emulated mouse events
    try {
      canvas.setPointerCapture(e.pointerId); // a swipe that ends off the canvas still reports its release
    } catch {
      // the pointer is already gone
    }
    dirty = true;
    current?.down?.(touch(e));
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.buttons || e.pointerType !== 'mouse') current?.move?.(touch(e));
  });
  canvas.addEventListener('pointerup', (e) => {
    dirty = true;
    current?.up?.(touch(e));
  });
  // The OS took the touch (an edge swipe, a scroll, a call): forget it rather than act on it.
  canvas.addEventListener('pointercancel', (e) =>
    current?.cancel?.(e.pointerId)
  );
  canvas.addEventListener('contextmenu', (e) => e.preventDefault()); // long press
  go(first);
  requestAnimationFrame(loop);
}
