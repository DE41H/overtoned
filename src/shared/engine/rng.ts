export type Stream = 'arrows' | 'attacks' | 'hearts';

export function streamSeed(seed: string, stream: Stream): number {
  let a = 0x811c9dc5;
  for (const ch of `${seed}:${stream}`)
    a = Math.imul(a ^ ch.charCodeAt(0), 0x01000193);
  a = Math.imul(a ^ (a >>> 16), 0x85ebca6b);
  a = Math.imul(a ^ (a >>> 13), 0xc2b2ae35);
  return (a ^ (a >>> 16)) >>> 0;
}

export function draw(state: number): [value: number, next: number] {
  const next = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(next ^ (next >>> 15), next | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

export function rng(seed: string, stream: Stream): () => number {
  let state = streamSeed(seed, stream);
  return () => {
    const [value, next] = draw(state);
    state = next;
    return value;
  };
}

export function dayKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}
