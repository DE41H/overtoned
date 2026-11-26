import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { TRACKS } from '../../src/shared/data/tracks.ts';
import { trackForDay } from '../../src/shared/tracks.ts';

test('trackForDay falls back to the latest earlier track, then the first', () => {
  const first = TRACKS[0];
  assert.equal(trackForDay(first.day), first);
  assert.equal(trackForDay('2999-01-01'), TRACKS.at(-1));
  assert.equal(trackForDay('2000-01-01'), first);
});

test('days are real UTC dates, unique and oldest first', () => {
  TRACKS.forEach((t, i) => {
    assert.equal(
      new Date(`${t.day}T00:00:00Z`).toISOString().slice(0, 10),
      t.day,
      t.day
    );
    const prev = TRACKS[i - 1];
    if (prev)
      assert.ok(prev.day < t.day, `${t.day} must come after ${prev.day}`);
  });
});

test('every track has its audio file and sane timing', () => {
  for (const t of TRACKS) {
    assert.match(t.id, /^[a-z0-9-]+$/, t.id);
    assert.ok(
      existsSync(`public/audio/${t.id}.mp3`),
      `missing public/audio/${t.id}.mp3`
    );
    assert.ok(t.bpm >= 40 && t.bpm <= 240, `${t.id}: bpm ${t.bpm}`);
    assert.ok(
      Number.isInteger(t.durationMs) && t.durationMs >= 10_000,
      `${t.id}: durationMs`
    );
    assert.ok(
      t.offsetMs >= 0 && t.offsetMs < t.durationMs,
      `${t.id}: offsetMs`
    );
    assert.ok(
      t.title && t.artist && t.license,
      `${t.id}: title, artist and license are required`
    );
  }
});
