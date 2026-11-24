import type { InitResponse } from '../shared/api';
import { dayKey } from '../shared/engine/rng';
import { trackForDay } from '../shared/tracks';

/** Filled by Boot from /api/init; the defaults let the game run offline (e.g. plain `vite` dev). */
const today = dayKey();
export const session: InitResponse = {
  username: null,
  day: today,
  trackId: trackForDay(today).id,
  best: null,
};

/** Local previews only: `game.html?scene=Battle` (or Menu, Demo, Results) jumps straight there, for layout checks. */
export const devScene: string | null =
  location.hostname === 'localhost'
    ? new URLSearchParams(location.search).get('scene')
    : null;

export async function loadSession(): Promise<void> {
  try {
    const res = await fetch('/api/init');
    if (res.ok) Object.assign(session, await res.json());
  } catch (err) {
    console.error('init failed, playing offline', err);
  }
}

/** GET JSON; resolves to the parsed body, or null on any failure. */
export async function get<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(path);
    if (!res.ok) return null;
    const data: T = await res.json();
    return data;
  } catch (err) {
    console.error(`GET ${path} failed`, err);
    return null;
  }
}

/** POST JSON; resolves to the parsed body, or null on any failure. */
export async function post<T>(
  path: string,
  body: unknown = {}
): Promise<T | null> {
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    const data: T = await res.json();
    return data;
  } catch (err) {
    console.error(`POST ${path} failed`, err);
    return null;
  }
}
