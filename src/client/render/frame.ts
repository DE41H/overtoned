import type { State } from '../../shared/engine/engine.ts';
import type { Cell } from '../../shared/engine/formations.ts';
import type { Pen } from './pen.ts';

export const FINAL_MS = 600; // pattern flourishes play in a wave's last moments
export const BEAM_MS = 160; // link beams draw between teammates
export const BOLT_MS = 380; // then bolts fly up and land on the record
export const LAUNCH_MS = 520; // the record fires a wave's notes down onto its squares

/** When the running wave started counting down: the previous landing, or the start of the run. */
export function waveStart(s: State): number {
  return s.lastLanding?.timeMs ?? 0;
}

export type Layout = {
  gx: number;
  gy: number;
  cell: number;
  size: number;
  rx: number;
  ry: number;
  r: number;
  hudY: number;
  titleY: number;
  titleFont: number;
  hudFont: number;
};

/** Everything one frame's drawers share. Layers draw bottom to top: base, fighters, fx, texts. */
export type Frame = {
  L: Layout;
  s: State;
  now: number;
  /** 1 on the beat, decaying to 0. */
  pulse: number;
  /** When the latest link's bolts reach the record. */
  landT: number;
  base: Pen;
  fighters: Pen;
  fx: Pen;
  texts: Pen;
};

/** Shakes the camera once per event: `kind` + `at` identify it, `frac` is a share of screen width. */
export type Shake = (
  kind: 'hit' | 'quake',
  at: number,
  frac: number,
  ms: number
) => void;

/**
 * One vertical stack, centred: caption (two lines reserved so it never jumps), record, grid, HUD. Every piece scales from the space left over, so nothing overlaps on small phones.
 */
export function layout(
  W: number,
  H: number,
  title: string,
  bottomPad: number
): Layout {
  const M = 16;
  const titleFont = W < 360 || H < 640 ? 18 : 21;
  const titleH = title ? Math.ceil(titleFont * 1.3 * 2) : 0;
  const r = Math.max(24, Math.min(W * 0.14, H * 0.085, 80));
  const gap = 28; // record to grid frame
  const hudH = 52; // attack name and score
  const fixed = 2 * M + titleH + r * 2.25 + gap + hudH + bottomPad;
  const size = Math.max(150, Math.min(W - 2 * M - 16, H - fixed, 480));
  const y0 = Math.max(0, (H - fixed - size) / 2);
  const titleY = y0 + M + titleH;
  const ry = titleY + 6 + r * 1.25;
  const gy = ry + r + gap;
  return {
    gx: (W - size) / 2,
    gy,
    cell: size / 3,
    size,
    rx: W / 2,
    ry,
    r,
    hudY: gy + size + 34,
    titleY,
    titleFont,
    hudFont: Math.round(Math.max(18, Math.min(size * 0.07, 28))),
  };
}

export function cellAt(L: Layout, px: number, py: number): Cell | null {
  const c = Math.floor((px - L.gx) / L.cell);
  const r = Math.floor((py - L.gy) / L.cell);
  return r < 0 || r > 2 || c < 0 || c > 2 ? null : r * 3 + c;
}

export function center(L: Layout, i: Cell): { x: number; y: number } {
  return {
    x: L.gx + (i % 3) * L.cell + L.cell / 2,
    y: L.gy + Math.floor(i / 3) * L.cell + L.cell / 2,
  };
}
