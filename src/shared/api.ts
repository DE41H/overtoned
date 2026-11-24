export type InitResponse = {
  username: string | null;
  day: string;
  trackId: string;
  best: number | null;
};

/** `inputs` is packed with `encodeInputs` from `inputs.ts`. */
export type SubmitRequest = { day: string; inputs: number[] };
export type SubmitResponse = { score: number; best: number; rank: number };

export type LeaderboardEntry = {
  rank: number;
  username: string;
  score: number;
};
/** Today's top scores, plus the viewer's own row when they are outside the top. */
export type LeaderboardResponse = {
  top: LeaderboardEntry[];
  me: LeaderboardEntry | null;
};

export type ErrorResponse = { status: 'error'; message: string };
