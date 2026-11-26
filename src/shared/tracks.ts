import { TRACKS } from './data/tracks.ts';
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

export function trackForDay(day: string): Track {
  return TRACKS.findLast((t) => t.day <= day) ?? TRACKS[0];
}
