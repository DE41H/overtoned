export type InitResponse = {
  username: string | null;
  day: string;
  trackId: string;
  best: number | null;
};
export type StartResponse = {
  sessionId: string;
};
export type SubmitRequest = {
  day: string;
  sessionId: string;
  inputs: number[];
};
export type SubmitResponse = {
  score: number;
  best: number;
  rank: number;
};
export type LeaderboardEntry = {
  rank: number;
  username: string;
  score: number;
};
export type LeaderboardResponse = {
  top: LeaderboardEntry[];
  me: LeaderboardEntry | null;
};
export type ErrorResponse = {
  status: 'error';
  message: string;
};
