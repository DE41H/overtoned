import type { Song } from './engine/engine.ts';

export type Track = Readonly<
  Song & {
    day: `${number}-${number}-${number}`; // "YYYY-MM-DD", UTC
    id: string; // audio file is public/audio/<id>.mp3
    title: string;
    artist: string;
    license: string; // CC0 preferred; CC-BY also needs on-screen credit
    source: string; // where the audio came from, so the license can be checked
  }
>;

// One row per day, oldest first. A day with no row replays the latest earlier one. Rules are checked in tracks.test.ts.
export const TRACKS = [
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
] as const satisfies readonly Track[];

export function trackForDay(day: string): Track {
  return TRACKS.findLast((t) => t.day <= day) ?? TRACKS[0];
}
