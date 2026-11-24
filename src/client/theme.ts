// Design tokens: a sketchbook page. Ink lines on paper, muted pastels; the black record is the one bold element.
export const COLORS = {
  bg: 0xf3efe6, // the page
  ink: 0x1c1a1f, // pen lines, faces
  velvet: 0xe7e1d4, // stage tiles: a shade under the page
  velvetLine: 0x55505c, // grooves on the record
  gold: 0xd29b1c, // marker yellow: selection, moves, your attacks
  alarm: 0xd6453d, // incoming attacks
  ash: 0xbab4aa, // a fighter with no HP left
  paper: 0x1c1a1f, // text and highlights (ink, on this page)
  heart: 0xe0708f,
  fighters: [0xf0a37a, 0x7cc4b0, 0x9fb1e6],
} as const;

export const CSS = {
  bg: '#f3efe6',
  ink: '#1c1a1f',
  paper: '#1c1a1f',
  gold: '#b8850f',
  muted: '#8a8478',
  alarm: '#d6453d',
} as const;

export const FONTS = {
  display: "'Overtoned Display', 'Comic Sans MS', cursive",
  ui: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
} as const;

export const FIGHTER_NAMES = ['Orange', 'Green', 'Blue'] as const;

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

const rgbaCache = new Map<number, string>();
/**
 * CSS colour for a 0xRRGGBB number, for drawing on a 2D canvas. Alpha is kept to 1/1000 (finer than
 * the canvas's 8 bits), so the strings repeat and are built once: the battle asks for hundreds a frame.
 */
export function rgba(c: number, a = 1): string {
  const q = a >= 1 ? 1000 : a > 0 ? Math.round(a * 1000) : 0; // the canvas clamps alpha too
  const key = c * 2048 + q;
  let css = rgbaCache.get(key);
  if (css === undefined) {
    if (rgbaCache.size > 8192) rgbaCache.clear();
    css = `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${q / 1000})`;
    rgbaCache.set(key, css);
  }
  return css;
}

/** 0→1 over `ms` after `since`, clamped; 1 when the event never happened. */
export function progress(now: number, since: number, ms: number): number {
  return Math.min(1, Math.max(0, (now - since) / ms));
}

export const easeOut = (t: number) => 1 - (1 - t) ** 3;
