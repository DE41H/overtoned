import assert from 'node:assert/strict';
import { test } from 'node:test';
import { smoothClock } from '../../src/client/smooth.ts';

/** An audio clock that only moves every `step` ms, read once per 60 Hz frame. */
function frames(step: number, n: number) {
  const read = smoothClock();
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const perf = 1000 + i * (1000 / 60);
    const heard = Math.floor((perf - 1000) / step) * step;
    out.push(read(heard, perf, true));
  }
  return out;
}

test('smoothClock advances evenly over a coarse audio clock', () => {
  const out = frames(20, 600);
  const gaps = out.slice(301).map((t, i) => t - (out[300 + i] ?? 0));
  for (const g of gaps) assert.ok(g > 14 && g < 19.5, `frame step ${g}`);
  // and stays close to the audio clock
  const last = out.at(-1) ?? 0;
  assert.ok(Math.abs(last - 599 * (1000 / 60)) < 25);
});

test('smoothClock never steps back, holds while suspended, and resyncs after a jump', () => {
  const read = smoothClock();
  assert.equal(read(0, 0, true), 0);
  assert.equal(read(100, 100, true), 100);
  assert.equal(read(100, 500, false), 100); // suspended: frozen, not perf-driven
  assert.equal(read(100, 900, true), 100); // resumed: picks up from the audio clock
  assert.equal(read(400, 920, true), 400); // a big jump snaps rather than slewing
  assert.equal(read(0, 930, false), 400); // frames never go backwards
});

test('smoothClock answers for a past moment without moving the frame clock', () => {
  const read = smoothClock();
  read(1000, 1000, true);
  assert.equal(read(1000, 1000, true, 990), 990);
  assert.equal(read(1000, 1000, true, 2000), 1000); // a future stamp is clamped to now
});
