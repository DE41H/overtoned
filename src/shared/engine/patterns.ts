import type { Cell } from './links.ts';
import { rng } from './rng.ts';

/**
 * One attack. Its first wave lands when the attack's countdown runs out; each later wave gets
 * `gapMs` more. Every wave hits at most 6 cells, so at least 3 squares are always safe.
 */
export type Pattern = {
  level: number;
  name: string;
  gapMs: number;
  steps: Cell[][];
};

export const LEVEL_COUNT = 10;
const SLOW_MS = 2500;
const FAST_MS = 1500;
const MAX_HIT = 6;

// Cells are bitmasks here (bit i = cell i) so shapes are cheap to transform and compare.
const ALL = 0b111_111_111;
const bits = (cells: readonly Cell[]) =>
  cells.reduce((m, c) => m | (1 << c), 0);
const cellsOf = (m: number): Cell[] =>
  [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((c) => m & (1 << c));
/** Squares in a mask: SWAR popcount, no allocation. */
const size = (m: number) => {
  m -= (m >> 1) & 0x55555555;
  m = (m & 0x33333333) + ((m >> 2) & 0x33333333);
  return (((m + (m >> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
};
const mapCells = (m: number, f: (r: number, c: number) => [number, number]) =>
  cellsOf(m).reduce((out, i) => {
    const [r, c] = f(Math.floor(i / 3), i % 3);
    return out | (1 << (r * 3 + c));
  }, 0);
// Every transform of every mask, worked out once: later lookups are a single array read.
const ROT = Int16Array.from({ length: ALL + 1 }, (_, m) =>
  mapCells(m, (r, c) => [c, 2 - r])
); // 90° clockwise
const MIRROR = Int16Array.from({ length: ALL + 1 }, (_, m) =>
  mapCells(m, (r, c) => [r, 2 - c])
);
const rot = (m: number) => ROT[m] ?? 0;
const mirror = (m: number) => MIRROR[m] ?? 0;
/** All 8 rotations and reflections of a shape. */
const images = (m: number) => {
  const out: number[] = [];
  for (let k = 0, x = m; k < 4; k++, x = rot(x)) out.push(x, mirror(x));
  return out;
};
/** The smallest of a mask's 8 images: equal for every member of a rotation/reflection family. */
const CANON = Int16Array.from({ length: ALL + 1 }, (_, m) =>
  Math.min(...images(m))
);
const isCanon = (m: number) => CANON[m] === m;
/** One shape per family of rotations/reflections, so near-duplicates don't flood the list. */
const shapes = (n: number) =>
  Array.from({ length: ALL }, (_, i) => i + 1).filter(
    (m) => size(m) === n && isCanon(m)
  );
const shift = (m: number, dr: number, dc: number) =>
  cellsOf(m).reduce((out, i) => {
    const r = Math.floor(i / 3) + dr;
    const c = (i % 3) + dc;
    return r < 0 || r > 2 || c < 0 || c > 2 ? out : out | (1 << (r * 3 + c));
  }, 0);

const TOP = 0b000_000_111;
const BOTTOM = 0b111_000_000;
const ROWS = [TOP, 0b000_111_000, BOTTOM];
const COLS = [0b001_001_001, 0b010_010_010, 0b100_100_100];
const CORNERS = bits([0, 2, 6, 8]);
const EDGES = bits([1, 3, 5, 7]);
const X = bits([0, 2, 4, 6, 8]);
const BANDS = [[0], [1, 3], [2, 4, 6], [5, 7], [8]].map(bits); // diagonal stripes from a corner

const NAMED = new Map<number, string>();
const nameShape = (name: string, ...ms: number[]) =>
  ms.forEach((m) => images(m).forEach((x) => NAMED.set(x, name)));
nameShape('Line', ...ROWS);
nameShape('Pincer', TOP | BOTTOM);
nameShape('Slash', bits([0, 4, 8]));
nameShape('Cross', bits([1, 3, 4, 5, 7]));
nameShape('Diagonals', X);
nameShape('Corners', CORNERS);
nameShape('Diamond', EDGES);
const strikeName = (m: number) =>
  NAMED.get(m) ??
  (size(m) <= 2 ? 'Spark' : size(m) === 3 ? 'Scatter' : 'Barrage');

type Draft = Omit<Pattern, 'level'> & { masks: number[] };
const drafts: Draft[] = [];
const seen = new Set<string>();
const add = (name: string, gapMs: number, masks: number[]) => {
  if (masks.some((m) => m === 0 || size(m) > MAX_HIT)) return;
  const key = `${masks.length > 1 ? gapMs : 0}:${masks.join(',')}`;
  if (seen.has(key)) return;
  seen.add(key);
  drafts.push({ name, gapMs, masks, steps: masks.map(cellsOf) });
};
const bothSpeeds = (name: string, masks: number[]) => {
  add(name, SLOW_MS, masks);
  add(name, FAST_MS, masks);
};
/** Groups hit `width` at a time, sliding one group per wave; `bounce` sweeps back again. */
const sweep = (name: string, groups: number[]) => {
  for (const order of [groups, [...groups].reverse()])
    for (const width of [1, 2]) {
      const waves = order
        .slice(0, order.length - width + 1)
        .map((_, i) => order.slice(i, i + width).reduce((a, b) => a | b, 0));
      bothSpeeds(name, waves);
      bothSpeeds(name, [...waves, ...waves.slice(0, -1).reverse()]);
    }
};

// One-wave strikes: every set of 1–3 squares; bigger ones once per rotation/reflection (plus the
// named shapes in every orientation), so they don't crowd out the multi-wave families.
for (let m = 1; m <= ALL; m++)
  if (size(m) <= 3 || NAMED.has(m) || isCanon(m))
    add(strikeName(m), SLOW_MS, [m]);
// Earthquakes roll rows or columns across; landslides roll diagonal stripes from a corner.
sweep('Earthquake', ROWS);
sweep('Earthquake', COLS);
sweep('Landslide', BANDS);
sweep('Landslide', BANDS.map(mirror));
// Ripples spread from the centre (implodes are the same, inwards).
for (const bounce of [false, true]) {
  const out = [1 << 4, EDGES, CORNERS];
  const back = bounce ? out.slice(0, -1).reverse() : [];
  bothSpeeds('Ripple', [...out, ...back]);
  bothSpeeds('Implode', [...[...out].reverse(), ...[...back].reverse()]);
}
// Checker: the diagonals and the diamond take turns.
for (const len of [2, 3, 4])
  for (const first of [X, EDGES])
    bothSpeeds(
      'Checker',
      Array.from({ length: len }, (_, k) =>
        k % 2 ? (first === X ? EDGES : X) : first
      )
    );
// Spin: a shape turns a quarter each wave, either way round.
for (const n of [2, 3, 4])
  for (const s of shapes(n)) {
    if (rot(s) === s) continue;
    const r1 = rot(s);
    const r2 = rot(r1);
    const r3 = rot(r2);
    bothSpeeds('Spin', [s, r1, r2, r3]);
    bothSpeeds('Spin', [s, r3, r2, r1]);
  }
// Swap: a shape, then everything it missed. Slow only: every fighter has to cross over.
for (const n of [4, 5])
  for (const s of shapes(n)) add('Swap', SLOW_MS, [s, s ^ ALL]);
// Chase: a shape slides one square per wave until it leaves the grid.
for (const n of [1, 2, 3])
  for (const s of shapes(n))
    for (const [dr, dc] of [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ] as const) {
      const waves = [s];
      for (
        let m = shift(s, dr, dc);
        m && waves.length < 3;
        m = shift(m, dr, dc)
      )
        waves.push(m);
      if (waves.length > 1) bothSpeeds('Chase', waves);
    }
// Orbit: an arc of the outer ring steps one square round per wave.
const RING = [0, 1, 2, 5, 8, 7, 6, 3]; // clockwise from the top-left corner
const arc = (from: number, len: number) =>
  bits(RING.filter((_, i) => (((i - from) % 8) + 8) % 8 < len));
for (const len of [2, 3])
  for (const from of [0, 1])
    for (const dir of [1, -1])
      for (const waves of [4, 6])
        bothSpeeds(
          'Orbit',
          Array.from({ length: waves }, (_, k) => arc(from + k * dir, len))
        );
// Snake: a short segment slithers along a zigzag path through the grid.
const ZIGZAG = [0, 1, 2, 5, 4, 3, 6, 7, 8];
for (const path of [ZIGZAG, ZIGZAG.map((c) => (c % 3) * 3 + Math.floor(c / 3))])
  for (const order of [path, [...path].reverse()])
    for (const len of [2, 3])
      for (let from = 0; from + 3 + len <= 9; from += 2)
        bothSpeeds(
          'Snake',
          Array.from({ length: 4 }, (_, k) =>
            bits(order.slice(from + k, from + k + len))
          )
        );
// Bloom grows from a corner one diagonal stripe at a time; Wilt shrinks back into it.
for (
  let k = 0, grow = [BANDS[0] ?? 0, bits([0, 1, 3]), bits([0, 1, 2, 3, 4, 6])];
  k < 4;
  k++, grow = grow.map(rot)
) {
  bothSpeeds('Bloom', grow);
  bothSpeeds('Wilt', [...grow].reverse());
}
// Squeeze: both outer rows (or columns), then the middle one. Slow only, like Swap.
for (const lines of [ROWS, COLS]) {
  const [a = 0, mid = 0, b = 0] = lines;
  add('Squeeze', SLOW_MS, [a | b, mid]);
  add('Squeeze', SLOW_MS, [mid, a | b]);
}
// Rain: a few random drops per wave (fixed seed, so the list never changes).
const drop = rng(1234);
while (drafts.length < 1000) {
  const waves = Array.from({ length: 3 + Math.floor(drop() * 3) }, () => {
    let m = 0;
    while (size(m) < 2 + Math.floor(drop() * 2))
      m |= 1 << Math.floor(drop() * 9);
    return m;
  });
  add('Rain', drop() < 0.5 ? SLOW_MS : FAST_MS, waves);
}

/**
 * How hard a pattern is: how much of the grid one wave covers, plus every later wave, weighted by how
 * many squares it newly threatens (a Swap hits exactly where you just fled) and how little time it gives.
 */
const difficulty = (d: Draft) =>
  Math.max(...d.masks.map(size)) +
  d.masks
    .slice(1)
    .reduce(
      (n, m, k) =>
        n +
        (d.gapMs === FAST_MS ? 1.7 : 1) *
          (0.6 + 0.3 * size(m & ~(d.masks[k] ?? 0))),
      0
    ) +
  d.masks.reduce((n, m) => n + size(m), 0) / 100;

/** Every pattern, easiest first, split into LEVEL_COUNT equal levels (about 100 each). */
export const LEVELS: Pattern[][] = Array.from(
  { length: LEVEL_COUNT },
  () => []
);
drafts
  .map((d, i) => ({ d, i, score: difficulty(d) }))
  .sort((a, b) => a.score - b.score || a.i - b.i)
  .forEach(({ d }, i, all) => {
    const level = Math.floor((i * LEVEL_COUNT) / all.length) + 1;
    LEVELS[level - 1]?.push({
      level,
      name: d.name,
      gapMs: d.gapMs,
      steps: d.steps,
    });
  });
