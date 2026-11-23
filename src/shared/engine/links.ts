// 3×3 grid, cells 0–8 in row-major order (0 = top-left, 8 = bottom-right).
export type Cell = number;
export type Dir = 'up' | 'down' | 'left' | 'right';
export const DIRS: readonly Dir[] = ['up', 'down', 'left', 'right'];

// shortcut: orthogonal only (4 directions), switch to 8 if the playtests want diagonals.
const DELTA: Record<Dir, [number, number]> = {
  up: [-1, 0],
  down: [1, 0],
  left: [0, -1],
  right: [0, 1],
};

/** The cell `dir` points at from `cell`, or null if it points off the grid. */
export function target(cell: Cell, dir: Dir): Cell | null {
  const [dr, dc] = DELTA[dir];
  const r = Math.floor(cell / 3) + dr;
  const c = (cell % 3) + dc;
  return r < 0 || r > 2 || c < 0 || c > 2 ? null : r * 3 + c;
}

/** Per character: how many of its 2 arrows point at another character (0, 1 = single, 2 = double). */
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
