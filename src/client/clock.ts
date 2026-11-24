import { AudioContextFactory, Sound } from 'excalibur';

const OFFSET_KEY = 'calibrationOffsetMs';

/**
 * Today's song. `sound` stays null if the file is missing (Battle then runs silently on the audio
 * clock); `settled` turns true once loading finished either way.
 */
export const music: { sound: Sound | null; settled: boolean } = {
  sound: null,
  settled: false,
};

let loading: { id: string; done: Promise<void> } | null = null;

/**
 * Starts downloading and decoding a song in the background; calling it again with the same id
 * reuses the same load. Called as the game opens, so the song is usually ready before Play.
 */
export function loadMusic(id: string): Promise<void> {
  if (loading?.id === id) return loading.done;
  music.sound = null;
  music.settled = false;
  const sound = new Sound(`audio/${id}.mp3`);
  const done = sound.load().then(
    () => {
      if (loading?.id !== id) return; // a newer song replaced this one
      music.sound = sound;
      music.settled = true;
    },
    (err: unknown) => {
      if (loading?.id !== id) return;
      console.warn('song failed to load', err);
      music.settled = true;
    }
  );
  loading = { id, done };
  return done;
}

/** Resolves once the latest requested song finished loading (or failed). */
export function musicSettled(): Promise<void> {
  return loading?.done ?? Promise.resolve();
}

/** Player's tap-to-calibrate offset. Per device, so localStorage is the right place for it. */
export function getOffsetMs(): number {
  try {
    return Number(localStorage.getItem(OFFSET_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function setOffsetMs(ms: number): void {
  try {
    localStorage.setItem(OFFSET_KEY, String(Math.round(ms)));
  } catch {
    // Storage blocked: the offset just won't persist.
  }
}

/**
 * Starts the song clock now and returns a function giving song time in ms.
 * Uses the Web Audio clock, never the engine's frame time, which drifts away from the music.
 * Call it from a tap: a suspended AudioContext's clock doesn't move until a gesture resumes it.
 */
export function startClock(): () => number {
  const offset = getOffsetMs();
  const ctx = AudioContextFactory.create();
  void ctx.resume();
  const t0 = ctx.currentTime;
  return () => (ctx.currentTime - t0) * 1000 - offset;
}
