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
  start,
  step,
  advance,
  type State,
  type Chart,
  type Attack,
} from '../../src/shared/engine/engine.ts';
import {
  FORMATIONS,
  fullyLinked,
  linkedArrows,
  type Dir,
  target,
} from '../../src/shared/engine/formations.ts';
import { rng } from '../../src/shared/engine/rng.ts';
import { ATTACKS } from '../../src/shared/engine/attacks.ts';
import { decodeInputs, encodeInputs } from '../../src/shared/inputs.ts';

// The two views tests need, built on linkedArrows.
const arrowsFor = (cells: readonly number[]) =>
  cells.map((p) => linkedArrows(cells, p));
const linkCounts = (
  cells: readonly number[],
  arrows: readonly (readonly Dir[])[]
) => cells.map((p, i) => linkedArrows(cells, p, arrows[i] ?? []).length);

const quiet: Chart = {
  bpm: 120,
  offsetMs: 0,
  durationMs: 60_000,
  hearts: [],
  attacks: [],
};
const long: Chart = { ...quiet, durationMs: 300_000 };
const strike = (...cells: number[]): Attack => ({
  level: 1,
  name: 'Test',
  gapMs: 2000,
  steps: [cells],
});

test('target stays on the grid', () => {
  assert.equal(target(4, 1), 1);
  assert.equal(target(0, 1), null);
  assert.equal(target(2, 5), null);
  assert.equal(target(3, 3), null);
  assert.equal(target(4, 0), 0);
  assert.equal(target(2, 8), null);
});

// Seed whose first arrows are the row formation 3-4-5: two moves from the start line it up.
const ROW = arrowsFor([3, 4, 5]);
const rowSeed = (() => {
  for (let seed = 1; ; seed++)
    if (
      JSON.stringify(new Run(quiet, String(seed)).state.arrows) ===
      JSON.stringify(ROW)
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
  assert.ok(
    FORMATIONS.some((f) => f.flat().some((d) => [0, 2, 6, 8].includes(d)))
  );
});

test('link counts: double, single, none', () => {
  // 3 4 5 in a row; the middle character points left and right.
  const positions = [3, 4, 5];
  const arrows = [
    [1, 7],
    [3, 5],
    [3, 1],
  ] as const;
  assert.deepEqual(linkCounts(positions, arrows), [0, 2, 1]);
});

test('same seed and inputs give the same state', () => {
  const chart = makeChart({ bpm: 120, offsetMs: 0, durationMs: 60_000 }, '9');
  const inputs = [
    { timeMs: 500, char: 1, to: 3 },
    { timeMs: 900, char: 1, to: 0 },
  ];
  assert.deepEqual(
    simulate(chart, '42', inputs),
    simulate(chart, '42', inputs)
  );
});

test('illegal and out-of-order moves are ignored', () => {
  const s = simulate(quiet, '1', [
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
  const before = simulate(chart, '1', [], ATTACK_COUNTDOWN_MS - 1);
  assert.equal(before.attack?.dueMs, ATTACK_COUNTDOWN_MS);
  assert.deepEqual(before.hp, [CHAR_HP, CHAR_HP, CHAR_HP]);
  // Hit at 5 s; then the next attack starts counting and is dodged.
  const s = simulate(chart, '1', [{ timeMs: 6000, char: 0, to: 3 }]);
  assert.deepEqual(s.hp, [CHAR_HP - 1, CHAR_HP, CHAR_HP]);
  assert.equal(s.lastLanding?.timeMs, 2 * ATTACK_COUNTDOWN_MS - MOVE_COST_MS);
});

test('every move takes time off the running countdown', () => {
  const chart: Chart = { ...quiet, attacks: [strike(0)] };
  const moves = [
    { timeMs: 100, char: 1, to: 1 },
    { timeMs: 200, char: 1, to: 4 },
  ];
  const s = simulate(chart, '1', moves, 300);
  assert.equal(s.attack?.dueMs, ATTACK_COUNTDOWN_MS - 2 * MOVE_COST_MS);
  // Enough moves pull the countdown into the past: the attack lands on that move.
  const many = Array.from({ length: 12 }, (_, k) => ({
    timeMs: 1000 + k * 10,
    char: 1,
    to: k % 2 ? 4 : 1,
  }));
  const fast = simulate(chart, '1', many);
  assert.equal(fast.lastLanding?.timeMs, 1000 + 7 * 10); // 8th move: 1000 + 8×500 ≥ 5000
});

test('later waves count down from the pattern gap', () => {
  const wave: Attack = {
    level: 1,
    name: 'Test',
    gapMs: 1500,
    steps: [[0], [8], [0]],
  };
  const chart: Chart = { ...quiet, attacks: [wave] };
  const s = simulate(chart, '1', []);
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
  const s = simulate(quiet, String(rowSeed), inputs);
  assert.equal(s.score, LINK_DAMAGE);
  assert.equal(simulate(quiet, String(rowSeed), inputs, 150).moves, 1);
  assert.equal(simulate(quiet, String(rowSeed), inputs, 150).over, false);
});

test('the record never runs out: score adds up every hit until the song ends', () => {
  // Wander randomly for the whole song; every hit adds its damage and nothing ends the run early.
  const next = rng('wander', 'arrows');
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
  const s = simulate(long, '1', inputs, long.durationMs - 1);
  assert.equal(s.over, false);
  assert.ok(s.score > 50, `got ${s.score}`); // past the old 50 HP cap
  assert.equal(s.score % LINK_DAMAGE, 0);
});

test('a live Run advanced frame by frame matches the server replay from scratch', () => {
  // Fractional heart times (bpm 133) and frame times, moves at rounded taps, like Battle.
  const chart = makeChart({ bpm: 133, offsetMs: 37, durationMs: 90_000 }, '11');
  for (const seed of [1, 2, 3]) {
    const live = new Run(chart, String(seed));
    const next = rng(`taps-${seed}`, 'arrows');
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
    const b = simulate(chart, String(seed), live.inputs);
    assert.ok(a.moves > 20, `seed ${seed}: only ${a.moves} moves`);
    assert.deepEqual(
      [a.score, a.moves, a.hp, a.positions, a.timeMs, a.dead],
      [b.score, b.moves, b.hp, b.positions, b.timeMs, b.dead]
    );
  }
});

test('a partial link deals no damage', () => {
  // Characters 0 and 1 link, but character 2's arrow still points at an empty cell.
  const s = simulate(quiet, String(rowSeed), [{ timeMs: 100, char: 0, to: 3 }]);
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
  const s = simulate({ ...quiet, attacks }, '1', []);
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
  assert.equal(simulate(chart, '1', [], 5999).heart, 3);
  const s = simulate(chart, '1', [{ timeMs: 6000, char: 0, to: 3 }]);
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
  const s = simulate(quiet, String(rowSeed), inputs);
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
    const { hearts, durationMs } = makeChart(song, String(seed));
    assert.ok(
      hearts.every((h) => h.cell >= 0 && h.cell <= 8 && h.timeMs < durationMs)
    );
    total += hearts.length;
  }
  assert.ok(total > 250 && total < 470, `got ${total} hearts, expected ~360`); // 200 × 360 × 0.005
});

test('every level has attacks, every wave leaving 3 squares free', () => {
  assert.equal(ATTACKS.length, LEVEL_MOVES.length);
  const keys = new Set<string>();
  ATTACKS.forEach((patterns, i) => {
    assert.ok(patterns.length > 0, `level ${i + 1} is empty`);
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
  assert.equal(keys.size, ATTACKS.flat().length); // no duplicates
  // Harder levels hit more squares per wave or have more waves.
  const weight = (l: Attack[]) =>
    l.reduce((n, p) => n + p.steps.flat().length, 0) / l.length;
  assert.ok(weight(ATTACKS[0] ?? []) < weight(ATTACKS[9] ?? []));
});

test('levels unlock with moves, and attacks never come from a locked level', () => {
  assert.equal(levelFor(0), 1);
  assert.equal(levelFor(LEVEL_MOVES[1] ?? 0), 2);
  assert.equal(levelFor(1e9), LEVEL_MOVES.length);
  const chart = makeChart({ bpm: 120, offsetMs: 0, durationMs: 120_000 }, '3');
  // Shuffle character 1 up and down every 300 ms, checking each running attack's level.
  const inputs = Array.from({ length: 300 }, (_, k) => ({
    timeMs: 300 * (k + 1),
    char: 1,
    to: k % 2 ? 4 : 1,
  }));
  let seenTop = 1;
  for (let t = 0; t < 120_000; t += 250) {
    const s = simulate(chart, '3', inputs, t);
    if (s.over) break;
    if (s.attack && s.attack.step === 0 && s.attack.dueMs - t > 4000) {
      assert.ok(s.attack.pattern.level <= levelFor(s.moves));
      seenTop = Math.max(seenTop, s.attack.pattern.level);
    }
  }
  assert.ok(seenTop > 1);
});

// Attacks are picked by position in ATTACKS, so any change to the list changes every day's attacks
// and the scores the server replays. If this fails on purpose, ship the change at a UTC day boundary
// and paste the new fingerprint.
test('the attack list has not changed by accident', () => {
  const fingerprint = createHash('sha256')
    .update(JSON.stringify(ATTACKS))
    .digest('hex')
    .slice(0, 16);
  assert.equal(fingerprint, '5e0f7034f621dff4');
});

test('levelFor steps up exactly at each LEVEL_MOVES threshold', () => {
  LEVEL_MOVES.forEach((m, i) => {
    assert.equal(levelFor(m), i + 1, `at ${m} moves`);
    if (m > 0) assert.equal(levelFor(m - 1), i, `just before ${m} moves`);
  });
});

test('attacks come from one of the four highest unlocked levels', () => {
  // A simple player that steps fighters off the squares the running wave will hit, so runs last
  // long enough to unlock the top levels. Every new attack is checked the millisecond it starts.
  let checked = 0;
  let top = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const chart = makeChart(
      { bpm: 120, offsetMs: 0, durationMs: 120_000 },
      String(seed)
    );
    const live = new Run(chart, String(seed));
    // A new attack is picked exactly when the attacks stream draws.
    let prevRng = live.state.attackRng;
    for (let t = 1; t <= chart.durationMs && !live.state.over; t++) {
      const s = live.advance(t);
      if (s.attack && s.attackRng !== prevRng) {
        const level = s.attack.pattern.level;
        // A move on the landing's millisecond counts after it: allow one move of slack.
        assert.ok(
          level <= levelFor(s.moves),
          `level ${level} at ${s.moves} moves`
        );
        assert.ok(
          level >= levelFor(Math.max(0, s.moves - 1)) - 3,
          `level ${level} at ${s.moves} moves`
        );
        top = Math.max(top, level);
        checked++;
      }
      prevRng = s.attackRng;
      if (t % 250 || !s.attack) continue;
      const cells = s.attack.pattern.steps[s.attack.step] ?? [];
      const hit = s.positions.findIndex((p) => cells.includes(p));
      const char = hit >= 0 ? hit : (t / 250) % 3;
      const to = legalMoves(s.positions, char).find((c) => !cells.includes(c));
      if (to !== undefined) live.push({ timeMs: t, char, to });
    }
  }
  assert.ok(checked > 100, `only ${checked} attacks checked`);
  assert.ok(top >= 9, `never got past level ${top}`);
});

test('the starting arrows are never already linked', () => {
  for (let seed = 1; seed <= 500; seed++) {
    const { positions, arrows } = new Run(quiet, String(seed)).state;
    assert.equal(fullyLinked(positions, arrows), false, `seed ${seed}`);
  }
});

test('on the same millisecond an attack lands before a move dodges it', () => {
  const chart: Chart = { ...quiet, attacks: [strike(6)] };
  const s = simulate(chart, '1', [
    { timeMs: ATTACK_COUNTDOWN_MS, char: 0, to: 3 },
  ]);
  assert.deepEqual(s.hp, [CHAR_HP - 1, CHAR_HP, CHAR_HP]);
  assert.deepEqual(s.positions, [3, 4, 8]); // the move still happens afterwards
});

test('on the same millisecond a heart spawns before a move picks it up', () => {
  const chart: Chart = { ...quiet, hearts: [{ timeMs: 1000, cell: 3 }] };
  const s = simulate(chart, '1', [{ timeMs: 1000, char: 0, to: 3 }]);
  assert.equal(s.heart, null);
  assert.equal(s.healMs[0], 1000);
});

test('advance never goes backwards in time', () => {
  const live = new Run(quiet, '1');
  assert.equal(live.advance(1000).timeMs, 1000);
  assert.equal(live.advance(500).timeMs, 1000);
});

test('a move pushed for a time already shown is dropped, so the replay matches', () => {
  const chart: Chart = { ...quiet, attacks: [strike(6)] };
  const live = new Run(chart, '1');
  live.advance(6000); // the strike on 6 landed at 5 s
  live.push({ timeMs: 4000, char: 0, to: 3 }); // would have dodged it
  const a = live.advance(7000);
  const b = simulate(chart, '1', live.inputs, 7000);
  assert.equal(live.inputs.length, 0);
  assert.deepEqual([a.hp, a.positions, a.moves], [b.hp, b.positions, b.moves]);
  assert.deepEqual(a.hp, [CHAR_HP - 1, CHAR_HP, CHAR_HP]);
});

test('the run ends with the song, and moves after it are ignored', () => {
  const s = simulate(quiet, '1', [
    { timeMs: quiet.durationMs + 1, char: 0, to: 3 },
  ]);
  assert.equal(s.over, true);
  assert.equal(s.timeMs, quiet.durationMs);
  assert.equal(s.moves, 0);
  assert.equal(simulate(quiet, '1', [], quiet.durationMs - 1).over, false);
});

test('makeChart is deterministic and puts hearts on beats, in time order', () => {
  const song = { bpm: 133, offsetMs: 250, durationMs: 600_000 };
  const a = makeChart(song, '20261126');
  assert.deepEqual(a, makeChart(song, '20261126'));
  assert.notDeepEqual(a.hearts, makeChart(song, '20261127').hearts);
  assert.ok(a.hearts.length > 0);
  const beatMs = 60_000 / song.bpm;
  a.hearts.forEach((h, i) => {
    const beats = (h.timeMs - song.offsetMs) / beatMs;
    assert.ok(
      Math.abs(beats - Math.round(beats)) < 1e-6,
      `heart ${i} off the beat`
    );
    assert.ok(h.timeMs >= song.offsetMs && h.timeMs < song.durationMs);
    // The engine walks hearts in order, so they must be sorted.
    if (i > 0) assert.ok(h.timeMs > (a.hearts[i - 1]?.timeMs ?? -1));
  });
  assert.equal(a.bpm, song.bpm);
  assert.equal(a.attacks, undefined); // attacks are picked during the run
});

test('a run with no scripted attacks keeps picking new ones', () => {
  const chart = makeChart({ bpm: 120, offsetMs: 0, durationMs: 60_000 }, '3');
  const names = new Set<string>();
  const live = new Run(chart, '3');
  for (let t = 0; t < 30_000 && !live.state.over; t += 100) {
    const s = live.advance(t);
    assert.ok(s.attack, `no attack at ${t} ms`);
    names.add(JSON.stringify(s.attack.pattern));
  }
  assert.ok(names.size > 1);
});

test('step is pure: it never changes the state it is given', () => {
  // Deep-freeze every state; any write to an old one throws (modules run in strict mode).
  const freeze = (v: unknown): void => {
    if (v === null || typeof v !== 'object' || Object.isFrozen(v)) return;
    Object.freeze(v);
    for (const x of Object.values(v)) freeze(x);
  };
  const chart = makeChart(
    { bpm: 120, offsetMs: 0, durationMs: 60_000 },
    'pure'
  );
  const next = rng('pure-moves', 'arrows');
  const inputs = Array.from({ length: 200 }, (_, k) => ({
    timeMs: 250 * (k + 1),
    char: Math.floor(next() * 3),
    to: Math.floor(next() * 9),
  }));
  let s: State = start(chart, 'pure');
  const seen: State[] = [];
  for (
    let n = step(chart, s, inputs, Infinity);
    n;
    n = step(chart, s, inputs, Infinity)
  ) {
    freeze(s);
    seen.push(s);
    s = n;
  }
  assert.ok(seen.length > 50, `only ${seen.length} events`);
  // Stepping again from an old state gives the same answer: nothing hidden moved on.
  const again = seen[50];
  assert.ok(again);
  assert.deepEqual(
    step(chart, again, inputs, Infinity),
    step(chart, again, inputs, Infinity)
  );
  assert.deepEqual(
    advance(chart, start(chart, 'pure'), inputs),
    simulate(chart, 'pure', inputs)
  );
});

test('one wave can hit several fighters; the lowest-numbered fallen fighter is reported', () => {
  const attacks = Array.from({ length: CHAR_HP }, () => strike(4, 8));
  const s = simulate({ ...quiet, attacks }, '1', []);
  assert.deepEqual(s.hp, [CHAR_HP, 0, 0]);
  assert.equal(s.dead, 1);
  assert.equal(s.over, true);
  assert.equal(s.lastLanding?.timeMs, ATTACK_COUNTDOWN_MS * CHAR_HP);
  assert.equal(s.hurtMs[1], s.hurtMs[2]);
});

test('after the run is lost, later inputs, hearts and attacks change nothing', () => {
  const attacks = Array.from({ length: CHAR_HP + 2 }, () => strike(4));
  const chart: Chart = {
    ...quiet,
    attacks,
    hearts: [{ timeMs: 20_000, cell: 3 }],
  };
  const dead = simulate(chart, '1', []);
  const later = simulate(chart, '1', [{ timeMs: 20_000, char: 0, to: 3 }]);
  assert.deepEqual(later, dead);
  assert.equal(step(chart, dead, [], Infinity), undefined);
  assert.deepEqual(advance(chart, dead, [], Infinity), dead);
});

test('an unclaimed heart waits on its square until a fighter walks onto it', () => {
  const chart: Chart = {
    ...quiet,
    attacks: [strike(6)],
    hearts: [{ timeMs: 6000, cell: 3 }],
  };
  const waiting = simulate(chart, '1', [], 9000);
  assert.equal(waiting.heart, 3);
  assert.deepEqual(waiting.hp, [CHAR_HP - 1, CHAR_HP, CHAR_HP]);
  const s = simulate(chart, '1', [{ timeMs: 9000, char: 0, to: 3 }]);
  assert.equal(s.heart, null);
  assert.deepEqual(s.hp, [CHAR_HP, CHAR_HP, CHAR_HP]);
  assert.equal(s.healMs[0], 9000);
});

test('a new heart replaces one still on the board', () => {
  const chart: Chart = {
    ...quiet,
    hearts: [
      { timeMs: 1000, cell: 0 },
      { timeMs: 2000, cell: 2 },
    ],
  };
  const s = simulate(chart, '1', [], 3000);
  assert.equal(s.heart, 2);
  assert.equal(s.heartMs, 2000);
  // Walking onto the old square no longer heals.
  const moved = simulate(chart, '1', [
    { timeMs: 2500, char: 1, to: 1 },
    { timeMs: 2600, char: 1, to: 0 },
  ]);
  assert.equal(moved.heart, 2);
  assert.ok(moved.healMs.every((ms) => ms === -Infinity));
});

test('Run.push keeps a move for the moment already shown, drops earlier ones', () => {
  const live = new Run(quiet, '1');
  live.advance(1000);
  live.push({ timeMs: 999, char: 0, to: 3 });
  live.push({ timeMs: 1000, char: 0, to: 3 });
  assert.equal(live.inputs.length, 1);
  assert.deepEqual(live.advance(1000).positions, [3, 4, 8]);
});

test('Run copies its starting inputs, so the caller can’t change a run in progress', () => {
  const inputs = [{ timeMs: 100, char: 0, to: 3 }];
  const live = new Run(quiet, '1', inputs);
  inputs.push({ timeMs: 200, char: 0, to: 0 });
  assert.equal(live.inputs.length, 1);
  assert.deepEqual(live.advance().positions, [3, 4, 8]);
});

test('the server replay of the packed inputs matches the live run, out-of-order taps included', () => {
  // Messy taps: random fighters and squares (many illegal), some times stepping backwards.
  for (const seed of ['a', 'b', 'c', 'd']) {
    const chart = makeChart(
      { bpm: 128, offsetMs: 90, durationMs: 120_000 },
      seed
    );
    const next = rng(`wire-${seed}`, 'hearts');
    const raw = Array.from({ length: 600 }, (_, k) => ({
      timeMs: Math.max(0, 180 * k + Math.floor((next() - 0.2) * 400)),
      char: Math.floor(next() * 3),
      to: Math.floor(next() * 9),
    }));
    const local = simulate(chart, seed, raw);
    const wire = decodeInputs(encodeInputs(raw), chart.durationMs, 5000);
    assert.ok(wire);
    const server = simulate(chart, seed, wire);
    assert.deepEqual(
      [
        server.score,
        server.moves,
        server.hp,
        server.positions,
        server.dead,
        server.over,
      ],
      [
        local.score,
        local.moves,
        local.hp,
        local.positions,
        local.dead,
        local.over,
      ],
      `seed ${seed}`
    );
  }
});

test('different days give different runs from the same taps', () => {
  const song = { bpm: 120, offsetMs: 0, durationMs: 60_000 };
  const a = start(makeChart(song, '2026-11-26'), '2026-11-26');
  const b = start(makeChart(song, '2026-11-27'), '2026-11-27');
  assert.notDeepEqual(
    [a.arrows, a.attack?.pattern],
    [b.arrows, b.attack?.pattern]
  );
});

test('a fresh run starts full: every fighter at full HP, a countdown running, nothing scored', () => {
  const s = start(
    makeChart({ bpm: 120, offsetMs: 0, durationMs: 60_000 }, 'x'),
    'x'
  );
  assert.deepEqual(s.positions, START_POSITIONS);
  assert.deepEqual(s.hp, [CHAR_HP, CHAR_HP, CHAR_HP]);
  assert.equal(s.score, 0);
  assert.equal(s.moves, 0);
  assert.equal(s.over, false);
  assert.equal(s.attack?.dueMs, ATTACK_COUNTDOWN_MS);
  assert.equal(s.attack?.pattern.level, 1); // nothing unlocked yet
  assert.ok(
    FORMATIONS.some((f) => JSON.stringify(f) === JSON.stringify(s.arrows))
  );
});
