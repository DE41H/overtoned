import type { Song } from './engine/engine.ts';

export type Track = Song & {
  day: string;
  id: string;
  title: string;
  artist: string;
  license: string; // CC0 preferred; CC-BY also needs on-screen credit
  source: string; // where the audio came from, so the license can be checked
};

// One row per day ("YYYY-MM-DD", UTC), audio at public/audio/<id>.mp3. A day with no row replays the latest earlier one.
export const TRACKS: readonly Track[] = [
  {
    day: '2026-11-23',
    id: 'test',
    title: 'Sample Beat',
    artist: 'Overtoned',
    license: 'placeholder, not for release',
    source: '',
    bpm: 120,
    offsetMs: 0,
    durationMs: 180_000,
  },
];

export function trackForDay(day: string): Track {
  const past = TRACKS.filter((t) => t.day <= day).sort((a, b) =>
    a.day.localeCompare(b.day)
  );
  const track = past.at(-1) ?? TRACKS[0];
  if (!track) throw new Error('TRACKS is empty');
  return track;
}
