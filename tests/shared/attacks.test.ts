import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ATTACK_LIST } from '../../src/shared/data/attacks.ts';
import {
  ATTACKS,
  isValidAttack,
  type Attack,
} from '../../src/shared/engine/attacks.ts';

const ok: Attack = { level: 1, name: 'Test', gapMs: 2500, steps: [[0, 4]] };

test('isValidAttack accepts a well-formed attack', () => {
  assert.equal(isValidAttack(ok), true);
  assert.equal(
    isValidAttack({ ...ok, steps: [[0, 1, 2, 3, 4, 5], [8]] }),
    true
  );
});

test('isValidAttack rejects each broken rule', () => {
  const bad: [string, Attack][] = [
    ['level 0', { ...ok, level: 0 }],
    ['fractional level', { ...ok, level: 1.5 }],
    ['no name', { ...ok, name: '' }],
    ['no gap', { ...ok, gapMs: 0 }],
    ['no waves', { ...ok, steps: [] }],
    ['empty wave', { ...ok, steps: [[0], []] }],
    [
      '7 squares: nowhere safe to stand',
      { ...ok, steps: [[0, 1, 2, 3, 4, 5, 6]] },
    ],
    ['repeated square', { ...ok, steps: [[3, 3]] }],
    ['off the grid', { ...ok, steps: [[9]] }],
    ['negative square', { ...ok, steps: [[-1]] }],
  ];
  for (const [why, a] of bad) assert.equal(isValidAttack(a), false, why);
});

test('every row in data/attacks.ts is valid', () => {
  ATTACK_LIST.forEach((a, i) =>
    assert.ok(isValidAttack(a), `row ${i + 1}: ${JSON.stringify(a)}`)
  );
});

test('ATTACKS groups every row by level, keeping file order', () => {
  assert.equal(ATTACKS.flat().length, ATTACK_LIST.length);
  ATTACKS.forEach((level, i) => {
    assert.ok(level.every((a) => a.level === i + 1));
    // Same relative order as the file: picks depend on position.
    const fromFile = ATTACK_LIST.filter((a) => a.level === i + 1);
    assert.deepEqual(level, fromFile);
  });
});

test('no two attacks are the same waves at the same speed', () => {
  const keys = ATTACK_LIST.map((a) => JSON.stringify([a.gapMs, a.steps]));
  const dupes = keys.filter((k, i) => keys.indexOf(k) !== i);
  assert.deepEqual(dupes, []);
});
