import { smoothClock } from './smooth.ts';

const OFFSET_KEY = 'calibrationOffsetMs';
const LOAD_TIMEOUT_MS = 20000; // a stalled download plays the run silently rather than never starting

/** One context for the whole game: the song and the gameplay clock must share it. */
const audio = new AudioContext();

// Browsers keep audio suspended until a gesture; on touch screens only a release counts as one.
// 'interrupted' (iOS, after a call or Siri) also needs a resume, hence "not running" rather than "suspended".
const unlock = () => {
  if (audio.state !== 'running' && audio.state !== 'closed' && !document.hidden)
    audio.resume().catch(() => {}); // refused without a gesture; the next tap retries
};
for (const type of ['pointerup', 'touchend', 'keydown'])
  addEventListener(type, unlock, { capture: true });
// Hiding the tab pauses the song and the clock together, so a run picks up where it left off.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) void audio.suspend();
  else unlock();
});

/**
 * Today's song. `buffer` stays null if the file is missing (Battle then runs silently on the audio
 * clock); `settled` turns true once loading finished either way.
 */
export const music: { buffer: AudioBuffer | null; settled: boolean } = {
  buffer: null,
  settled: false,
};

let loading: { id: string; done: Promise<void> } | null = null;
let playing: { src: AudioBufferSourceNode; gain: GainNode } | null = null;

/**
 * Starts downloading and decoding a song in the background; calling it again with the same id
 * reuses the same load. Called as the game opens, so the song is usually ready before Play.
 */
export function loadMusic(id: string): Promise<void> {
  if (loading?.id === id) return loading.done;
  music.buffer = null;
  music.settled = false;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), LOAD_TIMEOUT_MS);
  const done = fetch(`audio/${id}.mp3`, { signal: abort.signal })
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.arrayBuffer();
    })
    .then((bytes) => audio.decodeAudioData(bytes))
    .then(
      (buffer) => {
        if (loading?.id !== id) return; // a newer song replaced this one
        music.buffer = buffer;
        music.settled = true;
      },
      (err: unknown) => {
        if (loading?.id !== id) return;
        console.warn('song failed to load', err);
        music.settled = true;
      }
    )
    .finally(() => clearTimeout(timer));
  loading = { id, done };
  return done;
}

/** Plays the loaded song from the start (silently does nothing if it failed to load). */
export function playMusic(): void {
  stopMusic();
  if (!music.buffer) return;
  const src = audio.createBufferSource();
  const gain = audio.createGain();
  src.buffer = music.buffer;
  src.connect(gain).connect(audio.destination);
  src.start();
  playing = { src, gain };
}

export function setMusicVolume(v: number): void {
  if (playing) playing.gain.gain.value = v;
}

export function stopMusic(): void {
  try {
    playing?.src.stop();
  } catch {
    // already stopped
  }
  playing = null;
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
 * Starts the song clock now and returns a function giving song time in ms, at `at` (a
 * performance.now() time, such as an input event's timeStamp) or now.
 *
 * Follows the Web Audio clock, never frame time, which drifts away from the music. Some browsers
 * (Safari, Firefox) only update `currentTime` every 10–20 ms, which would make animations judder,
 * so it is smoothed (see smoothClock). It stays frozen while audio is suspended (before the first
 * tap unlocks it, or with the tab hidden).
 * Call it from a tap: a suspended AudioContext's clock doesn't move until a gesture resumes it.
 */
export function startClock(): (at?: number) => number {
  const offset = getOffsetMs();
  unlock();
  const t0 = audio.currentTime;
  const smooth = smoothClock();
  return (at) =>
    smooth(
      (audio.currentTime - t0) * 1000,
      performance.now(),
      audio.state === 'running',
      at
    ) - offset;
}
