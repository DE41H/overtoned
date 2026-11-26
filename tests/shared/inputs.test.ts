import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeInputs, encodeInputs } from '../../src/shared/inputs.ts';

test('inputs survive an encode/decode round trip', () => {
  const inputs = [
    { timeMs: 0, char: 0, to: 0 },
    { timeMs: 812, char: 2, to: 8 },
    { timeMs: 812, char: 1, to: 3 },
    { timeMs: 179_999, char: 0, to: 7 },
  ];
  assert.deepEqual(decodeInputs(encodeInputs(inputs), 180_000, 10), inputs);
});

test('every character and cell survives the packing', () => {
  const inputs = [];
  for (let char = 0; char < 3; char++)
    for (let to = 0; to < 9; to++)
      inputs.push({ timeMs: inputs.length * 37, char, to });
  assert.deepEqual(decodeInputs(encodeInputs(inputs), 10_000, 100), inputs);
});

test('encode drops out-of-order inputs, like the engine does', () => {
  const packed = encodeInputs([
    { timeMs: 500, char: 0, to: 3 },
    { timeMs: 400, char: 1, to: 1 }, // earlier than the one before it
    { timeMs: 600, char: 2, to: 5 },
  ]);
  assert.deepEqual(decodeInputs(packed, 1000, 10), [
    { timeMs: 500, char: 0, to: 3 },
    { timeMs: 600, char: 2, to: 5 },
  ]);
});

test('decode accepts the limits exactly', () => {
  assert.deepEqual(decodeInputs([], 1000, 0), []);
  assert.deepEqual(decodeInputs([1000 * 27], 1000, 1), [
    { timeMs: 1000, char: 0, to: 0 },
  ]); // on the last millisecond of the song
  assert.equal(decodeInputs([0, 0], 1000, 2)?.length, 2); // exactly max inputs
});

test('decode rejects malformed or out-of-range data', () => {
  for (const bad of [
    null,
    undefined,
    {},
    '1,2',
    [1.5],
    [-1],
    ['3'],
    [Infinity],
    [NaN],
    [null],
    [2 ** 53], // not a safe integer
  ])
    assert.equal(decodeInputs(bad, 1000, 10), null, JSON.stringify(bad));
  assert.equal(decodeInputs([1001 * 27], 1000, 10), null); // past the song
  assert.equal(decodeInputs([600 * 27, 600 * 27], 1000, 10), null); // adds up past the song
  assert.equal(decodeInputs([0, 0, 0], 1000, 2), null); // too many
});
