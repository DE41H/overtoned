import { AudioContextFactory, type Sound } from 'excalibur';

const OFFSET_KEY = 'calibrationOffsetMs';

/** Today's song, set by Preloader. Stays null if the file is missing; Battle then runs silently on the audio clock. */
export const music: { sound: Sound | null } = { sound: null };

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
