import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sketchArc,
  sketchLine,
  sketchRect,
} from '../../src/client/render/sketch.ts';

type Call = [string, ...number[]];

/** Records the path calls the sketch helpers make; just the methods they use. */
function recorder() {
  const calls: Call[] = [];
  const ctx = {
    moveTo: (x: number, y: number) => void calls.push(['moveTo', x, y]),
    lineTo: (x: number, y: number) => void calls.push(['lineTo', x, y]),
    quadraticCurveTo: (cx: number, cy: number, x: number, y: number) =>
      void calls.push(['quad', cx, cy, x, y]),
  };
  return { calls, ctx };
}

test('sketchLine: the same seed draws the same stroke, another seed a different one', () => {
  const a = recorder();
  const b = recorder();
  const c = recorder();
  sketchLine(a.ctx, 0, 0, 100, 0, 7);
  sketchLine(b.ctx, 0, 0, 100, 0, 7);
  sketchLine(c.ctx, 0, 0, 100, 0, 8);
  assert.deepEqual(a.calls, b.calls);
  assert.notDeepEqual(a.calls, c.calls);
});

test('sketchLine: the stroke starts and ends near its points, wobble stays small', () => {
  for (let seed = 0; seed < 200; seed++) {
    const { calls, ctx } = recorder();
    sketchLine(ctx, 10, 20, 210, 120, seed);
    const [m, q] = calls;
    assert.equal(m?.[0], 'moveTo');
    assert.equal(q?.[0], 'quad');
    const near = (x = NaN, y = NaN, px: number, py: number) =>
      Math.hypot(x - px, y - py) < 4 + 1.6 * Math.SQRT2 + 0.01;
    assert.ok(near(m[1], m[2], 10, 20), `start, seed ${seed}`);
    assert.ok(near(q[3], q[4], 210, 120), `end, seed ${seed}`);
  }
});

test('sketchLine: a zero-length stroke draws without NaNs', () => {
  const { calls, ctx } = recorder();
  sketchLine(ctx, 5, 5, 5, 5, 1);
  assert.ok(
    calls.flat().every((v) => typeof v === 'string' || Number.isFinite(v))
  );
});

test('sketchRect: four strokes, one per side', () => {
  const { calls, ctx } = recorder();
  sketchRect(ctx, 0, 0, 50, 30, 3);
  assert.deepEqual(
    calls.map((c) => c[0]),
    ['moveTo', 'quad', 'moveTo', 'quad', 'moveTo', 'quad', 'moveTo', 'quad']
  );
});

test('sketchArc: points stay close to the radius; a full circle overlaps its start', () => {
  const { calls, ctx } = recorder();
  const R = 40;
  sketchArc(ctx, 100, 100, R, 0, Math.PI * 2, 5);
  assert.ok(calls.length >= 10);
  for (const [, x = NaN, y = NaN] of calls) {
    const d = Math.hypot(x - 100, y - 100);
    assert.ok(Math.abs(d - R) <= 2 * 1.6 + 0.01, `point at ${d}`);
  }
  // Swept angle beyond 2π: the last point passes the first one again.
  const angle = ([, x = 0, y = 0]: Call) => Math.atan2(y - 100, x - 100);
  const first = calls[0];
  const last = calls.at(-1);
  assert.ok(first && last);
  assert.notEqual(angle(first), angle(last));
});

test('sketchArc: a partial arc starts at `from` and ends at `to`', () => {
  const { calls, ctx } = recorder();
  sketchArc(ctx, 0, 0, 20, 0, Math.PI / 2, 9);
  const first = calls[0];
  const last = calls.at(-1);
  assert.ok(first && last);
  assert.ok(Math.abs(Math.atan2(first[2] ?? 0, first[1] ?? 0)) < 1e-9);
  assert.ok(
    Math.abs(Math.atan2(last[2] ?? 0, last[1] ?? 0) - Math.PI / 2) < 1e-9
  );
});
