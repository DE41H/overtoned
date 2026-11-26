import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayKey, daySeed, rng } from '../../src/shared/engine/rng.ts';

const take = (next: () => number, n: number) =>
  Array.from({ length: n }, () => next());

test('rng: the same seed gives the same sequence (client and server agree)', () => {
  assert.deepEqual(take(rng(42), 50), take(rng(42), 50));
  assert.notDeepEqual(take(rng(42), 50), take(rng(43), 50));
});

test('rng: values are in [0, 1) and spread evenly', () => {
  const xs = take(rng(7), 20_000);
  assert.ok(xs.every((x) => x >= 0 && x < 1));
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  assert.ok(Math.abs(mean - 0.5) < 0.01, `mean ${mean}`);
  // Every tenth of the range gets roughly its share.
  const buckets = Array.from({ length: 10 }, () => 0);
  for (const x of xs) {
    const b = Math.floor(x * 10);
    buckets[b] = (buckets[b] ?? 0) + 1;
  }
  assert.ok(
    buckets.every((n) => n > 1700 && n < 2300),
    String(buckets)
  );
});

test('dayKey is the UTC date, whatever the local time zone', () => {
  assert.equal(dayKey(new Date('2026-11-26T23:59:59-08:00')), '2026-11-27');
  assert.equal(dayKey(new Date('2026-11-27T00:00:00Z')), '2026-11-27');
  assert.equal(dayKey(new Date('2026-11-26T23:59:59.999Z')), '2026-11-26');
});

test('daySeed turns a day into a number, different every day', () => {
  assert.equal(daySeed('2026-11-20'), 20261120);
  assert.notEqual(daySeed('2026-11-20'), daySeed('2026-11-21'));
  assert.equal(daySeed(dayKey(new Date('2026-01-02T12:00:00Z'))), 20260102);
});
