import { audio, browser } from './browser.ts';
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getOffsetMs,
  loadMusic,
  music,
  musicSettled,
  playMusic,
  setMusicVolume,
  setOffsetMs,
  startClock,
  stopMusic,
} from '../../src/client/clock.ts';

type Fetch = (url: string, init?: { signal?: AbortSignal }) => Promise<unknown>;
const requested: string[] = [];
function serve(fetch: Fetch) {
  Object.assign(globalThis, {
    fetch: (url: string, init?: { signal?: AbortSignal }) => {
      requested.push(url);
      return fetch(url, init);
    },
  });
}
const mp3 = {
  ok: true,
  status: 200,
  arrayBuffer: async () => new ArrayBuffer(8),
};
const quiet = <T>(fn: () => Promise<T>) => {
  const warn = console.warn;
  console.warn = () => {};
  return fn().finally(() => (console.warn = warn));
};

test('loadMusic decodes the day’s song once, however often it is asked for', async () => {
  serve(async () => mp3);
  const a = loadMusic('song-a');
  const b = loadMusic('song-a');
  assert.equal(a, b);
  assert.equal(music.settled, false);
  await a;
  assert.equal(music.settled, true);
  assert.ok(music.buffer);
  assert.deepEqual(requested.splice(0), ['audio/song-a.mp3']);
  await musicSettled();
});

test('a missing or broken song settles silently so the run can still start', async () => {
  serve(async () => ({ ok: false, status: 404 }));
  await quiet(() => loadMusic('missing'));
  assert.equal(music.settled, true);
  assert.equal(music.buffer, null);
  serve(async () => {
    throw new TypeError('offline');
  });
  await quiet(() => loadMusic('offline'));
  assert.deepEqual([music.settled, music.buffer], [true, null]);
});

test('a newer song wins over a slower earlier load', async () => {
  let finishOld: (v: unknown) => void = () => {};
  serve((url) =>
    url.includes('old')
      ? new Promise((r) => (finishOld = r))
      : Promise.resolve(mp3)
  );
  const old = loadMusic('old');
  await loadMusic('new');
  const newer = music.buffer;
  finishOld({ ...mp3, arrayBuffer: async () => new ArrayBuffer(99) });
  await old;
  assert.equal(music.buffer, newer, 'the stale song replaced the current one');
  assert.equal(await musicSettled(), undefined);
});

test('a stalled download gives up after 20 s instead of blocking the start screen', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    serve(
      (_url, init) =>
        new Promise((_ok, fail) =>
          init?.signal?.addEventListener('abort', () =>
            fail(new Error('aborted'))
          )
        )
    );
    const done = quiet(() => loadMusic('stalled'));
    mock.timers.tick(19_999);
    await Promise.resolve();
    assert.equal(music.settled, false);
    mock.timers.tick(1);
    await done;
    assert.deepEqual([music.settled, music.buffer], [true, null]);
  } finally {
    mock.timers.reset();
  }
});

test('playback: one source at a time, volume on its gain, stopping twice is safe', async () => {
  serve(async () => mp3);
  await loadMusic('play');
  const ctx = audio();
  playMusic();
  playMusic(); // a restart stops the first one
  const [first, second] = ctx.sources.slice(-2);
  assert.ok(first?.started && first.stopped);
  assert.ok(second?.started && !second.stopped);
  setMusicVolume(0.25);
  assert.equal(ctx.gains.at(-1)?.gain.value, 0.25);
  stopMusic();
  stopMusic();
  assert.ok(second?.stopped);
});

test('playMusic does nothing when the song failed to load', async () => {
  serve(async () => ({ ok: false, status: 500 }));
  await quiet(() => loadMusic('broken'));
  const before = audio().sources.length;
  playMusic();
  assert.equal(audio().sources.length, before);
});

test('audio unlocks on a finger lifting, but not while the tab is hidden; hiding suspends it', () => {
  const ctx = audio();
  ctx.state = 'suspended';
  browser.document.hidden = true;
  browser.windowEvent('pointerup');
  assert.equal(ctx.state, 'suspended');
  browser.document.hidden = false;
  browser.windowEvent('touchend');
  assert.equal(ctx.state, 'running');
  browser.document.hidden = true;
  browser.documentEvent('visibilitychange');
  assert.equal(ctx.state, 'suspended');
  browser.document.hidden = false;
  browser.documentEvent('visibilitychange');
  assert.equal(ctx.state, 'running');
});

test('startClock counts song time from the tap, minus the calibration offset', () => {
  setOffsetMs(40.4);
  assert.equal(getOffsetMs(), 40);
  const ctx = audio();
  ctx.state = 'suspended';
  ctx.currentTime = 5;
  const now = startClock();
  assert.equal(ctx.state, 'running', 'starting the clock should resume audio');
  assert.equal(Math.round(now()), -40);
  ctx.currentTime = 6; // a second of song later
  assert.ok(Math.abs(now() - 960) < 5);
  ctx.state = 'suspended';
  ctx.currentTime = 6.5; // frozen: the clock reads what the audio says, never runs ahead
  assert.equal(Math.round(now()), 1460);
  setOffsetMs(0);
});

test('blocked storage means no calibration, never a crash', () => {
  browser.storageBlocked = true;
  try {
    assert.equal(getOffsetMs(), 0);
    assert.doesNotThrow(() => setOffsetMs(12));
  } finally {
    browser.storageBlocked = false;
  }
});
