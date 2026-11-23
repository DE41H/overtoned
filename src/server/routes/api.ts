import { Hono } from 'hono';
import { redis, reddit } from '@devvit/web/server';
import type {
  ErrorResponse,
  InitResponse,
  SubmitResponse,
} from '../../shared/api';
import { makeChart, simulate, type Input } from '../../shared/engine/engine';
import { dayKey, daySeed } from '../../shared/engine/rng';
import { trackForDay } from '../../shared/tracks';

// Redis keys
const lbKey = (day: string) => `lb:${day}`; // sorted set: username → best score
const DEMO_SEEN = 'demoSeen'; // hash: username → "1"

const MAX_INPUTS = 5000;

export const api = new Hono();

const fail = (message: string): ErrorResponse => ({ status: 'error', message });

api.get('/init', async (c) => {
  const day = dayKey();
  const username = (await reddit.getCurrentUsername()) ?? null;
  const [seen, best] = username
    ? await Promise.all([
        redis.hGet(DEMO_SEEN, username),
        redis.zScore(lbKey(day), username),
      ])
    : [undefined, undefined];

  return c.json<InitResponse>({
    username,
    day,
    trackId: trackForDay(day).id,
    demoSeen: seen === '1',
    best: best ?? null,
  });
});

api.post('/submit', async (c) => {
  const username = await reddit.getCurrentUsername();
  if (!username) return c.json(fail('log in to submit a score'), 401);

  const body: unknown = await c.req.json().catch(() => null);
  const day = dayKey();
  if (!isObject(body) || body.day !== day)
    return c.json(fail('run is from another day'), 400);

  const chart = makeChart(trackForDay(day), daySeed(day));
  const inputs = parseInputs(body.inputs, chart.durationMs);
  if (!inputs) return c.json(fail('invalid inputs'), 400);

  // The score is always recomputed here; the client never sends one.
  const { score } = simulate(chart, daySeed(day), inputs);
  const key = lbKey(day);
  const prev = await redis.zScore(key, username);
  if (prev === undefined || score > prev)
    await redis.zAdd(key, { member: username, score });

  const [ascRank, count] = await Promise.all([
    redis.zRank(key, username),
    redis.zCard(key),
  ]);
  return c.json<SubmitResponse>({
    score,
    best: Math.max(score, prev ?? 0),
    rank: count - (ascRank ?? 0), // 1 = top
  });
});

api.post('/demo-seen', async (c) => {
  const username = await reddit.getCurrentUsername();
  if (username) await redis.hSet(DEMO_SEEN, { [username]: '1' });
  return c.json({ status: 'ok' });
});

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

/** Validates untrusted client input; returns null if anything is malformed. */
function parseInputs(raw: unknown, durationMs: number): Input[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_INPUTS) return null;
  const out: Input[] = [];
  for (const item of raw) {
    if (!isObject(item)) return null;
    const { timeMs, char, to } = item;
    if (
      typeof timeMs !== 'number' ||
      !Number.isFinite(timeMs) ||
      timeMs < 0 ||
      timeMs > durationMs
    )
      return null;
    if (
      !Number.isInteger(char) ||
      !Number.isInteger(to) ||
      typeof char !== 'number' ||
      typeof to !== 'number'
    ) {
      return null;
    }
    if (char < 0 || char > 2 || to < 0 || to > 8) return null;
    out.push({ timeMs, char, to });
  }
  return out;
}
