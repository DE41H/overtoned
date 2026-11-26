import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FORMATION_LIST } from '../../src/shared/data/formations.ts';
import {
  delta,
  DIRS,
  FORMATIONS,
  fullyLinked,
  linkedArrows,
  type Dir,
  MOVES,
  target,
} from '../../src/shared/engine/formations.ts';

// The two views tests need, built on linkedArrows.
const arrowsFor = (cells: readonly number[]) =>
  cells.map((p) => linkedArrows(cells, p));
const linkCounts = (
  cells: readonly number[],
  arrows: readonly (readonly Dir[])[]
) => cells.map((p, i) => linkedArrows(cells, p, arrows[i] ?? []).length);

test('target: every direction from every cell lands on a neighbour or null', () => {
  for (let cell = 0; cell < 9; cell++)
    for (const d of DIRS) {
      const t = target(cell, d);
      const [dr, dc] = delta(d);
      const r = Math.floor(cell / 3) + dr;
      const c = (cell % 3) + dc;
      const inside = r >= 0 && r < 3 && c >= 0 && c < 3;
      assert.equal(t, inside ? r * 3 + c : null, `${cell} ${d}`);
    }
});

test('fighters move orthogonally only; arrows may also point diagonally', () => {
  assert.deepEqual([...MOVES].sort(), [1, 3, 5, 7]);
  assert.equal(DIRS.length, 8);
  assert.equal(new Set(DIRS).size, 8);
});

test('each fighter points at every teammate it touches, in pairs', () => {
  assert.deepEqual(arrowsFor([3, 4, 5]), [[5], [3, 5], [3]]);
  assert.deepEqual(arrowsFor([0, 4, 8]), [[8], [0, 8], [0]]);
  assert.deepEqual(arrowsFor([0, 1, 8]), [[5], [3], []]); // 8 touches nobody
});

test('data/formations.ts: 3 distinct squares per row, every fighter touching a teammate', () => {
  for (const cells of FORMATION_LIST) {
    assert.equal(new Set(cells).size, 3, String(cells));
    const arrows = arrowsFor(cells);
    assert.ok(
      arrows.every((a) => a.length >= 1 && a.length <= 2),
      String(cells)
    );
    assert.ok(fullyLinked(cells, arrows), String(cells));
  }
});

test('formation arrows always come in pairs: A→B means B→A', () => {
  FORMATION_LIST.forEach((cells, i) => {
    const arrows = FORMATIONS[i] ?? [];
    cells.forEach((from, a) =>
      (arrows[a] ?? []).forEach((d) => {
        const to = target(from, d);
        const b = cells.findIndex((c) => c === to);
        assert.ok(b >= 0, `row ${i + 1}: arrow to an empty square`);
        const back = (arrows[b] ?? []).some(
          (e) => target(cells[b] ?? -1, e) === from
        );
        assert.ok(back, `row ${i + 1}: arrow without a partner`);
      })
    );
  });
});

test('every formation still links when its shape is moved across the grid', () => {
  // The same arrows fire wherever the shape is rebuilt: shift row/column while it fits.
  FORMATION_LIST.forEach((cells, i) => {
    const arrows = FORMATIONS[i] ?? [];
    for (const [dr, dc] of [
      [0, 0],
      [0, 1],
      [1, 0],
      [0, -1],
      [-1, 0],
    ]) {
      const moved = cells.map((c) => {
        const r = Math.floor(c / 3) + (dr ?? 0);
        const col = (c % 3) + (dc ?? 0);
        return r < 0 || r > 2 || col < 0 || col > 2 ? -1 : r * 3 + col;
      });
      if (moved.includes(-1)) continue;
      assert.ok(fullyLinked(moved, arrows), `row ${i + 1} shifted ${dr},${dc}`);
    }
  });
});

test('link counts and fullyLinked agree', () => {
  const positions = [3, 4, 5];
  const arrows = arrowsFor(positions);
  assert.deepEqual(linkCounts(positions, arrows), [1, 2, 1]);
  assert.equal(fullyLinked(positions, arrows), true);
  assert.equal(fullyLinked([3, 4, 8], arrows), false);
});
