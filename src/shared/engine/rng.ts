// Seeded RNG (mulberry32): same seed → same sequence on client and server.
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** UTC day as "YYYY-MM-DD"; the daily key for leaderboards and tracks. */
export function dayKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/** UTC day as a number seed, e.g. 20261120. */
export function daySeed(day: string = dayKey()): number {
  return Number(day.replaceAll('-', ''));
}
