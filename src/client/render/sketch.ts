import { rng } from '../../shared/engine/rng';

// Hand-drawn path helpers: lines bow and overshoot a little, circles wobble and don't quite close.
// `seed` fixes a shape's wobble, so a drawing keeps its look from frame to frame instead of boiling.

export function sketchLine(
  c: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  seed: number
): void {
  const r = rng(seed);
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const amp = Math.min(1.6, len * 0.015);
  const j = () => (r() - 0.5) * 2 * amp;
  const over = Math.min(4, len * 0.04); // ends flick past the corner, like a quick pen stroke
  const o1 = over * r();
  const o2 = over * r();
  const bow = j() * 1.5;
  c.moveTo(x1 - ux * o1 + j(), y1 - uy * o1 + j());
  c.quadraticCurveTo(
    (x1 + x2) / 2 - uy * bow,
    (y1 + y2) / 2 + ux * bow,
    x2 + ux * o2 + j(),
    y2 + uy * o2 + j()
  );
}

export function sketchRect(
  c: CanvasRenderingContext2D,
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
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  rad: number,
  from: number,
  to: number,
  seed: number
): void {
  const r = rng(seed);
  const full = to - from >= Math.PI * 2 - 1e-6;
  const start = full ? r() * Math.PI * 2 : from;
  const sweep = to - from + (full ? 0.3 + r() * 0.3 : 0); // a full circle overlaps its start
  const steps = Math.max(10, Math.ceil((Math.abs(sweep) * rad) / 5));
  const wob = Math.min(1.8, rad * 0.04);
  const phase = r() * Math.PI * 2;
  const k = 2 + Math.floor(r() * 2);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = start + sweep * t;
    const rr = rad + wob * Math.sin(a * k + phase) + (full ? wob * t : 0);
    c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
}
