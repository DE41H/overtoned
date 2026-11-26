import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { redis, reddit } from '@devvit/web/server';
import type {
  ErrorResponse,
  InitResponse,
  LeaderboardResponse,
  StartResponse,
  SubmitResponse,
} from '../../shared/api.ts';
import { makeChart, simulate } from '../../shared/engine/engine.ts';
import { dayKey } from '../../shared/engine/rng.ts';
import { decodeInputs } from '../../shared/inputs.ts';
import { trackForDay } from '../../shared/tracks.ts';

// Redis keys
const lbKey = (day: string) => `lb:${day}`; // sorted set: username → best score
const sessionKey = (id: string) => `session:${id}`; // hash: user, day, startedAt, used

const SESSION_TTL_S = 24 * 60 * 60;
/** Allowance for clock and network gaps between /start and the run's first audio frame. */
const CLOCK_SLACK_MS = 2000;

const MAX_INPUTS = 5000;
const TOP_N = 25;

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

/** Issues a one-time ticket for a run; /submit needs it, so a score can't be sent without playing. */
api.post('/start', async (c) => {
  const username = await reddit.getCurrentUsername();
  if (!username) return c.json(fail('log in to play for a score'), 401);
  const sessionId = randomUUID();
  const key = sessionKey(sessionId);
  await redis.hSet(key, {
    user: username,
    day: dayKey(),
    startedAt: String(Date.now()),
  });
  await redis.expire(key, SESSION_TTL_S);
  return c.json<StartResponse>({ sessionId });
});

api.post('/submit', async (c) => {
  const username = await reddit.getCurrentUsername();
  if (!username) return c.json(fail('log in to submit a score'), 401);

  const body: unknown = await c.req.json().catch(() => null);
  const day = dayKey();
  if (!isObject(body) || body.day !== day)
    return c.json(fail('run is from another day'), 400);
  if (typeof body.sessionId !== 'string')
    return c.json(fail('missing session'), 400);

  const sKey = sessionKey(body.sessionId);
  const ticket = await redis.hGetAll(sKey);
  if (ticket.user !== username || ticket.day !== day)
    return c.json(fail('unknown session'), 400);

  const chart = makeChart(trackForDay(day), day);
  const inputs = decodeInputs(body.inputs, chart.durationMs, MAX_INPUTS);
  if (!inputs) return c.json(fail('invalid inputs'), 400);

  // A run can't have lasted longer than the real time since its ticket was issued.
  const lastMs = inputs.at(-1)?.timeMs ?? 0;
  if (Date.now() - Number(ticket.startedAt) + CLOCK_SLACK_MS < lastMs)
    return c.json(fail('run finished too fast'), 400);

  // hIncrBy is atomic, so only one of two simultaneous submits sees 1.
  if ((await redis.hIncrBy(sKey, 'used', 1)) !== 1)
    return c.json(fail('session already used'), 400);

  // The score is always recomputed here; the client never sends one.
  const { score } = simulate(chart, day, inputs);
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
