// 3×3 grid, cells 0–8 in row-major order (0 = top-left, 8 = bottom-right).
export type Cell = number;
export type Dir =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'up-left'
  | 'up-right'
  | 'down-left'
  | 'down-right';
/** Ways a fighter can step: one square, never diagonally. */
export const MOVES: readonly Dir[] = ['up', 'down', 'left', 'right'];
/** Ways an arrow can point: any of the 8 neighbours. */
export const DIRS: readonly Dir[] = [
  ...MOVES,
  'up-left',
  'up-right',
  'down-left',
  'down-right',
];

/** [row, column] step for each direction. */
export const DELTA: Readonly<Record<Dir, readonly [number, number]>> = {
  up: [-1, 0],
  down: [1, 0],
  left: [0, -1],
  right: [0, 1],
  'up-left': [-1, -1],
  'up-right': [-1, 1],
  'down-left': [1, -1],
  'down-right': [1, 1],
};

/** The cell `dir` points at from `cell`, or null if it points off the grid. */
export function target(cell: Cell, dir: Dir): Cell | null {
  const [dr, dc] = DELTA[dir];
  const r = Math.floor(cell / 3) + dr;
  const c = (cell % 3) + dc;
  return r < 0 || r > 2 || c < 0 || c > 2 ? null : r * 3 + c;
}

/** Per character: how many of its arrows point at another character. */
export function linkCounts(
  positions: readonly Cell[],
  arrows: readonly (readonly Dir[])[]
): number[] {
  return positions.map(
    (cell, i) =>
      (arrows[i] ?? []).filter((d) => {
        const t = target(cell, d);
        return t !== null && t !== cell && positions.includes(t);
      }).length
  );
}

/** True when every arrow of every character points at a teammate. */
export function fullyLinked(
  positions: readonly Cell[],
  arrows: readonly (readonly Dir[])[]
): boolean {
  const counts = linkCounts(positions, arrows);
  return positions.every((_, i) => counts[i] === (arrows[i] ?? []).length);
}

/** Arrows for standing at `positions`: each character points at every teammate it touches. */
export function arrowsFor(positions: readonly Cell[]): Dir[][] {
  return positions.map((a) =>
    DIRS.filter((d) => {
      const t = target(a, d);
      return t !== null && positions.includes(t);
    })
  );
}

/**
 * Every arrow set 3 characters can fully link on this grid: one per touching formation (8-way),
 * shifts of the same shape merged. Arrows always come in pairs pointing at each other.
 * Rolled by index, so changing this list changes every day's arrows (and replayed scores).
 */
export const FORMATIONS: readonly Dir[][][] = (() => {
  const found = new Map<string, Dir[][]>();
  for (let a = 0; a < 9; a++)
    for (let b = 0; b < 9; b++)
      for (let c = 0; c < 9; c++) {
        if (a === b || b === c || a === c) continue;
        const arrows = arrowsFor([a, b, c]);
        // 3 characters are all linked once they share at least 2 touching pairs (4 arrows).
        if (arrows.flat().length >= 4)
          found.set(JSON.stringify(arrows), arrows);
      }
  return [...found.values()];
})();
