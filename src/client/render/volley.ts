import { COLORS, easeOut, progress } from '../theme.ts';
import { center, LAUNCH_MS, waveStart, type Frame } from './frame.ts';

const STAGGER_MS = 45;

/**
 * The record attacks: when a wave starts, a red note flies from the record to each target square;
 * when it lands, a pen stroke slashes from the record down onto every square it hit.
 */
export function drawVolley({ fx, L, s, now }: Frame): void {
  const from = { x: L.rx, y: L.ry + L.r * 0.5 };
  const run = s.over ? null : s.attack;
  if (run) {
    const start = waveStart(s);
    (run.pattern.steps[run.step] ?? []).forEach((c, i) => {
      const t = progress(now, start + i * STAGGER_MS, LAUNCH_MS);
      if (t <= 0 || t >= 1) return;
      const to = center(L, c);
      const e = easeOut(t);
      // Arcs out sideways, then drops onto the square.
      const side = (to.x - from.x) * 0.25;
      const x = from.x + (to.x - from.x) * e + side * Math.sin(t * Math.PI);
      const y =
        from.y + (to.y - from.y) * e - L.cell * 0.35 * Math.sin(t * Math.PI);
      note(fx, x, y, L.cell * 0.09 * (1 + 0.4 * Math.sin(t * Math.PI)));
    });
  }

  const landing = s.lastLanding;
  const p = landing ? progress(now, landing.timeMs, 260) : 1;
  if (!landing || p >= 1) return;
  fx.lineStyle(4 * (1 - p), COLORS.alarm, 1 - p);
  for (const c of landing.cells) {
    const to = center(L, c);
    const k = Math.min(1, p * 3); // the stroke draws in fast, then fades
    fx.lineBetween(
      from.x,
      from.y,
      from.x + (to.x - from.x) * k,
      from.y + (to.y - from.y) * k
    );
  }
}

/** An eighth note: head, stem and flag. */
function note(fx: Frame['fx'], x: number, y: number, r: number): void {
  fx.fillStyle(COLORS.alarm).fillCircle(x, y, r);
  fx.lineStyle(2, COLORS.ink).strokeCircle(x, y, r);
  fx.lineBetween(x + r, y, x + r, y - r * 3);
  fx.lineBetween(x + r, y - r * 3, x + r * 2, y - r * 1.8);
}
