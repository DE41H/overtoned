import { Hono } from 'hono';
import { redis, reddit } from '@devvit/web/server';
import type {
  ErrorResponse,
  InitResponse,
  LeaderboardResponse,
  SubmitResponse,
} from '../../shared/api';
import { makeChart, simulate } from '../../shared/engine/engine';
import { dayKey, daySeed } from '../../shared/engine/rng';
import { decodeInputs } from '../../shared/inputs';
import { trackForDay } from '../../shared/tracks';

// Redis keys
const lbKey = (day: string) => `lb:${day}`; // sorted set: username → best score

const MAX_INPUTS = 5000;
const TOP_N = 50;

export const api = new Hono();

const fail = (message: string): ErrorResponse => ({ status: 'error', message });

api.get('/init', async (c) => {
  const day = dayKey();
  const username = (await reddit.getCurrentUsername()) ?? null;
  const best = username ? await redis.zScore(lbKey(day), username) : undefined;

  return c.json<InitResponse>({
    username,
    day,
    trackId: trackForDay(day).id,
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
  const inputs = decodeInputs(body.inputs, chart.durationMs, MAX_INPUTS);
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

api.get('/leaderboard', async (c) => {
  const key = lbKey(dayKey());
  const [rows, username, count] = await Promise.all([
    redis.zRange(key, 0, TOP_N - 1, { by: 'rank', reverse: true }),
    reddit.getCurrentUsername(),
    redis.zCard(key),
  ]);
  const top = rows.map((r, i) => ({
    rank: i + 1,
    username: r.member,
    score: r.score,
  }));
  let me = (username && top.find((r) => r.username === username)) || null;
  if (username && !me) {
    const [score, ascRank] = await Promise.all([
      redis.zScore(key, username),
      redis.zRank(key, username),
    ]);
    if (score !== undefined && ascRank !== undefined)
      me = { rank: count - ascRank, username, score };
  }
  return c.json<LeaderboardResponse>({ top, me });
});

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}
