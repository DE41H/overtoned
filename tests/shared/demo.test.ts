import { test } from 'node:test';
import assert from 'node:assert/strict';
import demo from '../../src/client/demo-inputs.json' with { type: 'json' };
import { isValidAttack } from '../../src/shared/engine/attacks.ts';
import {
  MOVE_COST_MS,
  Run,
  type State,
} from '../../src/shared/engine/engine.ts';

// The demo replays recorded inputs through the real engine, so a rule change can silently break
// what its captions promise. Walk it millisecond by millisecond and check each idea shows up.
const frames: State[] = [];
const live = new Run(demo.chart, demo.seed, demo.inputs);
for (let t = 0; t <= demo.endMs; t++)
  frames.push(structuredClone(live.advance(t)));
const end = frames.at(-1);

test('demo: short, with a Skip-friendly length and valid scripted attacks', () => {
  assert.ok(demo.endMs <= 20_000, `${demo.endMs} ms`);
  assert.ok(demo.endMs < demo.chart.durationMs);
  for (const a of demo.chart.attacks) assert.ok(isValidAttack(a), a.name);
});

test('demo: every recorded move is legal and the run is still going at the end', () => {
  assert.ok(end);
  assert.equal(end.moves, demo.inputs.length);
  assert.equal(end.over, false);
});

test('demo: shows a link hit, a wave attack, a hurt fighter and a heart pickup', () => {
  assert.ok(end);
  assert.ok(end.score > 0, 'no link hit');
  const landings = new Set(frames.map((f) => JSON.stringify(f.lastLanding)));
  landings.delete('null');
  assert.ok(landings.size >= 3, `only ${landings.size} waves landed`);
  assert.ok(end.hurtMs.some(Number.isFinite), 'nobody got hit');
  assert.ok(end.healMs.some(Number.isFinite), 'no heart picked up');
});

test('demo: a move speeds up a running countdown', () => {
  const sped = frames.some((f, t) => {
    const prev = frames[t - 1];
    return (
      prev?.attack &&
      f.attack &&
      f.moves === prev.moves + 1 &&
      f.attack.step === prev.attack.step &&
      f.attack.dueMs === prev.attack.dueMs - MOVE_COST_MS
    );
  });
  assert.ok(sped, 'no move during a countdown');
});

test('demo: captions start at 0, run in order and finish before the end', () => {
  assert.equal(demo.captions[0]?.timeMs, 0);
  demo.captions.forEach((c, i) => {
    assert.ok(c.text.trim().length > 0);
    assert.ok(c.timeMs < demo.endMs);
    if (i > 0) assert.ok(c.timeMs > (demo.captions[i - 1]?.timeMs ?? -1));
  });
});

test('demo: guided moves have both prompts and bubbles point at real squares', () => {
  assert.ok(
    demo.inputs.some((i) => i.say),
    'no move for the player to make'
  );
  for (const i of demo.inputs) if (i.say) assert.equal(i.say.length, 2);
  for (const c of demo.captions) {
    if (c.cell !== undefined) assert.ok(c.cell >= 0 && c.cell < 9);
    if (c.char !== undefined) assert.ok(c.char >= 0 && c.char < 3);
  }
});
