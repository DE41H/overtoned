import { legalMoves } from '../../shared/engine/engine.ts';
import { COLORS, easeOut, progress } from '../theme.ts';
import { center, LAUNCH_MS, waveStart, type Frame } from './frame.ts';
import type { Pen } from './pen.ts';

/**
 * The grid and the running attack: red hatching that thickens as its countdown runs out, a frame
 * closing in and the seconds left. The wave after it shows as a faint outline so players can plan.
 */
export function drawAttack({
  base: b,
  fx,
  texts: tx,
  L,
  s,
  now,
  pulse,
}: Frame): void {
  const { gx, gy, cell } = L;

  // Stage: the grid frame breathes with the beat.
  b.lineStyle(1.5, COLORS.ink, 0.2 + 0.25 * pulse).strokeRoundedRect(
    gx - 8,
    gy - 8,
    L.size + 16,
    L.size + 16,
    18
  );
  for (let i = 0; i < 9; i++) {
    const { x, y } = center(L, i);
    b.fillStyle(COLORS.velvet).fillRoundedRect(
      x - cell / 2 + 4,
      y - cell / 2 + 4,
      cell - 8,
      cell - 8,
      12
    );
    b.lineStyle(1.5, COLORS.ink, 0.6).strokeRoundedRect(
      x - cell / 2 + 4,
      y - cell / 2 + 4,
      cell - 8,
      cell - 8,
      12
    );
  }

  const run = s.over ? null : s.attack;
  const counts = new Array<number>(9).fill(0);
  const jolt = 1 - progress(now, s.moveMs, 260); // the countdown flinches when a move speeds it up
  let tick = 0; // each new second pops the numbers
  if (run) {
    const left = Math.max(0, run.dueMs - now);
    const frac = Math.min(1, left / run.stepMs);
    tick = ((left % 1000) / 1000) ** 6;
    const start = waveStart(s);
    (run.pattern.steps[run.step] ?? []).forEach((c, i) => {
      // Each square lights up as the record's note reaches it (see volley.ts).
      if (now < start + i * 45 + LAUNCH_MS * 0.8) return;
      const { x, y } = center(L, c);
      hatch(
        b,
        x - cell / 2 + 4,
        y - cell / 2 + 4,
        cell - 8,
        0.22 + 0.6 * (1 - frac)
      );
      const s2 = (cell - 8) * (1 + 0.16 * frac); // stays inside its neighbours' gutters
      b.lineStyle(2.5 + 2.5 * jolt, COLORS.alarm, 0.5 + 0.5 * (1 - frac));
      b.strokeRoundedRect(x - s2 / 2, y - s2 / 2, s2, s2, 14);
      counts[c] = Math.ceil(left / 1000);
    });
    for (const c of run.pattern.steps[run.step + 1] ?? []) {
      const { x, y } = center(L, c);
      b.lineStyle(2, COLORS.alarm, 0.35).strokeRoundedRect(
        x - cell / 2 + 12,
        y - cell / 2 + 12,
        cell - 24,
        cell - 24,
        10
      );
    }
  }
  const landing = s.lastLanding;
  const since = landing ? now - landing.timeMs : Infinity;
  if (landing && since < 380) {
    const p = since / 380;
    for (const c of landing.cells) {
      const { x, y } = center(L, c);
      fx.fillStyle(COLORS.alarm, 0.75 * (1 - p)).fillRoundedRect(
        x - cell / 2 + 4,
        y - cell / 2 + 4,
        cell - 8,
        cell - 8,
        12
      );
      fx.lineStyle(4 * (1 - p), COLORS.alarm, 1 - p).strokeCircle(
        x,
        y,
        cell * (0.3 + 0.22 * easeOut(p)) // stays inside its own cell
      );
    }
  }

  counts.forEach((n, i) => {
    if (n <= 0) return;
    const { x, y } = center(L, i);
    tx.text(String(n), x - cell * 0.31, y - cell * 0.31, {
      size: 24,
      font: 'display',
      ox: 0.5,
      oy: 0.5,
      stroke: 5,
      scale: 1 + 0.4 * jolt + 0.3 * tick,
      alpha: 0.95,
    });
  });
}

/** Gold corner brackets where the selected fighter can go, and the heart pickup. */
export function drawHints(
  { base: b, L, s, now, pulse }: Frame,
  selected: number | null
): void {
  const { cell } = L;
  const moves =
    selected === null || s.over ? [] : legalMoves(s.positions, selected);
  for (const m of moves) {
    const { x, y } = center(L, m);
    const inset = cell * 0.14 - 3 * pulse;
    const half = cell / 2 - inset;
    const arm = cell * 0.16;
    b.fillStyle(COLORS.gold, 0.08).fillRoundedRect(
      x - half,
      y - half,
      half * 2,
      half * 2,
      8
    );
    b.lineStyle(2.5, COLORS.gold, 0.95);
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const) {
      b.lineBetween(
        x + sx * half,
        y + sy * half,
        x + sx * (half - arm),
        y + sy * half
      );
      b.lineBetween(
        x + sx * half,
        y + sy * half,
        x + sx * half,
        y + sy * (half - arm)
      );
    }
  }

  // Heart pickup: pops in, then bobs gently.
  if (s.heart !== null) {
    const { x, y } = center(L, s.heart);
    const p = progress(now, s.heartMs, 320);
    const scale = p < 1 ? easeOut(p) * (1 + 0.25 * Math.sin(p * Math.PI)) : 1;
    heart(b, x, y + Math.sin(now / 320) * 4, cell * 0.2 * scale);
  }
}

function hatch(g: Pen, x: number, y: number, c: number, alpha: number) {
  g.fillStyle(COLORS.alarm, alpha * 0.12).fillRoundedRect(x, y, c, c, 12);
  g.lineStyle(2.5, COLORS.alarm, alpha); // pencil hatching
  for (let d = -c + 10; d < c; d += 16) {
    g.lineBetween(
      x + Math.max(0, d),
      y + Math.max(0, -d),
      x + Math.min(c, c + d),
      y + Math.min(c, c - d)
    );
  }
}

function heart(g: Pen, x: number, y: number, r: number) {
  g.fillStyle(COLORS.heart);
  g.fillCircle(x - r * 0.55, y - r * 0.3, r * 0.62).fillCircle(
    x + r * 0.55,
    y - r * 0.3,
    r * 0.62
  );
  g.fillTriangle(
    x - r * 1.15,
    y - r * 0.1,
    x + r * 1.15,
    y - r * 0.1,
    x,
    y + r * 1.2
  );
  g.fillStyle(COLORS.bg, 0.85).fillCircle(x - r * 0.6, y - r * 0.5, r * 0.18);
}
