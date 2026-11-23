import type { Input } from './engine/engine.ts';

export type InitResponse = {
  username: string | null;
  day: string;
  trackId: string;
  demoSeen: boolean;
  best: number | null;
};

export type SubmitRequest = { day: string; inputs: Input[] };
export type SubmitResponse = { score: number; best: number; rank: number };

export type ErrorResponse = { status: 'error'; message: string };
