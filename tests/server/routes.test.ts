import { beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeInputs } from '../../src/shared/inputs.ts';
import {
  legalMoves,
  makeChart,
  Run,
  simulate,
  type Input,
} from '../../src/shared/engine/engine.ts';
import { fullyLinked } from '../../src/shared/engine/formations.ts';
import { dayKey, rng } from '../../src/shared/engine/rng.ts';
import { trackForDay } from '../../src/shared/tracks.ts';

// In-memory stand-ins for Devvit's redis and reddit, just the calls the routes make.
const zsets = new Map<string, Map<string, number>>();
const hashes = new Map<string, Record<string, string>>();
const zset = (key: string) => {
  let s = zsets.get(key);
  if (!s) zsets.set(key, (s = new Map()));
  return s;
};
// Redis orders a sorted set by score, then member.
const ascending = (key: string) =>
  [...zset(key)].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));

const redis = {
  zScore: async (key: string, member: string) => zset(key).get(member),
  zAdd: async (key: string, ...items: { member: string; score: number }[]) => {
    for (const { member, score } of items) zset(key).set(member, score);
    return items.length;
  },
  zRank: async (key: string, member: string) => {
    const i = ascending(key).findIndex(([m]) => m === member);
    return i < 0 ? undefined : i;
  },
  zCard: async (key: string) => zset(key).size,
  zRange: async (
    key: string,
    start: number,
    stop: number,
    opts?: { reverse?: boolean }
  ) => {
    const rows = ascending(key);
    if (opts?.reverse) rows.reverse();
    return rows
      .slice(start, stop + 1)
      .map(([member, score]) => ({ member, score }));
  },
  hSet: async (key: string, values: Record<string, string>) => {
    hashes.set(key, { ...hashes.get(key), ...values });
    return Object.keys(values).length;
  },
  hGetAll: async (key: string) => ({ ...hashes.get(key) }),
  hIncrBy: async (key: string, field: string, by: number) => {
    const h = hashes.get(key) ?? {};
    const value = Number(h[field] ?? 0) + by;
    hashes.set(key, { ...h, [field]: String(value) });
    return value;
  },
  expire: async (key: string, seconds: number) => {
    expiries.set(key, seconds);
  },
};
const expiries = new Map<string, number>();

let user: string | undefined;
let postFails = false;
const reddit = {
  getCurrentUsername: async () => user,
  submitCustomPost: async () => {
    if (postFails) throw new Error('reddit is down');
    return { id: 't3_abc' };
  },
};

mock.module('@devvit/web/server', {
  namedExports: { redis, reddit, context: { subredditName: 'overtoned_dev' } },
});
const { api } = await import('../../src/server/routes/api.ts');
const { menu } = await import('../../src/server/routes/menu.ts');
const { triggers } = await import('../../src/server/routes/triggers.ts');

const day = dayKey();
const lb = `lb:${day}`;
const chart = makeChart(trackForDay(day), day);

beforeEach(() => {
  zsets.clear();
  hashes.clear();
  expiries.clear();
  user = 'alice';
  postFails = false;
});

const post = (app: typeof api, path: string, body?: unknown) =>
  app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** A run ticket issued `agoMs` ago, as if the player started playing back then. */
async function ticket(agoMs = 10 * 60_000): Promise<string> {
  const res = await post(api, '/start');
  const { sessionId } = await res.json();
  await redis.hSet(`session:${sessionId}`, {
    startedAt: String(Date.now() - agoMs),
  });
  return sessionId;
}

/**
 * Inputs that score on today's song: take a move that completes the link, else wander. The song
 * and seed change daily, so try a few wanderers until one scores.
 */
const scoring: Input[] = (() => {
  for (let k = 0; k < 50; k++) {
    const live = new Run(chart, day);
    const next = rng(`scoring-run-${k}`, 'arrows');
    for (let t = 100; t < 60_000 && !live.state.over; t += 100) {
      const s = live.advance(t);
      const options = [0, 1, 2].flatMap((char) =>
        legalMoves(s.positions, char).map((to) => ({ char, to }))
      );
      const linking = options.find(({ char, to }) =>
        fullyLinked(
          s.positions.map((p, c) => (c === char ? to : p)),
          s.arrows
        )
      );
      const pick = linking ?? options[Math.floor(next() * options.length)];
      if (pick) live.push({ timeMs: t, ...pick });
    }
    if (live.advance().score > 0) return [...live.inputs];
  }
  throw new Error('no wandering run scored today');
})();
const expected = simulate(chart, day, scoring).score;

test('/init: today, the day’s track and the viewer’s best', async () => {
  user = undefined;
  let body = await (await api.request('/init')).json();
  assert.deepEqual(body, {
    username: null,
    day,
    trackId: trackForDay(day).id,
    best: null,
  });
  user = 'alice';
  await redis.zAdd(lb, { member: 'alice', score: 42 });
  body = await (await api.request('/init')).json();
  assert.equal(body.username, 'alice');
  assert.equal(body.best, 42);
});

test('/start: needs a login, then issues a ticket for today', async () => {
  user = undefined;
  assert.equal((await post(api, '/start')).status, 401);
  user = 'alice';
  const res = await post(api, '/start');
  assert.equal(res.status, 200);
  const { sessionId } = await res.json();
  assert.match(sessionId, /^[0-9a-f-]{36}$/);
  const t = await redis.hGetAll(`session:${sessionId}`);
  assert.equal(t.user, 'alice');
  assert.equal(t.day, day);
  assert.ok(Math.abs(Number(t.startedAt) - Date.now()) < 5000);
});

test('/submit: the server replays the inputs and stores the score', async () => {
  assert.ok(expected > 0);
  const sessionId = await ticket();
  const res = await post(api, '/submit', {
    day,
    sessionId,
    inputs: encodeInputs(scoring),
    score: 999_999, // ignored: the client never decides the score
  });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {
    score: expected,
    best: expected,
    rank: 1,
  });
  assert.equal(await redis.zScore(lb, 'alice'), expected);
});

test('/submit: a ticket works once', async () => {
  const sessionId = await ticket();
  const body = { day, sessionId, inputs: encodeInputs(scoring) };
  assert.equal((await post(api, '/submit', body)).status, 200);
  const again = await post(api, '/submit', body);
  assert.equal(again.status, 400);
  assert.equal((await again.json()).message, 'session already used');
});

test('/submit: a worse run keeps the best score', async () => {
  await redis.zAdd(lb, { member: 'alice', score: expected + 30 });
  const sessionId = await ticket();
  const res = await post(api, '/submit', { day, sessionId, inputs: [] });
  const body = await res.json();
  assert.equal(body.score, 0);
  assert.equal(body.best, expected + 30);
  assert.equal(await redis.zScore(lb, 'alice'), expected + 30);
});

test('/submit: rank counts from the top', async () => {
  await redis.zAdd(
    lb,
    { member: 'bob', score: expected + 100 },
    { member: 'carol', score: expected + 50 },
    { member: 'dave', score: 0 }
  );
  const sessionId = await ticket();
  const res = await post(api, '/submit', {
    day,
    sessionId,
    inputs: encodeInputs(scoring),
  });
  assert.equal((await res.json()).rank, 3);
});

test('/submit: rejects bad requests without touching the leaderboard', async () => {
  const sessionId = await ticket();
  const inputs = encodeInputs(scoring);
  const cases: [string, unknown, number, string][] = [
    ['not JSON', undefined, 400, 'run is from another day'],
    [
      'yesterday',
      { day: '2000-01-01', sessionId, inputs },
      400,
      'run is from another day',
    ],
    ['no session', { day, inputs }, 400, 'missing session'],
    [
      'made-up session',
      { day, sessionId: 'nope', inputs },
      400,
      'unknown session',
    ],
    [
      'garbage inputs',
      { day, sessionId, inputs: [1.5] },
      400,
      'invalid inputs',
    ],
    [
      'inputs past the song',
      { day, sessionId, inputs: [(chart.durationMs + 1) * 27] },
      400,
      'invalid inputs',
    ],
  ];
  for (const [why, body, status, message] of cases) {
    const res = await post(api, '/submit', body);
    assert.equal(res.status, status, why);
    assert.equal((await res.json()).message, message, why);
  }
  user = undefined;
  assert.equal(
    (await post(api, '/submit', { day, sessionId, inputs })).status,
    401
  );
  assert.equal(zset(lb).size, 0);
  // None of those used up the ticket.
  user = 'alice';
  assert.equal(
    (await post(api, '/submit', { day, sessionId, inputs })).status,
    200
  );
});

test('/submit: someone else’s ticket is refused', async () => {
  const sessionId = await ticket();
  user = 'mallory';
  const res = await post(api, '/submit', { day, sessionId, inputs: [] });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).message, 'unknown session');
});

test('/submit: a run longer than the time since its ticket is refused', async () => {
  const sessionId = await ticket(0);
  const res = await post(api, '/submit', {
    day,
    sessionId,
    inputs: encodeInputs([{ timeMs: 60_000, char: 0, to: 3 }]),
  });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).message, 'run finished too fast');
});

test('/leaderboard: top 25 by score, plus the viewer when outside it', async () => {
  for (let i = 0; i < 30; i++)
    await redis.zAdd(lb, { member: `p${i}`, score: 1000 - i * 10 });
  await redis.zAdd(lb, { member: 'alice', score: 5 });

  let body = await (await api.request('/leaderboard')).json();
  assert.equal(body.top.length, 25);
  assert.deepEqual(body.top[0], { rank: 1, username: 'p0', score: 1000 });
  assert.deepEqual(body.top[24], { rank: 25, username: 'p24', score: 760 });
  assert.deepEqual(body.me, { rank: 31, username: 'alice', score: 5 });

  user = 'p3';
  body = await (await api.request('/leaderboard')).json();
  assert.deepEqual(body.me, { rank: 4, username: 'p3', score: 970 });

  user = undefined;
  assert.equal((await (await api.request('/leaderboard')).json()).me, null);
  user = 'nobody';
  assert.equal((await (await api.request('/leaderboard')).json()).me, null);
});

test('/leaderboard: empty before anyone plays', async () => {
  assert.deepEqual(await (await api.request('/leaderboard')).json(), {
    top: [],
    me: null,
  });
});

test('menu: creating a post opens it, and a failure shows a toast', async () => {
  let res = await post(menu, '/post-create');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {
    navigateTo: 'https://reddit.com/r/overtoned_dev/comments/t3_abc',
  });
  postFails = true;
  mock.method(console, 'error', () => {});
  res = await post(menu, '/post-create');
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { showToast: 'Failed to create post' });
});

test('install trigger: creates the game post, and reports a failure', async () => {
  let res = await post(triggers, '/on-app-install', { type: 'AppInstall' });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, 'success');
  assert.match(body.message, /t3_abc/);
  postFails = true;
  mock.method(console, 'error', () => {});
  res = await post(triggers, '/on-app-install', { type: 'AppInstall' });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).status, 'error');
});

test('/init: a best of 0 is reported as 0, not as no score', async () => {
  await redis.zAdd(lb, { member: 'alice', score: 0 });
  assert.equal((await (await api.request('/init')).json()).best, 0);
});

test('/start: every ticket is new and expires after a day', async () => {
  const a = (await (await post(api, '/start')).json()).sessionId;
  const b = (await (await post(api, '/start')).json()).sessionId;
  assert.notEqual(a, b);
  assert.equal(expiries.get(`session:${a}`), 24 * 60 * 60);
});

test('/submit: a ticket issued on another day is refused', async () => {
  const sessionId = await ticket();
  await redis.hSet(`session:${sessionId}`, { day: '2000-01-01' });
  const res = await post(api, '/submit', { day, sessionId, inputs: [] });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).message, 'unknown session');
});

test('/submit: more than 5000 inputs, or a non-string session, are refused', async () => {
  const sessionId = await ticket();
  let res = await post(api, '/submit', {
    day,
    sessionId,
    inputs: Array(5001).fill(0),
  });
  assert.equal((await res.json()).message, 'invalid inputs');
  res = await post(api, '/submit', { day, sessionId: 7, inputs: [] });
  assert.equal((await res.json()).message, 'missing session');
  assert.equal(zset(lb).size, 0);
});

test('/submit: an empty run right after /start is accepted with score 0', async () => {
  const sessionId = await ticket(0);
  const res = await post(api, '/submit', { day, sessionId, inputs: [] });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { score: 0, best: 0, rank: 1 });
  assert.equal(await redis.zScore(lb, 'alice'), 0);
});

test('/submit: the clock slack allows a run up to 2 s ahead of the ticket', async () => {
  const sessionId = await ticket(0);
  const ok = await post(api, '/submit', {
    day,
    sessionId,
    inputs: encodeInputs([{ timeMs: 1000, char: 0, to: 3 }]),
  });
  assert.equal(ok.status, 200);
});

test('/submit: a better run replaces the stored best', async () => {
  await redis.zAdd(lb, { member: 'alice', score: 0 });
  const sessionId = await ticket();
  const res = await post(api, '/submit', {
    day,
    sessionId,
    inputs: encodeInputs(scoring),
  });
  assert.deepEqual(await res.json(), {
    score: expected,
    best: expected,
    rank: 1,
  });
  assert.equal(await redis.zScore(lb, 'alice'), expected);
});

test('/submit: two submits racing on one ticket store only one result', async () => {
  const sessionId = await ticket();
  const body = { day, sessionId, inputs: encodeInputs(scoring) };
  const results = await Promise.all([
    post(api, '/submit', body),
    post(api, '/submit', body),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
});

test('/leaderboard: the viewer’s rank agrees with /submit’s rank', async () => {
  await redis.zAdd(
    lb,
    ...Array.from({ length: 40 }, (_, i) => ({
      member: `p${i}`,
      score: expected + 1 + i,
    }))
  );
  const sessionId = await ticket();
  const { rank } = await (
    await post(api, '/submit', {
      day,
      sessionId,
      inputs: encodeInputs(scoring),
    })
  ).json();
  const { me } = await (await api.request('/leaderboard')).json();
  assert.deepEqual(me, { rank, username: 'alice', score: expected });
  assert.equal(rank, 41);
});
