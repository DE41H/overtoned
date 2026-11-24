import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeInputs, encodeInputs } from './inputs.ts';

test('inputs survive an encode/decode round trip', () => {
  const inputs = [
    { timeMs: 0, char: 0, to: 0 },
    { timeMs: 812, char: 2, to: 8 },
    { timeMs: 812, char: 1, to: 3 },
    { timeMs: 179_999, char: 0, to: 7 },
  ];
  assert.deepEqual(decodeInputs(encodeInputs(inputs), 180_000, 10), inputs);
});

test('decode rejects malformed or out-of-range data', () => {
  for (const bad of [null, {}, [1.5], [-1], ['3'], [Infinity]])
    assert.equal(decodeInputs(bad, 1000, 10), null);
  assert.equal(decodeInputs([1001 * 27], 1000, 10), null); // past the song
  assert.equal(decodeInputs([0, 0, 0], 1000, 2), null); // too many
});
