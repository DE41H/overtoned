import { FORMATION_LIST } from '../data/formations.ts';

export type Cell = number;
export type Square = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type Dir = Exclude<Square, 4>;
export const MOVES: readonly Dir[] = [1, 7, 3, 5];
export const DIRS: readonly Dir[] = [0, 1, 2, 3, 5, 6, 7, 8];

export function delta(dir: Dir): [number, number] {
  return [Math.floor(dir / 3) - 1, (dir % 3) - 1];
}

export function target(cell: Cell, dir: Dir): Cell | null {
  const [dr, dc] = delta(dir);
  const r = Math.floor(cell / 3) + dr;
  const c = (cell % 3) + dc;
  return r < 0 || r > 2 || c < 0 || c > 2 ? null : r * 3 + c;
}

export function linkedArrows(
  positions: readonly Cell[],
  from: Cell,
  dirs: readonly Dir[] = DIRS
): Dir[] {
  return dirs.filter((d) => {
    const t = target(from, d);
    return t !== null && positions.includes(t);
  });
}

export function fullyLinked(
  positions: readonly Cell[],
  arrows: readonly (readonly Dir[])[]
): boolean {
  return positions.every((p, i) => {
    const mine = arrows[i] ?? [];
    return linkedArrows(positions, p, mine).length === mine.length;
  });
}

export const FORMATIONS: readonly Dir[][][] = FORMATION_LIST.map((cells, i) => {
  const arrows = cells.map((p) => linkedArrows(cells, p));
  if (arrows.some((a) => a.length === 0) || new Set(cells).size !== 3)
    throw new Error(
      `data/formations.ts row ${i + 1}: fighters must stand on 3 touching squares`
    );
  return arrows;
});
