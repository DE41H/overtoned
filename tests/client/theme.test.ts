import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COLORS,
  easeOut,
  mix,
  progress,
  rgba,
} from '../../src/client/theme.ts';

test('mix blends colours channel by channel and clamps t', () => {
  assert.equal(mix(0x000000, 0xffffff, 0), 0x000000);
  assert.equal(mix(0x000000, 0xffffff, 1), 0xffffff);
  assert.equal(mix(0x000000, 0xffffff, 0.5), 0x808080);
  assert.equal(mix(0xff0000, 0x0000ff, 0.5), 0x800080);
  assert.equal(mix(0x123456, 0xabcdef, -1), 0x123456);
  assert.equal(mix(0x123456, 0xabcdef, 2), 0xabcdef);
});

test('rgba writes canvas colours with alpha kept to 1/1000 and clamped', () => {
  assert.equal(rgba(0xd29b1c), 'rgba(210,155,28,1)');
  assert.equal(rgba(0x1c1a1f, 0.5), 'rgba(28,26,31,0.5)');
  assert.equal(rgba(0x000000, 0.12345), 'rgba(0,0,0,0.123)');
  assert.equal(rgba(0x000000, -1), 'rgba(0,0,0,0)');
  assert.equal(rgba(0x000000, 3), 'rgba(0,0,0,1)');
  assert.equal(rgba(0x102030, 0.25), rgba(0x102030, 0.25)); // cached, same string
});

test('progress runs 0→1 over its window and is 1 for events that never happened', () => {
  assert.equal(progress(100, 100, 200), 0);
  assert.equal(progress(200, 100, 200), 0.5);
  assert.equal(progress(1000, 100, 200), 1);
  assert.equal(progress(50, 100, 200), 0);
  assert.equal(progress(0, -Infinity, 200), 1);
});

test('easeOut starts at 0, ends at 1 and slows down', () => {
  assert.equal(easeOut(0), 0);
  assert.equal(easeOut(1), 1);
  assert.ok(easeOut(0.5) > 0.5);
});

test('the palette matches the design doc', () => {
  assert.deepEqual(
    [COLORS.bg, COLORS.ink, COLORS.alarm].map((c) => c.toString(16)),
    ['f3efe6', '1c1a1f', 'd6453d']
  );
});
