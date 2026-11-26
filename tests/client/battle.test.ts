import { context } from './browser.ts';
import { beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { layout, center } from '../../src/client/render/frame.ts';
import { legalMoves, type Input } from '../../src/shared/engine/engine.ts';
import type { Cell } from '../../src/shared/engine/formations.ts';
import { trackForDay } from '../../src/shared/tracks.ts';
import type { ResultsData } from '../../src/client/scenes/Battle.ts';

// The song clock is ours to set: `songMs` is "now", and a touch's own time reads `songMs` minus how long ago it was.
let songMs = 0;
const clock = {
  music: { buffer: null, settled: true },
  musicSettled: () => Promise.resolve(),
  played: 0,
  stopped: 0,
  volume: 1,
};
mock.module('../../src/client/clock.ts', {
  namedExports: {
    music: clock.music,
    musicSettled: clock.musicSettled,
    playMusic: () => clock.played++,
    stopMusic: () => clock.stopped++,
    setMusicVolume: (v: number) => (clock.volume = v),
    startClock: () => (at?: number) =>
      at === undefined ? songMs : songMs - (performance.now() - at),
  },
});
const shown: ResultsData[] = [];
mock.module('../../src/client/scenes/Results.ts', {
  namedExports: { showResults: (d: ResultsData) => shown.push(d) },
});

const { screen } = await import('../../src/client/app.ts');
const { session } = await import('../../src/client/api.ts');
const { Battle } = await import('../../src/client/scenes/Battle.ts');

screen.width = 400;
screen.height = 700;
const L = layout(400, 700, trackForDay(session.day).title, 0);
const at = (cell: Cell) => center(L, cell);
const ALL_CELLS: Cell[] = [0, 1, 2, 3, 4, 5, 6, 7, 8];

let fetched: string[] = [];
Object.assign(globalThis, {
  fetch: async (url: string) => {
    fetched.push(url);
    throw new TypeError('offline'); // no tickets: the run is played, not submitted
  },
});
console.error = () => {}; // the offline requests log

let battle = new Battle();
const now = () => performance.now();
const down = (cell: Cell, id = 1) =>
  battle.down({ ...at(cell), at: now(), id });
const tapCell = (cell: Cell, id = 1) => {
  down(cell, id);
  battle.up({ ...at(cell), at: now(), id });
};
const inputs = (): readonly Input[] => battle['run']?.inputs ?? [];
const positions = () => battle['run']?.state.positions ?? [];

beforeEach(() => {
  songMs = 1000;
  fetched = [];
  shown.length = 0;
  clock.music.settled = true;
  battle = new Battle();
  battle.enter();
  battle.down({ x: 200, y: 350, at: now(), id: 99 }); // tap to start
});

/** A fighter and one of its legal moves, from the run's opening position. */
function opening() {
  const pos = positions();
  for (let char = 0; char < pos.length; char++) {
    const to = legalMoves(pos, char)[0];
    const from = pos[char];
    if (to !== undefined && from !== undefined) return { char, from, to };
  }
  throw new Error('no legal move');
}

test('the first tap starts the song and asks the server for a run ticket', () => {
  assert.equal(clock.played > 0, true);
  assert.deepEqual(fetched, ['/api/start']);
});

test('taps wait for the song: no start until it has loaded', () => {
  clock.music.settled = false;
  const b = new Battle();
  const played = clock.played;
  b.enter();
  b.down({ x: 200, y: 350, at: now(), id: 1 });
  assert.equal(clock.played, played);
  assert.equal(b['now'], null);
  clock.music.settled = true;
  b.down({ x: 200, y: 350, at: now(), id: 1 });
  assert.notEqual(b['now'], null);
});

test('tap a fighter, then a gold square: one move at the song time', () => {
  const { char, from, to } = opening();
  tapCell(from);
  assert.equal(battle['selected'], char);
  songMs = 1500;
  tapCell(to);
  assert.deepEqual(inputs(), [{ timeMs: 1500, char, to }]);
  assert.equal(
    battle['selected'],
    char,
    'the fighter should stay selected for the next move'
  );
});

test('tapping the selected fighter again, or a square it cannot reach, drops it', () => {
  const { from } = opening();
  tapCell(from);
  tapCell(from);
  assert.equal(battle['selected'], null);
  tapCell(from);
  const unreachable = ALL_CELLS.find(
    (c) =>
      !positions().includes(c) &&
      !legalMoves(positions(), battle['selected'] ?? 0).includes(c)
  );
  assert.ok(unreachable !== undefined);
  tapCell(unreachable);
  assert.equal(battle['selected'], null);
  assert.equal(inputs().length, 0);
});

test('a move is timed when the finger landed, not when the handler ran', () => {
  const { from, to } = opening();
  tapCell(from);
  songMs = 2000;
  battle.down({ ...at(to), at: now() - 40, id: 1 }); // queued 40 ms behind a busy frame
  const t = inputs()[0]?.timeMs ?? 0;
  assert.ok(t >= 1958 && t <= 1962, `timed at ${t}`);
});

test('a move is never timed before what the run already processed', () => {
  const { from, to } = opening();
  songMs = 3000;
  battle.frame(context().c, now()); // the run advances to 3000
  tapCell(from);
  battle.down({ ...at(to), at: now() - 500, id: 1 }); // a stale timestamp
  assert.equal(inputs()[0]?.timeMs, 3000);
});

test('a swipe moves the fighter as soon as it passes 24 px, once', () => {
  const pos = positions();
  // a fighter whose right-hand neighbour is a legal move
  const char = pos.findIndex((c, i) =>
    legalMoves(pos, i).some((to) => to === c + 1 && c % 3 < 2)
  );
  const from = pos[char];
  assert.ok(from !== undefined, 'no fighter can step right');
  const p = at(from);
  battle.down({ ...p, at: now(), id: 3 });
  battle.move({ x: p.x + 20, y: p.y, at: now(), id: 3 });
  assert.equal(inputs().length, 0, 'moved before the threshold');
  battle.move({ x: p.x + 30, y: p.y + 5, at: now(), id: 3 });
  assert.deepEqual(
    inputs().map((i) => [i.char, i.to]),
    [[char, from + 1]]
  );
  battle.move({ x: p.x + 90, y: p.y, at: now(), id: 3 });
  battle.up({ x: p.x + 90, y: p.y, at: now(), id: 3 });
  assert.equal(inputs().length, 1, 'one swipe moved twice');
});

test('two thumbs: a second finger plays while the first is still down', () => {
  const pos = positions();
  const [a, b] = [0, 1].map((char) => ({
    char,
    from: pos[char],
    to: legalMoves(pos, char)[0],
  }));
  assert.ok(
    a?.from !== undefined && b?.from !== undefined && b.to !== undefined
  );
  down(a.from, 1); // thumb 1 rests on fighter A
  tapCell(b.from, 2); // thumb 2 selects fighter B…
  tapCell(b.to, 2); // …and moves it
  assert.deepEqual(
    inputs().map((i) => [i.char, i.to]),
    [[b.char, b.to]]
  );
});

test('a touch the OS cancelled is forgotten, so it cannot swipe later', () => {
  const { from } = opening();
  const p = at(from);
  battle.down({ ...p, at: now(), id: 5 });
  battle.cancel(5);
  battle.move({ x: p.x + 60, y: p.y, at: now(), id: 5 });
  battle.up({ x: p.x + 60, y: p.y, at: now(), id: 5 });
  assert.equal(inputs().length, 0);
});

test('the run ending fades the music, then always shows the results, even offline', async () => {
  const { c } = context();
  const end = battle['run']?.['chart'].durationMs ?? 0;
  songMs = end + 10;
  battle.frame(c, now());
  assert.equal(battle['endedAt'], end + 10);
  songMs = end + 10 + 450;
  battle.frame(c, now());
  assert.ok(clock.volume > 0.4 && clock.volume < 0.6, `volume ${clock.volume}`);
  tapCell(opening().from);
  assert.equal(inputs().length, 0, 'moved after the run ended');
  songMs = end + 10 + 1800;
  battle.frame(c, now());
  await new Promise((r) => setTimeout(r, 0));
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(shown.length, 1);
  const state = battle['run']?.state;
  assert.ok(state?.over);
  assert.equal(
    shown[0]?.headline,
    state.dead === null
      ? 'You survived the song'
      : `${['Orange', 'Green', 'Blue'][state.dead]} fell`
  );
  assert.equal(shown[0]?.score, state.score);
  assert.equal(shown[0]?.result, null);
});
