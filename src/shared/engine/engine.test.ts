import { test } from 'node:test';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import {
  ATTACK_COUNTDOWN_MS,
  beatAt,
  CHAR_HP,
  legalMoves,
  LEVEL_MOVES,
  levelFor,
  LINK_DAMAGE,
  makeChart,
  MOVE_COST_MS,
  Run,
  simulate,
  START_POSITIONS,
  type Chart,
  type Pattern,
} from './engine.ts';
import {
  arrowsFor,
  FORMATIONS,
  fullyLinked,
  linkCounts,
  target,
} from './links.ts';
import { rng } from './rng.ts';
import { LEVEL_COUNT, LEVELS } from './patterns.ts';

const quiet: Chart = {
  bpm: 120,
  offsetMs: 0,
  durationMs: 60_000,
  hearts: [],
  attacks: [],
};
const long: Chart = { ...quiet, durationMs: 300_000 };
const strike = (...cells: number[]): Pattern => ({
  level: 1,
  name: 'Test',
  gapMs: 2000,
  steps: [cells],
});

test('target stays on the grid', () => {
  assert.equal(target(4, 'up'), 1);
  assert.equal(target(0, 'up'), null);
  assert.equal(target(2, 'right'), null);
  assert.equal(target(3, 'left'), null);
  assert.equal(target(4, 'up-left'), 0);
  assert.equal(target(2, 'down-right'), null);
});

// Seed whose first arrows are the row formation 3-4-5: two moves from the start line it up.
const ROW = arrowsFor([3, 4, 5]);
const rowSeed = (() => {
  for (let seed = 1; ; seed++)
    if (
      JSON.stringify(new Run(quiet, seed).state.arrows) === JSON.stringify(ROW)
    )
      return seed;
})();

test('formations: every 3-fighter shape that can fully link, and nothing else', () => {
  assert.equal(FORMATIONS.length, 120);
  const keys = new Set(FORMATIONS.map((f) => JSON.stringify(f)));
  assert.equal(keys.size, FORMATIONS.length);
  for (const f of FORMATIONS) {
    assert.ok(f.every((a) => a.length >= 1 && a.length <= 2));
    // Some placement on the grid links every arrow.
    let placeable = false;
    for (let a = 0; a < 9 && !placeable; a++)
      for (let b = 0; b < 9 && !placeable; b++)
        for (let c = 0; c < 9 && !placeable; c++)
          placeable =
            new Set([a, b, c]).size === 3 && fullyLinked([a, b, c], f);
    assert.ok(placeable, JSON.stringify(f));
  }
  assert.ok(FORMATIONS.some((f) => f.flat().some((d) => d.includes('-'))));
});

test('link counts: double, single, none', () => {
  // 3 4 5 in a row; the middle character points left and right.
  const positions = [3, 4, 5];
  const arrows = [
    ['up', 'down'],
    ['left', 'right'],
    ['left', 'up'],
  ] as const;
  assert.deepEqual(linkCounts(positions, arrows), [0, 2, 1]);
});

test('same seed and inputs give the same state', () => {
  const chart = makeChart({ bpm: 120, offsetMs: 0, durationMs: 60_000 }, 9);
  const inputs = [
    { timeMs: 500, char: 1, to: 3 },
    { timeMs: 900, char: 1, to: 0 },
  ];
  assert.deepEqual(simulate(chart, 42, inputs), simulate(chart, 42, inputs));
});

test('illegal and out-of-order moves are ignored', () => {
  const s = simulate(quiet, 1, [
    { timeMs: 100, char: 0, to: 2 }, // not adjacent
    { timeMs: 200, char: 0, to: 4 }, // occupied
    { timeMs: 300, char: 7, to: 3 }, // no such character
    { timeMs: 400, char: 0, to: 3 }, // ok
    { timeMs: 350, char: 0, to: 0 }, // goes back in time
  ]);
  assert.deepEqual(s.positions, [3, 4, 8]);
  assert.equal(s.moves, 1);
});

test('an attack lands when its 5 s countdown runs out', () => {
  const chart: Chart = { ...quiet, attacks: [strike(6), strike(6)] };
  const before = simulate(chart, 1, [], ATTACK_COUNTDOWN_MS - 1);
  assert.equal(before.attack?.dueMs, ATTACK_COUNTDOWN_MS);
  assert.deepEqual(before.hp, [CHAR_HP, CHAR_HP, CHAR_HP]);
  // Hit at 5 s; then the next attack starts counting and is dodged.
  const s = simulate(chart, 1, [{ timeMs: 6000, char: 0, to: 3 }]);
  assert.deepEqual(s.hp, [CHAR_HP - 1, CHAR_HP, CHAR_HP]);
  assert.equal(s.lastLanding?.timeMs, 2 * ATTACK_COUNTDOWN_MS - MOVE_COST_MS);
});

test('every move takes time off the running countdown', () => {
  const chart: Chart = { ...quiet, attacks: [strike(0)] };
  const moves = [
    { timeMs: 100, char: 1, to: 1 },
    { timeMs: 200, char: 1, to: 4 },
  ];
  const s = simulate(chart, 1, moves, 300);
  assert.equal(s.attack?.dueMs, ATTACK_COUNTDOWN_MS - 2 * MOVE_COST_MS);
  // Enough moves pull the countdown into the past: the attack lands on that move.
  const many = Array.from({ length: 12 }, (_, k) => ({
    timeMs: 1000 + k * 10,
    char: 1,
    to: k % 2 ? 4 : 1,
  }));
  const fast = simulate(chart, 1, many);
  assert.equal(fast.lastLanding?.timeMs, 1000 + 7 * 10); // 8th move: 1000 + 8×500 ≥ 5000
});

test('later waves count down from the pattern gap', () => {
  const wave: Pattern = {
    level: 1,
    name: 'Test',
    gapMs: 1500,
    steps: [[0], [8], [0]],
  };
  const chart: Chart = { ...quiet, attacks: [wave] };
  const s = simulate(chart, 1, []);
  assert.deepEqual(s.hp, [CHAR_HP, CHAR_HP, CHAR_HP - 1]); // only the 8 wave hit (character 2)
  assert.equal(s.lastLanding?.timeMs, ATTACK_COUNTDOWN_MS + 2 * 1500);
  assert.equal(s.attack, null); // script finished
});

test('a full link deals damage and untilMs stops the replay early', () => {
  // Line the characters up in the middle row, the formation rowSeed starts with.
  const inputs = [
    { timeMs: 100, char: 0, to: 3 },
    { timeMs: 200, char: 2, to: 5 },
  ];
  const s = simulate(quiet, rowSeed, inputs);
  assert.equal(s.score, LINK_DAMAGE);
  assert.equal(simulate(quiet, rowSeed, inputs, 150).moves, 1);
  assert.equal(simulate(quiet, rowSeed, inputs, 150).over, false);
});

test('the record never runs out: score adds up every hit until the song ends', () => {
  // Wander randomly for the whole song; every hit adds its damage and nothing ends the run early.
  const next = rng(7);
  const inputs = [];
  const pos = [...START_POSITIONS];
  for (let t = 10; t < long.durationMs; t += 50) {
    const char = Math.floor(next() * 3);
    const options = legalMoves(pos, char);
    const to = options[Math.floor(next() * options.length)];
    if (to === undefined) continue;
    inputs.push({ timeMs: t, char, to });
    pos[char] = to; // no attacks here, so only our own moves change positions
  }
  const s = simulate(long, 1, inputs, long.durationMs - 1);
  assert.equal(s.over, false);
  assert.ok(s.score > 50, `got ${s.score}`); // past the old 50 HP cap
  assert.equal(s.score % LINK_DAMAGE, 0);
});

test('a live Run advanced frame by frame matches the server replay from scratch', () => {
  // Fractional heart times (bpm 133) and frame times, moves at rounded taps, like Battle.
  const chart = makeChart({ bpm: 133, offsetMs: 37, durationMs: 90_000 }, 11);
  for (const seed of [1, 2, 3]) {
    const live = new Run(chart, seed);
    const next = rng(seed + 100);
    for (let t = 0; t < chart.durationMs && !live.state.over; t += 16.67) {
      const s = live.advance(Math.floor(t));
      if (next() > 0.12) continue;
      const timeMs = Math.max(Math.round(t + next()), Math.ceil(s.timeMs));
      const { positions } = live.advance(timeMs);
      const char = Math.floor(next() * 3);
      const options = legalMoves(positions, char);
      const to = options[Math.floor(next() * options.length)];
      if (to !== undefined) live.push({ timeMs, char, to });
    }
    const a = live.advance();
    const b = simulate(chart, seed, live.inputs);
    assert.ok(a.moves > 20, `seed ${seed}: only ${a.moves} moves`);
    assert.deepEqual(
      [a.score, a.moves, a.hp, a.positions, a.timeMs, a.dead],
      [b.score, b.moves, b.hp, b.positions, b.timeMs, b.dead]
    );
  }
});

test('a partial link deals no damage', () => {
  // Characters 0 and 1 link, but character 2's arrow still points at an empty cell.
  const s = simulate(quiet, rowSeed, [{ timeMs: 100, char: 0, to: 3 }]);
  assert.deepEqual(linkCounts(s.positions, s.arrows), [1, 1, 0]);
  assert.equal(s.score, 0);
  assert.equal(s.lastHit, null);
});

test('legalMoves lists empty neighbours only', () => {
  // character 1 in the centre, character 0 below it at 7
  assert.deepEqual(legalMoves([7, 4, 8], 1).sort(), [1, 3, 5]);
  assert.deepEqual(legalMoves([7, 4, 8], 9), []);
});

test('the run is lost when any one character runs out of HP', () => {
  const attacks = Array.from({ length: CHAR_HP }, () => strike(4));
  const s = simulate({ ...quiet, attacks }, 1, []);
  assert.equal(s.over, true);
  assert.equal(s.dead, 1);
  assert.equal(s.timeMs, ATTACK_COUNTDOWN_MS * CHAR_HP);
  assert.deepEqual(s.hp, [CHAR_HP, 0, CHAR_HP]);
});

test('hearts heal the character that reaches them, capped at full HP', () => {
  const chart: Chart = {
    ...quiet,
    attacks: [strike(6)],
    hearts: [
      { timeMs: 5500, cell: 3 },
      { timeMs: 7000, cell: 8 }, // spawns under a full-HP character: taken, no overheal
    ],
  };
  assert.equal(simulate(chart, 1, [], 5999).heart, 3);
  const s = simulate(chart, 1, [{ timeMs: 6000, char: 0, to: 3 }]);
  assert.deepEqual(s.hp, [CHAR_HP, CHAR_HP, CHAR_HP]);
  assert.equal(s.heart, null);
  assert.equal(s.healMs[0], 6000);
  assert.equal(s.healMs[2], 7000);
});

test('a successful attack records its beams and rerolls every arrow', () => {
  const inputs = [
    { timeMs: 100, char: 0, to: 3 },
    { timeMs: 200, char: 2, to: 5 },
  ];
  const s = simulate(quiet, rowSeed, inputs);
  assert.ok(s.lastHit);
  assert.equal(s.lastHit.damage, LINK_DAMAGE);
  // One beam per linked pair.
  assert.deepEqual(s.lastHit.beams, [
    { from: 3, to: 4 },
    { from: 4, to: 5 },
  ]);
  assert.equal(s.arrowsMs, s.lastHit.timeMs);
  // The new arrows are a real formation the characters aren't already standing in.
  assert.ok(
    FORMATIONS.some((f) => JSON.stringify(f) === JSON.stringify(s.arrows))
  );
  assert.equal(fullyLinked(s.positions, s.arrows), false);
});

test('beatAt counts beats from the offset', () => {
  assert.equal(beatAt(quiet, 1000), 2);
  assert.equal(beatAt({ ...quiet, offsetMs: 500 }, 1000), 1);
});

test('hearts spawn on about 0.5% of beats', () => {
  const song = { bpm: 120, offsetMs: 0, durationMs: 180_000 }; // 360 beats
  let total = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const { hearts, durationMs } = makeChart(song, seed);
    assert.ok(
      hearts.every((h) => h.cell >= 0 && h.cell <= 8 && h.timeMs < durationMs)
    );
    total += hearts.length;
  }
  assert.ok(total > 250 && total < 470, `got ${total} hearts, expected ~360`); // 200 × 360 × 0.005
});

test('10 levels of about 100 patterns, every wave leaving 3 squares free', () => {
  assert.equal(LEVELS.length, LEVEL_COUNT);
  const keys = new Set<string>();
  LEVELS.forEach((patterns, i) => {
    assert.ok(
      patterns.length >= 90 && patterns.length <= 110,
      `level ${i + 1}`
    );
    for (const p of patterns) {
      assert.equal(p.level, i + 1);
      keys.add(JSON.stringify([p.gapMs, p.steps]));
      for (const cells of p.steps) {
        assert.ok(cells.length >= 1 && cells.length <= 6, p.name);
        assert.equal(new Set(cells).size, cells.length, p.name);
        assert.ok(
          cells.every((c) => c >= 0 && c <= 8),
          p.name
        );
      }
    }
  });
  assert.equal(keys.size, LEVELS.flat().length); // no duplicates
  // Harder levels hit more squares per wave or have more waves.
  const weight = (l: Pattern[]) =>
    l.reduce((n, p) => n + p.steps.flat().length, 0) / l.length;
  assert.ok(weight(LEVELS[0] ?? []) < weight(LEVELS[9] ?? []));
});

test('levels unlock with moves, and attacks never come from a locked level', () => {
  assert.equal(levelFor(0), 1);
  assert.equal(levelFor(LEVEL_MOVES[1] ?? 0), 2);
  assert.equal(levelFor(1e9), LEVEL_COUNT);
  const chart = makeChart({ bpm: 120, offsetMs: 0, durationMs: 120_000 }, 3);
  // Shuffle character 1 up and down every 300 ms, checking each running attack's level.
  const inputs = Array.from({ length: 300 }, (_, k) => ({
    timeMs: 300 * (k + 1),
    char: 1,
    to: k % 2 ? 4 : 1,
  }));
  let seenTop = 1;
  for (let t = 0; t < 120_000; t += 250) {
    const s = simulate(chart, 3, inputs, t);
    if (s.over) break;
    if (s.attack && s.attack.step === 0 && s.attack.dueMs - t > 4000) {
      assert.ok(s.attack.pattern.level <= levelFor(s.moves));
      seenTop = Math.max(seenTop, s.attack.pattern.level);
    }
  }
  assert.ok(seenTop > 1);
});

// Attacks are picked by position in LEVELS, so any change to the list changes every day's attacks
// and the scores the server replays. If this fails on purpose, ship the change at a UTC day boundary
// and paste the new fingerprint.
test('the attack list has not changed by accident', () => {
  const fingerprint = createHash('sha256')
    .update(JSON.stringify(LEVELS))
    .digest('hex')
    .slice(0, 16);
  assert.equal(fingerprint, 'baa1b6c0e71d77d9');
});
