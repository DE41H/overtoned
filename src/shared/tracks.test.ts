import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS, trackForDay } from './tracks.ts';

test('trackForDay falls back to the latest earlier track, then the first', () => {
  const first = TRACKS[0];
  assert.ok(first);
  assert.equal(trackForDay(first.day), first);
  assert.equal(trackForDay('2999-01-01').day <= '2999-01-01', true);
  assert.equal(trackForDay('2000-01-01'), first);
});
