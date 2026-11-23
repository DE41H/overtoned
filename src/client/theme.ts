// Design tokens: a midnight concert. The opponent is a living record; everything else stays quiet.
export const COLORS = {
  ink: 0x1a1030, // background
  velvet: 0x2b1b4a, // stage tiles
  velvetLine: 0x3d2a63,
  gold: 0xf4c95d, // footlights: selection, moves, your attacks
  alarm: 0xff3b4e, // incoming attacks
  ash: 0x5a5566, // a fighter with no HP left
  paper: 0xf6efe3, // text
  heart: 0xff6fb5,
  fighters: [0xff8a3d, 0x3cc9b0, 0x7aa2ff],
} as const;

export const CSS = {
  paper: '#f6efe3',
  gold: '#f4c95d',
  muted: '#a99cc4',
  alarm: '#ff3b4e',
} as const;

export const FONTS = {
  display: "'Overtoned Display', Georgia, serif",
  ui: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
} as const;

export const FIGHTER_NAMES = ['Brass', 'Verdigris', 'Lilac'] as const;

/** True when the player asked the OS for less motion: no shakes or big flashes. */
export const REDUCED_MOTION =
  typeof matchMedia === 'function' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Linear blend between two 0xRRGGBB colours, `t` in 0–1. */
export function mix(a: number, b: number, t: number): number {
  const k = Math.min(1, Math.max(0, t));
  const ch = (shift: number) =>
    Math.round(((a >> shift) & 255) * (1 - k) + ((b >> shift) & 255) * k) <<
    shift;
  return ch(16) | ch(8) | ch(0);
}

/** CSS colour for a 0xRRGGBB number, for drawing on a 2D canvas. */
export function rgba(c: number, a = 1): string {
  return `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`;
}

/** 0→1 over `ms` after `since`, clamped; 1 when the event never happened. */
export function progress(now: number, since: number, ms: number): number {
  return Math.min(1, Math.max(0, (now - since) / ms));
}

export const easeOut = (t: number) => 1 - (1 - t) ** 3;
