import { browser } from './browser.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  go,
  invalidate,
  isCurrent,
  isScene,
  screen,
  start,
  type Scene,
  type SceneName,
  type Touch,
} from '../../src/client/app.ts';

/** A scene that logs what the app asks of it. */
function spy(still = false) {
  const log: string[] = [];
  const touches: Touch[] = [];
  const scene: Scene & {
    log: string[];
    touches: Touch[];
    isStill: boolean;
    fail: boolean;
  } = {
    log,
    touches,
    isStill: still,
    fail: false,
    enter: () => log.push('enter'),
    frame: () => {
      log.push('frame');
      if (scene.fail) throw new Error('boom');
    },
    still: () => scene.isStill,
    down: (t) => {
      log.push('down');
      touches.push(t);
    },
    move: (t) => {
      log.push('move');
      touches.push(t);
    },
    up: () => log.push('up'),
    cancel: (id) => log.push(`cancel ${id}`),
    resize: () => log.push('resize'),
  };
  return scene;
}

const scenes = {
  Boot: spy(),
  Menu: spy(true),
  Demo: spy(),
  Battle: spy(),
  Results: spy(),
  Leaderboard: spy(),
} satisfies Record<SceneName, Scene>;
const frames = (s: { log: string[] }) =>
  s.log.filter((l) => l === 'frame').length;

// One virtual clock for performance.now() and frame times, as in a browser; frames ~60 fps.
let t = 1000;
performance.now = () => t;
const tick = (n = 1) => {
  for (let i = 0; i < n; i++) browser.frame((t += 16));
};

browser.canvas.rect = { left: 10, top: 20, width: 400, height: 700 };
start(scenes, 'Boot');

test('start sizes the canvas to the page and enters the first scene', () => {
  assert.deepEqual(scenes.Boot.log, ['enter']);
  assert.deepEqual([screen.width, screen.height], [400, 700]);
  assert.deepEqual([browser.canvas.width, browser.canvas.height], [400, 700]);
  tick(2);
  assert.equal(frames(scenes.Boot), 2);
  assert.ok(isCurrent(scenes.Boot));
});

test('isScene only accepts known scene names', () => {
  assert.ok(isScene('Menu'));
  assert.ok(!isScene('Nope'));
});

test('a still scene stops redrawing until something changes', () => {
  go('Menu');
  tick(30); // past the 220 ms fade-in
  const drawn = frames(scenes.Menu);
  tick(10);
  assert.equal(frames(scenes.Menu), drawn, 'redrew a still scene');
  invalidate();
  tick(3);
  assert.equal(frames(scenes.Menu), drawn + 1);
  browser.pointer('pointerdown', { x: 5, y: 5 });
  tick(3);
  assert.equal(frames(scenes.Menu), drawn + 2, 'input should redraw once');
  scenes.Menu.isStill = false;
  tick(3);
  assert.equal(frames(scenes.Menu), drawn + 5);
});

test('touches arrive in canvas coordinates, with the event time and finger id', () => {
  go('Battle');
  const at = performance.now() - 30;
  const { prevented } = browser.pointer('pointerdown', {
    x: 50,
    y: 60,
    id: 7,
    at,
  });
  assert.ok(prevented, 'pointerdown should not select text or focus');
  assert.deepEqual(scenes.Battle.touches.at(-1), { x: 50, y: 60, at, id: 7 });
  assert.ok(
    browser.canvas.captured.includes(7),
    'a swipe off the canvas would lose its release'
  );
  // a timestamp from the future (a broken clock) falls back to now
  browser.pointer('pointerdown', { id: 8, at: performance.now() + 60_000 });
  const late = scenes.Battle.touches.at(-1)?.at ?? Infinity;
  assert.ok(late <= performance.now());
});

test('every finger counts; right clicks and hovering mice do not', () => {
  go('Battle');
  scenes.Battle.log.length = 0;
  browser.pointer('pointerdown', { id: 1 });
  browser.pointer('pointerdown', { id: 2 }); // a second thumb
  browser.pointer('pointerdown', { button: 2, pointerType: 'mouse' });
  browser.pointer('pointermove', { pointerType: 'mouse', buttons: 0 });
  browser.pointer('pointermove', { pointerType: 'mouse', buttons: 1 });
  browser.pointer('pointermove', { id: 2 });
  browser.pointer('pointerup', { id: 1 });
  browser.pointer('pointercancel', { id: 2 });
  assert.deepEqual(scenes.Battle.log, [
    'down',
    'down',
    'move',
    'move',
    'up',
    'cancel 2',
  ]);
});

test('a frame that throws is logged and the loop keeps running', () => {
  go('Demo');
  scenes.Demo.fail = true;
  const errors = console.error;
  const logged: unknown[] = [];
  console.error = (...a: unknown[]) => logged.push(a);
  try {
    tick(3);
  } finally {
    console.error = errors;
  }
  assert.equal(frames(scenes.Demo), 3, 'the loop stopped after an error');
  assert.equal(logged.length, 3);
  scenes.Demo.fail = false;
  tick();
  assert.equal(frames(scenes.Demo), 4);
});

test('a new scene fades in from the page colour', () => {
  const log: unknown = Reflect.get(browser.canvas.ctx, 'calls');
  assert.ok(Array.isArray(log));
  /** Full-page fills in the next frame: the page itself, plus the fade veil while it lasts. */
  const fills = () => {
    const from = log.length;
    tick();
    return log
      .slice(from)
      .filter((k: { name: string }) => k.name === 'fillRect').length;
  };
  go('Results');
  assert.equal(fills(), 2, 'no fade veil on the first frame of a scene');
  tick(20); // > 220 ms
  assert.equal(fills(), 1, 'still fading after 220 ms');
});

test('resizing resizes the canvas, caps pixel density at 2 and tells the scene', () => {
  go('Leaderboard');
  Object.assign(globalThis, { devicePixelRatio: 3 });
  try {
    browser.resize(360, 640);
  } finally {
    Object.assign(globalThis, { devicePixelRatio: 1 });
  }
  assert.deepEqual([screen.width, screen.height], [360, 640]);
  assert.deepEqual([browser.canvas.width, browser.canvas.height], [720, 1280]);
  assert.ok(scenes.Leaderboard.log.includes('resize'));
});
