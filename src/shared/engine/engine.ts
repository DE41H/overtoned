import {
  FORMATIONS,
  fullyLinked,
  MOVES,
  target,
  type Cell,
  type Dir,
} from './formations.ts';
import { ATTACKS, type Attack } from './attacks.ts';
import { rng } from './rng.ts';

export type { Attack } from './attacks.ts';
export type HeartSpawn = { timeMs: number; cell: Cell };
/**
 * A run: the song's beat grid and length, plus heart spawns. Attacks are picked during the run
 * from the day seed and the player's move count, unless `attacks` scripts them (demo and tests).
 */
export type Chart = {
  bpm: number;
  offsetMs: number;
  durationMs: number;
  hearts: HeartSpawn[];
  attacks?: Attack[];
};
/** The day's song as uploaded: tempo, first-beat offset and length. */
export type Song = { bpm: number; offsetMs: number; durationMs: number };
/** Move character `char` (0–2) to cell `to` at time `timeMs`. */
export type Input = { timeMs: number; char: number; to: Cell };
/** One successful link attack: which arrows fired, for the renderer to animate. */
export type Hit = {
  timeMs: number;
  damage: number;
  beams: { from: Cell; to: Cell }[];
};
/** The attack currently counting down: wave `step` of `pattern` lands at `dueMs`. */
export type Running = {
  pattern: Attack;
  step: number;
  /** Full length of this wave's countdown, before any moves sped it up. */
  stepMs: number;
  dueMs: number;
};
export type Landing = { timeMs: number; cells: Cell[]; name: string };

export type State = {
  timeMs: number;
  positions: Cell[];
  arrows: Dir[][];
  /** Per character; the run is lost as soon as any of them reaches 0. */
  hp: number[];
  moves: number;
  /** Total link damage dealt; the record never runs out. */
  score: number;
  over: boolean;
  /** The character that ran out of HP, if that is how the run ended. */
  dead: number | null;
  heart: Cell | null;
  attack: Running | null;
  // Event times (-Infinity = never) so the renderer can animate from the audio clock.
  lastHit: Hit | null;
  lastLanding: Landing | null;
  hurtMs: number[];
  healMs: number[];
  heartMs: number;
  arrowsMs: number;
  moveMs: number;
};

// Placeholder tuning, see "Game design" in AGENTS.md.
export const START_POSITIONS: readonly Cell[] = [6, 4, 8];
export const CHAR_HP = 3;
export const LINK_DAMAGE = 3;
export const HEART_CHANCE_PER_BEAT = 0.005;
export const ATTACK_COUNTDOWN_MS = 5000;
/** Every move takes this much off the running countdown. */
export const MOVE_COST_MS = 500;
/** Total moves needed before each level's attacks can appear (level 1 from the start). */
export const LEVEL_MOVES = [0, 10, 22, 36, 52, 70, 92, 118, 148, 184];

/** Highest attack level unlocked after `moves` moves (1–LEVEL_MOVES.length). */
export function levelFor(moves: number): number {
  return LEVEL_MOVES.filter((m) => moves >= m).length;
}
// Each LEVEL_MOVES entry unlocks one level of data/attacks.ts, so a missing or extra level is a data bug.
if (ATTACKS.length !== LEVEL_MOVES.length || ATTACKS.some((l) => !l.length))
  throw new Error(
    `data/attacks.ts needs levels 1–${LEVEL_MOVES.length}, each with at least one attack`
  );

/** Beat number (fractional) at time `ms`; beat 0 is the song's first beat. Visual pulse only. */
export function beatAt(chart: Chart, ms: number): number {
  return ((ms - chart.offsetMs) * chart.bpm) / 60_000;
}

/** Builds the day's heart spawns from the song's beat grid and the run's seed (the day, in play). */
export function makeChart(song: Song, seed: string): Chart {
  const beatMs = 60_000 / song.bpm;
  const nextHeart = rng(seed, 'hearts');
  const hearts: HeartSpawn[] = [];
  for (let t = song.offsetMs; t < song.durationMs; t += beatMs) {
    if (nextHeart() < HEART_CHANCE_PER_BEAT)
      hearts.push({ timeMs: t, cell: Math.floor(nextHeart() * 9) });
  }
  return { ...song, hearts };
}

/** Empty cells next to character `char`: the squares a tap can move it to. */
export function legalMoves(positions: readonly Cell[], char: number): Cell[] {
  const from = positions[char];
  if (from === undefined) return [];
  return MOVES.map((d) => target(from, d)).filter(
    (c): c is Cell => c !== null && !positions.includes(c)
  );
}

/** Damage the current links deal: only when every arrow of all 3 characters points at a teammate. */
export function linkDamage(
  positions: readonly Cell[],
  arrows: readonly (readonly Dir[])[]
): number {
  return fullyLinked(positions, arrows) ? LINK_DAMAGE : 0;
}

/** A random formation's arrows, never one the characters already stand in (it would fire for free). */
function rollArrows(next: () => number, positions: readonly Cell[]): Dir[][] {
  const pool = FORMATIONS.filter((f) => !fullyLinked(positions, f));
  const pick = pool[Math.floor(next() * pool.length)] ?? [];
  return pick.map((a) => [...a]);
}

/** One of the four highest unlocked levels (easier ones keep turning up), then any pattern in it. */
function pickAttack(next: () => number, moves: number): Attack | undefined {
  const level = Math.max(1, levelFor(moves) - Math.floor(next() * 4));
  const pool = ATTACKS[level - 1] ?? [];
  return pool[Math.floor(next() * pool.length)];
}

/**
 * A run you can keep advancing: `advance()` processes every event up to a time, `push()` queues a
 * move. Each event is handled once, so a frame costs O(new events) instead of a replay from zero.
 * Pushed moves must not be earlier than `state.timeMs`; older ones are ignored, like out-of-order ones.
 */
export class Run {
  readonly state: State;
  private readonly queue: Input[];
  private readonly nextArrows: () => number;
  private readonly nextAttack: () => number;
  private scripted = 0;
  private h = 0;
  private i = 0;
  private lastInputT = 0;

  private readonly chart: Chart;

  /** `seed` is the day ("YYYY-MM-DD") in play; any string works for the demo and tests. */
  constructor(chart: Chart, seed: string, inputs: readonly Input[] = []) {
    this.chart = chart;
    this.queue = [...inputs];
    this.nextArrows = rng(seed, 'arrows');
    this.nextAttack = rng(seed, 'attacks');
    this.state = {
      timeMs: 0,
      positions: [...START_POSITIONS],
      arrows: rollArrows(this.nextArrows, START_POSITIONS),
      hp: START_POSITIONS.map(() => CHAR_HP),
      moves: 0,
      score: 0,
      over: false,
      dead: null,
      heart: null,
      attack: null,
      lastHit: null,
      lastLanding: null,
      hurtMs: START_POSITIONS.map(() => -Infinity),
      healMs: START_POSITIONS.map(() => -Infinity),
      heartMs: -Infinity,
      arrowsMs: -Infinity,
      moveMs: -Infinity,
    };
    this.startAttack(0);
  }

  /** Every move queued so far, valid or not: what `/api/submit` replays. */
  get inputs(): readonly Input[] {
    return this.queue;
  }

  push(input: Input): void {
    // A move from before `state.timeMs` would rewind events already shown; drop it so the server
    // (which only sees `inputs`) can't replay a different run from the one the player watched.
    if (input.timeMs >= this.state.timeMs) this.queue.push(input);
  }

  private startAttack(t: number): void {
    const pattern = this.chart.attacks
      ? this.chart.attacks[this.scripted++]
      : pickAttack(this.nextAttack, this.state.moves);
    this.state.attack = pattern
      ? {
          pattern,
          step: 0,
          stepMs: ATTACK_COUNTDOWN_MS,
          dueMs: t + ATTACK_COUNTDOWN_MS,
        }
      : null;
  }

  /** Processes everything up to `untilMs` (never backwards) and returns the state. */
  advance(untilMs = Infinity): State {
    const s = this.state;
    const { chart, queue } = this;
    const end = Math.max(s.timeMs, Math.min(untilMs, chart.durationMs));
    while (!s.over) {
      const heart = chart.hearts[this.h];
      const input = queue[this.i];
      // A move can pull the countdown into the past; the attack then lands right away.
      const attackT = s.attack ? Math.max(s.attack.dueMs, s.timeMs) : Infinity;
      const heartT = heart?.timeMs ?? Infinity;
      const inputT = input?.timeMs ?? Infinity;
      const t = Math.min(attackT, heartT, inputT);
      if (t > end) break;
      s.timeMs = t;

      // On the same millisecond: attacks land first, then hearts spawn, then moves.
      if (s.attack && attackT === t) {
        land(s, s.attack, t);
        const { pattern, step } = s.attack;
        if (step + 1 < pattern.steps.length)
          s.attack = {
            pattern,
            step: step + 1,
            stepMs: pattern.gapMs,
            dueMs: t + pattern.gapMs,
          };
        else this.startAttack(t);
      } else if (heart && heartT === t) {
        this.h++;
        s.heart = heart.cell;
        s.heartMs = t;
        pickUpHeart(s);
      } else if (input) {
        this.i++;
        if (!(input.timeMs >= this.lastInputT)) continue;
        this.lastInputT = input.timeMs;
        move(s, input, this.nextArrows);
      }
      if (s.dead !== null) s.over = true;
    }
    if (!s.over) s.timeMs = end;
    if (end >= chart.durationMs) s.over = true;
    return s;
  }
}

/**
 * Replays a run from scratch up to `untilMs`. Pure and deterministic: the server calls it to score
 * submissions; the client keeps one `Run` and advances it instead. Invalid or out-of-order inputs
 * are ignored, never thrown on.
 */
export function simulate(
  chart: Chart,
  seed: string,
  inputs: readonly Input[],
  untilMs = Infinity
): State {
  return new Run(chart, seed, inputs).advance(untilMs);
}

/** A wave lands: every character standing on one of its cells loses 1 HP. */
function land(s: State, a: Running, t: number): void {
  const cells = a.pattern.steps[a.step] ?? [];
  s.lastLanding = { timeMs: t, cells, name: a.pattern.name };
  s.positions.forEach((p, c) => {
    if (!cells.includes(p)) return;
    s.hp[c] = (s.hp[c] ?? 0) - 1;
    s.hurtMs[c] = t;
  });
  const dead = s.hp.findIndex((hp) => hp <= 0);
  if (dead >= 0) s.dead = dead;
}

/** A character on the heart's cell takes it: +1 HP, capped at full. */
function pickUpHeart(s: State): void {
  const c = s.heart === null ? -1 : s.positions.indexOf(s.heart);
  if (c < 0) return;
  s.hp[c] = Math.min(CHAR_HP, (s.hp[c] ?? 0) + 1);
  s.healMs[c] = s.timeMs;
  s.heart = null;
}

function move(s: State, { char, to }: Input, nextArrows: () => number): void {
  if (!legalMoves(s.positions, char).includes(to)) return;
  s.positions[char] = to;
  s.moves++;
  s.moveMs = s.timeMs;
  if (s.attack) s.attack.dueMs -= MOVE_COST_MS;
  pickUpHeart(s);

  const damage = linkDamage(s.positions, s.arrows);
  if (damage === 0) return;
  // Arrows pair up (A→B and B→A), so one beam per linked pair.
  const beams = s.positions.flatMap((from, c) =>
    (s.arrows[c] ?? [])
      .map((d) => target(from, d))
      .filter((t): t is Cell => t !== null && t > from)
      .map((t) => ({ from, to: t }))
  );
  s.lastHit = { timeMs: s.timeMs, damage, beams };
  s.score += damage;
  // Every successful attack rerolls everyone's arrows, so the same link can't be farmed.
  s.arrows = rollArrows(nextArrows, s.positions);
  s.arrowsMs = s.timeMs;
}
