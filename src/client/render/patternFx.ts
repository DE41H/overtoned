import type { Cell } from '../../shared/engine/links';
import { COLORS } from '../theme';
import { center, FINAL_MS, type Frame, type Shake } from './frame';

/** Extra flavour for one attack family while its wave counts down; `left` = ms until it lands. */
type WaveFx = (F: Frame, cells: readonly Cell[], left: number) => void;

/** 0→1 over a wave's final moments. */
const finalP = (left: number) => 1 - Math.max(0, left) / FINAL_MS;

// Ripple and Implode: a ring travels across the grid toward the wave.
const ring = ({ base: b, L }: Frame, k: number, alpha: number) => {
  const { x, y } = center(L, 4);
  b.lineStyle(3, COLORS.alarm, 0.5 * alpha).strokeCircle(
    x,
    y,
    L.cell * (0.2 + 1.4 * k)
  );
};

const WAVE_FX: Partial<Record<string, WaveFx>> = {
  // A drop falls into each target cell just before it lands.
  Rain: ({ base: b, L }, cells, left) => {
    if (left > FINAL_MS) return;
    const p = finalP(left);
    for (const c of cells) {
      const { x, y } = center(L, c);
      const dy = y - L.cell * 0.5 + L.cell * 0.5 * p * p;
      b.fillStyle(COLORS.alarm, 0.35 + 0.65 * p).fillTriangle(
        x - L.cell * 0.07,
        dy,
        x + L.cell * 0.07,
        dy,
        x,
        dy - L.cell * 0.2
      );
      b.fillCircle(x, dy, L.cell * 0.07);
    }
  },
  Ripple: (F, _, left) => {
    if (left <= FINAL_MS) ring(F, finalP(left), finalP(left));
  },
  Implode: (F, _, left) => {
    if (left <= FINAL_MS) ring(F, 1 - finalP(left), finalP(left));
  },
  // Arcs circle the stage for the whole attack.
  Spin: ({ base: b, L, now }) => {
    const { x, y } = center(L, 4);
    const a0 = (now / 400) % (Math.PI * 2);
    b.lineStyle(3, COLORS.alarm, 0.35);
    for (let k = 0; k < 4; k++)
      b.strokeArc(
        x,
        y,
        L.size * 0.56,
        a0 + (k * Math.PI) / 2,
        a0 + (k * Math.PI) / 2 + 0.5
      );
  },
};

const QUAKES = new Set(['Earthquake', 'Landslide']);

/** Extra flavour for some attack patterns, on top of the shared hatching and impact flash. */
export function drawPatternFx(F: Frame, shake: Shake): void {
  const { fx, L, s, now } = F;
  // Earthquakes and landslides rumble the stage as each wave lands, and leave cracks behind.
  const landing = s.lastLanding;
  const since = landing ? now - landing.timeMs : Infinity;
  if (landing && QUAKES.has(landing.name) && since < 600) {
    shake('quake', landing.timeMs, 0.007, 220);
    const p = since / 600;
    fx.lineStyle(3, COLORS.ink, 0.9 * (1 - p));
    for (const c of landing.cells) {
      const { x, y } = center(L, c);
      const h = L.cell * 0.36;
      const crack: [number, number][] = [[x - h, y - h * 0.2]];
      for (let k = 1; k <= 4; k++)
        crack.push([x - h + (k * h) / 2, y + (k % 2 ? h * 0.25 : -h * 0.2)]);
      fx.strokePoints(crack);
    }
  }
  const run = s.over ? null : s.attack;
  if (run)
    WAVE_FX[run.pattern.name]?.(
      F,
      run.pattern.steps[run.step] ?? [],
      run.dueMs - now
    );
}
