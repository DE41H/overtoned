// Hand-drawn path helpers: lines bow and overshoot a little, circles wobble and don't quite close.
// `seed` fixes a shape's wobble, so a drawing keeps its look from frame to frame instead of boiling.

// mulberry32, the same generator as shared/engine/rng.ts, kept in module state so the hundreds of
// strokes drawn each frame don't each allocate a closure.
/** The only canvas calls these helpers make, so tests can pass a recorder. */
type Path = Pick<
  CanvasRenderingContext2D,
  'moveTo' | 'lineTo' | 'quadraticCurveTo'
>;

let state = 0;
const reseed = (seed: number) => {
  state = seed >>> 0;
};
const r = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const jitter = (amp: number) => (r() - 0.5) * 2 * amp;

export function sketchLine(
  c: Path,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  seed: number
): void {
  reseed(seed);
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const amp = Math.min(1.6, len * 0.015);
  const over = Math.min(4, len * 0.04); // ends flick past the corner, like a quick pen stroke
  const o1 = over * r();
  const o2 = over * r();
  const bow = jitter(amp) * 1.5;
  c.moveTo(x1 - ux * o1 + jitter(amp), y1 - uy * o1 + jitter(amp));
  c.quadraticCurveTo(
    (x1 + x2) / 2 - uy * bow,
    (y1 + y2) / 2 + ux * bow,
    x2 + ux * o2 + jitter(amp),
    y2 + uy * o2 + jitter(amp)
  );
}

export function sketchRect(
  c: Path,
  x: number,
  y: number,
  w: number,
  h: number,
  seed: number
): void {
  sketchLine(c, x, y, x + w, y, seed);
  sketchLine(c, x + w, y, x + w, y + h, seed + 1);
  sketchLine(c, x + w, y + h, x, y + h, seed + 2);
  sketchLine(c, x, y + h, x, y, seed + 3);
}

export function sketchArc(
  c: Path,
  x: number,
  y: number,
  rad: number,
  from: number,
  to: number,
  seed: number
): void {
  reseed(seed);
  const full = to - from >= Math.PI * 2 - 1e-6;
  const start = full ? r() * Math.PI * 2 : from;
  const sweep = to - from + (full ? 0.3 + r() * 0.3 : 0); // a full circle overlaps its start
  const steps = Math.max(10, Math.ceil((Math.abs(sweep) * rad) / 5));
  const wob = Math.min(1.8, rad * 0.04);
  const phase = r() * Math.PI * 2;
  const k = 2 + Math.floor(r() * 2);
  const grow = full ? wob : 0;
  const da = sweep / steps;
  for (let i = 0; i <= steps; i++) {
    const a = start + da * i;
    const rr = rad + wob * Math.sin(a * k + phase) + (grow * i) / steps;
    c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
}
