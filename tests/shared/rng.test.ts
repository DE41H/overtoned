import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayKey, rng, type Stream } from '../../src/shared/engine/rng.ts';

const take = (next: () => number, n: number) =>
  Array.from({ length: n }, () => next());

test('rng: the same seed gives the same sequence (client and server agree)', () => {
  assert.deepEqual(
    take(rng('2026-11-26', 'arrows'), 50),
    take(rng('2026-11-26', 'arrows'), 50)
  );
  assert.notDeepEqual(
    take(rng('2026-11-26', 'arrows'), 50),
    take(rng('2026-11-27', 'arrows'), 50)
  );
});

test('rng: values are in [0, 1) and spread evenly', () => {
  const xs = take(rng('spread', 'hearts'), 20_000);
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

const STREAMS: Stream[] = ['arrows', 'attacks', 'hearts'];
/** Every UTC day for `n` days from 2026-01-01. */
const days = (n: number) =>
  Array.from({ length: n }, (_, k) =>
    dayKey(new Date(Date.UTC(2026, 0, 1 + k)))
  );

/** A stream's opening: its first two draws, enough to tell any two streams apart. */
const opening = (day: string, stream: Stream) => {
  const next = rng(day, stream);
  return `${next()},${next()}`;
};

test('rng: every stream of every day opens differently, over ten years', () => {
  const seen = new Map<string, string>();
  for (const day of days(3653))
    for (const stream of STREAMS) {
      const o = opening(day, stream);
      assert.equal(seen.get(o), undefined, `${day}:${stream} = ${seen.get(o)}`);
      seen.set(o, `${day}:${stream}`);
    }
});

test('rng: today’s attacks are not tomorrow’s arrows (the old date + 1 overlap)', () => {
  const [today = '', tomorrow = ''] = days(2);
  assert.notEqual(opening(today, 'attacks'), opening(tomorrow, 'arrows'));
  assert.notEqual(opening(today, 'hearts'), opening(tomorrow, 'attacks'));
});

test('rng: the first rolls of consecutive days are unrelated', () => {
  // Correlation between day k's and day k+1's first draw should be near zero.
  const firsts = days(2000).map((d) => rng(d, 'arrows')());
  const n = firsts.length - 1;
  const xs = firsts.slice(0, -1);
  const ys = firsts.slice(1);
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const mx = mean(xs);
  const my = mean(ys);
  let cov = 0;
  let vx = 0;
  let vy = 0;
  for (let i = 0; i < n; i++) {
    const dx = (xs[i] ?? 0) - mx;
    const dy = (ys[i] ?? 0) - my;
    cov += dx * dy;
    vx += dx * dx;
    vy += dy * dy;
  }
  const r = cov / Math.sqrt(vx * vy);
  assert.ok(Math.abs(r) < 0.06, `correlation ${r}`);
});
