import type { Input } from './engine/engine.ts';

// A run's inputs travel as one integer each: (ms since the previous input) * 27 + char * 9 + to.
// ~5 bytes per move in JSON instead of ~38 for {"timeMs":…,"char":…,"to":…}.
const CODES = 27; // 3 characters × 9 cells

/** Packs inputs for /api/submit. Times must be whole ms; out-of-order inputs are dropped (the engine ignores them anyway). */
export function encodeInputs(inputs: readonly Input[]): number[] {
  const out: number[] = [];
  let prev = 0;
  for (const { timeMs, char, to } of inputs) {
    if (timeMs < prev) continue;
    out.push((timeMs - prev) * CODES + char * 9 + to);
    prev = timeMs;
  }
  return out;
}

/** Unpacks untrusted client data; null if anything is malformed or runs past `durationMs`. */
export function decodeInputs(
  raw: unknown,
  durationMs: number,
  max: number
): Input[] | null {
  if (!Array.isArray(raw) || raw.length > max) return null;
  const out: Input[] = [];
  let timeMs = 0;
  for (const n of raw) {
    if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) return null;
    timeMs += Math.floor(n / CODES);
    if (timeMs > durationMs) return null;
    const code = n % CODES;
    out.push({ timeMs, char: Math.floor(code / 9), to: code % 9 });
  }
  return out;
}
