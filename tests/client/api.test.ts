import './browser.ts';
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  devScene,
  get,
  loadSession,
  post,
  session,
} from '../../src/client/api.ts';

type Init = {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
};
const calls: { url: string; init: Init }[] = [];
function serve(respond: (url: string, init: Init) => Promise<unknown>) {
  calls.length = 0;
  Object.assign(globalThis, {
    fetch: (url: string, init: Init = {}) => {
      calls.push({ url, init });
      return respond(url, init);
    },
  });
}
const json = (body: unknown, ok = true) => ({
  ok,
  status: ok ? 200 : 500,
  json: async () => body,
});
const quiet = async <T>(fn: () => Promise<T>) => {
  const error = console.error;
  console.error = () => {};
  try {
    return await fn();
  } finally {
    console.error = error;
  }
};

test('get and post return the parsed body', async () => {
  serve(async () => json({ a: 1 }));
  assert.deepEqual(await get('/api/x'), { a: 1 });
  assert.deepEqual(await post('/api/y', { b: 2 }), { a: 1 });
  const sent = calls[1]?.init;
  assert.equal(sent?.method, 'POST');
  assert.equal(sent?.headers?.['Content-Type'], 'application/json');
  assert.equal(sent?.body, '{"b":2}');
  assert.ok(
    calls.every((c) => c.init.signal),
    'every request needs a timeout signal'
  );
});

test('server errors, network failures and bad JSON all come back as null', async () => {
  serve(async () => json({}, false));
  assert.equal(await get('/api/x'), null);
  assert.equal(await post('/api/x'), null);
  serve(async () => {
    throw new TypeError('offline');
  });
  assert.equal(await quiet(() => get('/api/x')), null);
  assert.equal(await quiet(() => post('/api/x')), null);
  serve(async () => ({ ok: true, json: async () => JSON.parse('{') }));
  assert.equal(await quiet(() => get('/api/x')), null);
});

test('a request that hangs is aborted after 8 s and resolves to null', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    serve(
      (_url, init) =>
        new Promise((_ok, fail) =>
          init.signal?.addEventListener('abort', () =>
            fail(new Error('aborted'))
          )
        )
    );
    const pending = quiet(() => post('/api/submit', {}));
    mock.timers.tick(8000);
    assert.equal(await pending, null);
  } finally {
    mock.timers.reset();
  }
});

test('loadSession fills the session from the server, and keeps the offline defaults on failure', async () => {
  const offline = { ...session };
  serve(async () => {
    throw new TypeError('offline');
  });
  await quiet(() => loadSession());
  assert.deepEqual(session, offline);
  serve(async () => json({ ...offline, username: 'alice', best: 12 }));
  await loadSession();
  assert.equal(session.username, 'alice');
  assert.equal(session.best, 12);
  assert.equal(calls[0]?.url, '/api/init');
});

test('no dev scene without ?scene= in the URL', () => {
  assert.equal(devScene, null); // no ?scene= in the fake page's URL
});
