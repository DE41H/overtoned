import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cellAt,
  center,
  layout,
  waveStart,
} from '../../src/client/render/frame.ts';
import { start } from '../../src/shared/engine/engine.ts';

const SIZES: [number, number][] = [
  [320, 480], // small phone, landscape-ish feed
  [360, 640],
  [375, 812],
  [414, 896],
  [768, 1024],
  [1280, 720],
  [1920, 1080],
];

test('layout: grid, record and HUD fit on screen in order, without overlapping', () => {
  for (const [W, H] of SIZES)
    for (const pad of [0, 60]) {
      const L = layout(W, H, 'A caption that is long enough to wrap', pad);
      const why = `${W}×${H} pad ${pad}`;
      assert.ok(L.gx >= 0 && L.gx + L.size <= W, `grid off screen: ${why}`);
      assert.ok(L.ry - L.r >= L.titleY, `record over the caption: ${why}`);
      assert.ok(L.ry + L.r < L.gy, `record over the grid: ${why}`);
      assert.ok(L.hudY > L.gy + L.size, `HUD over the grid: ${why}`);
      assert.equal(L.cell * 3, L.size);
      assert.equal(L.rx, W / 2);
      if (H >= 640)
        assert.ok(L.hudY + L.hudFont <= H, `HUD off screen: ${why}`);
    }
});

test('layout: no caption leaves more room for the grid', () => {
  const withTitle = layout(375, 640, 'Title', 0);
  const without = layout(375, 640, '', 0);
  assert.ok(without.size >= withTitle.size);
  assert.ok(without.titleY < withTitle.titleY);
});

test('cellAt and center agree for every square, and edges stay on the grid', () => {
  const L = layout(375, 812, 'x', 0);
  for (let i = 0; i < 9; i++) {
    const { x, y } = center(L, i);
    assert.equal(cellAt(L, x, y), i);
  }
  assert.equal(cellAt(L, L.gx, L.gy), 0);
  assert.equal(cellAt(L, L.gx + L.size - 0.01, L.gy + L.size - 0.01), 8);
  assert.equal(cellAt(L, L.gx + L.size, L.gy), null);
  assert.equal(cellAt(L, L.gx - 1, L.gy + 1), null);
  assert.equal(cellAt(L, L.gx + 1, L.gy - 1), null);
  assert.equal(cellAt(L, L.gx + 1, L.gy + L.size), null);
});

test('waveStart is the last landing, or 0 before anything landed', () => {
  const s = start(
    { bpm: 120, offsetMs: 0, durationMs: 60_000, hearts: [] },
    '1'
  );
  assert.equal(waveStart(s), 0);
  assert.equal(
    waveStart({ ...s, lastLanding: { timeMs: 4321, cells: [0], name: 'x' } }),
    4321
  );
});
