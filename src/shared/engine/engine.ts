import { ATTACKS, type Attack } from './attacks.ts';
import {
  FORMATIONS,
  fullyLinked,
  MOVES,
  target,
  type Cell,
  type Dir,
} from './formations.ts';
import { draw, rng, streamSeed } from './rng.ts';

export type { Attack } from './attacks.ts';

export type Song = { bpm: number; offsetMs: number; durationMs: number };
export type HeartSpawn = { timeMs: number; cell: Cell };
export type Chart = Song & { hearts: HeartSpawn[]; attacks?: Attack[] };
export type Input = { timeMs: number; char: number; to: Cell };
export type Hit = {
  timeMs: number;
  damage: number;
  beams: { from: Cell; to: Cell }[];
};
export type Running = {
  pattern: Attack;
  step: number;
  stepMs: number;
  dueMs: number;
};
export type Landing = { timeMs: number; cells: Cell[]; name: string };

/** Everything about a run at one moment. `step` never changes a state; it returns the next one. */
export type State = Readonly<{
  timeMs: number;
  positions: readonly Cell[];
  arrows: readonly (readonly Dir[])[];
  hp: readonly number[];
  moves: number;
  score: number;
  over: boolean;
  dead: number | null;
  heart: Cell | null;
  attack: Running | null;
  // Event times (-Infinity = never), so the renderer animates from the audio clock.
  lastHit: Hit | null;
  lastLanding: Landing | null;
  hurtMs: readonly number[];
  healMs: readonly number[];
  heartMs: number;
  arrowsMs: number;
  moveMs: number;
  // Bookkeeping, so the next state depends only on this one, the chart and the inputs.
  arrowsRng: number;
  attackRng: number;
  heartIndex: number;
  inputIndex: number;
  scriptedIndex: number;
  lastInputMs: number;
}>;

export const START_POSITIONS: readonly Cell[] = [6, 4, 8];
export const CHAR_HP = 3;
export const LINK_DAMAGE = 3;
export const HEART_CHANCE_PER_BEAT = 0.005;
export const ATTACK_COUNTDOWN_MS = 5000;
export const MOVE_COST_MS = 500;
export const LEVEL_MOVES = [0, 10, 22, 36, 52, 70, 92, 118, 148, 184];

if (ATTACKS.length !== LEVEL_MOVES.length || ATTACKS.some((l) => !l.length))
  throw new Error(
    `data/attacks.ts needs levels 1–${LEVEL_MOVES.length}, each with at least one attack`
  );

export function levelFor(moves: number): number {
  return LEVEL_MOVES.findLastIndex((m) => moves >= m) + 1;
}

export function beatAt(song: Song, ms: number): number {
  return ((ms - song.offsetMs) * song.bpm) / 60_000;
}

export function makeChart(song: Song, seed: string): Chart {
  const beatMs = 60_000 / song.bpm;
  const roll = rng(seed, 'hearts');
  const hearts: HeartSpawn[] = [];
  // Beat k's time from k, not by summing: no float drift over a long song.
  for (
    let k = 0, t = song.offsetMs;
    t < song.durationMs;
    t = song.offsetMs + ++k * beatMs
  )
    if (roll() < HEART_CHANCE_PER_BEAT)
      hearts.push({ timeMs: t, cell: Math.floor(roll() * 9) });
  return { ...song, hearts };
}

export function legalMoves(positions: readonly Cell[], char: number): Cell[] {
  const from = positions[char];
  if (from === undefined) return [];
  const out: Cell[] = [];
  for (const d of MOVES) {
    const t = target(from, d);
    if (t !== null && !positions.includes(t)) out.push(t);
  }
  return out;
}

/** Never a formation the fighters already stand in: it would fire for free. */
function rollArrows(arrowsRng: number, positions: readonly Cell[]) {
  const pool = FORMATIONS.filter((f) => !fullyLinked(positions, f));
  const [r, next] = draw(arrowsRng);
  return { arrows: pool[Math.floor(r * pool.length)] ?? [], arrowsRng: next };
}

/** Scripted, or one of the four highest unlocked levels (so easier ones keep turning up) then any attack in it. */
function startAttack(chart: Chart, s: State, t: number): State {
  let pattern: Attack | undefined;
  let { attackRng, scriptedIndex } = s;
  if (chart.attacks) pattern = chart.attacks[scriptedIndex++];
  else {
    const [r1, a1] = draw(attackRng);
    const [r2, a2] = draw(a1);
    const level = Math.max(1, levelFor(s.moves) - Math.floor(r1 * 4));
    const pool = ATTACKS[level - 1] ?? [];
    pattern = pool[Math.floor(r2 * pool.length)];
    attackRng = a2;
  }
  const attack = pattern
    ? {
        pattern,
        step: 0,
        stepMs: ATTACK_COUNTDOWN_MS,
        dueMs: t + ATTACK_COUNTDOWN_MS,
      }
    : null;
  return { ...s, attack, attackRng, scriptedIndex };
}

export function start(chart: Chart, seed: string): State {
  const fighters = START_POSITIONS.length;
  const first = rollArrows(streamSeed(seed, 'arrows'), START_POSITIONS);
  return startAttack(
    chart,
    {
      timeMs: 0,
      positions: START_POSITIONS,
      arrows: first.arrows,
      hp: Array(fighters).fill(CHAR_HP),
      moves: 0,
      score: 0,
      over: false,
      dead: null,
      heart: null,
      attack: null,
      lastHit: null,
      lastLanding: null,
      hurtMs: Array(fighters).fill(-Infinity),
      healMs: Array(fighters).fill(-Infinity),
      heartMs: -Infinity,
      arrowsMs: -Infinity,
      moveMs: -Infinity,
      arrowsRng: first.arrowsRng,
      attackRng: streamSeed(seed, 'attacks'),
      heartIndex: 0,
      inputIndex: 0,
      scriptedIndex: 0,
      lastInputMs: 0,
    },
    0
  );
}

/** The state after the next event, if it happens by `end`. Same millisecond: wave, then heart, then move. */
export function step(
  chart: Chart,
  s: State,
  inputs: readonly Input[],
  end: number
): State | undefined {
  if (s.over) return undefined;
  const heart = chart.hearts[s.heartIndex];
  const input = inputs[s.inputIndex];
  // Moves can pull a countdown into the past; the wave then lands right away.
  const attackT = s.attack ? Math.max(s.attack.dueMs, s.timeMs) : Infinity;
  const heartT = heart?.timeMs ?? Infinity;
  const t = Math.min(attackT, heartT, input?.timeMs ?? Infinity);
  if (t > end) return undefined;

  let next: State;
  if (s.attack && attackT === t) next = land(chart, s, s.attack, t);
  else if (heart && heartT === t)
    next = pickUpHeart({
      ...s,
      timeMs: t,
      heart: heart.cell,
      heartMs: t,
      heartIndex: s.heartIndex + 1,
    });
  else if (input) {
    next = { ...s, timeMs: t, inputIndex: s.inputIndex + 1 };
    // Out-of-order moves are skipped; `>=` is false for NaN too.
    if (input.timeMs >= s.lastInputMs)
      next = move({ ...next, lastInputMs: input.timeMs }, input);
  } else return undefined;
  return next.dead === null ? next : { ...next, over: true };
}

/** Every event up to `untilMs`, never backwards and never past the song. */
export function advance(
  chart: Chart,
  s: State,
  inputs: readonly Input[],
  untilMs = Infinity
): State {
  const end = Math.max(s.timeMs, Math.min(untilMs, chart.durationMs));
  for (
    let next = step(chart, s, inputs, end);
    next;
    next = step(chart, s, inputs, end)
  )
    s = next;
  if (s.over) return s;
  return { ...s, timeMs: end, over: end >= chart.durationMs };
}

/** A run replayed from scratch: what the server scores. */
export function simulate(
  chart: Chart,
  seed: string,
  inputs: readonly Input[],
  untilMs = Infinity
): State {
  return advance(chart, start(chart, seed), inputs, untilMs);
}

/** A live run for a scene: the latest state and the moves so far. Each frame steps only its new events. */
export class Run {
  private s: State;
  private readonly chart: Chart;
  private readonly queue: Input[];

  constructor(chart: Chart, seed: string, inputs: readonly Input[] = []) {
    this.chart = chart;
    this.queue = [...inputs];
    this.s = start(chart, seed);
  }

  get state(): State {
    return this.s;
  }

  get inputs(): readonly Input[] {
    return this.queue;
  }

  push(input: Input): void {
    // A move before `state.timeMs` would rewrite what was already shown; the server only sees
    // `inputs`, so dropping it keeps its replay identical to the run the player watched.
    if (input.timeMs >= this.s.timeMs) this.queue.push(input);
  }

  advance(untilMs = Infinity): State {
    return (this.s = advance(this.chart, this.s, this.queue, untilMs));
  }
}

function land(chart: Chart, s: State, a: Running, t: number): State {
  const cells = a.pattern.steps[a.step] ?? [];
  const hit = s.positions.map((p) => cells.includes(p));
  const hp = s.hp.map((h, c) => (hit[c] ? h - 1 : h));
  const dead = hp.findIndex((h) => h <= 0);
  const next: State = {
    ...s,
    timeMs: t,
    hp,
    hurtMs: s.hurtMs.map((ms, c) => (hit[c] ? t : ms)),
    dead: dead >= 0 ? dead : s.dead,
    lastLanding: { timeMs: t, cells, name: a.pattern.name },
  };
  const { pattern, step } = a;
  return step + 1 < pattern.steps.length
    ? {
        ...next,
        attack: {
          pattern,
          step: step + 1,
          stepMs: pattern.gapMs,
          dueMs: t + pattern.gapMs,
        },
      }
    : startAttack(chart, next, t);
}

function pickUpHeart(s: State): State {
  const c = s.heart === null ? -1 : s.positions.indexOf(s.heart);
  if (c < 0) return s;
  return {
    ...s,
    hp: s.hp.map((h, i) => (i === c ? Math.min(CHAR_HP, h + 1) : h)),
    healMs: s.healMs.map((ms, i) => (i === c ? s.timeMs : ms)),
    heart: null,
  };
}

function move(s: State, { char, to }: Input): State {
  if (!legalMoves(s.positions, char).includes(to)) return s;
  const moved = pickUpHeart({
    ...s,
    positions: s.positions.map((p, c) => (c === char ? to : p)),
    moves: s.moves + 1,
    moveMs: s.timeMs,
    attack: s.attack && { ...s.attack, dueMs: s.attack.dueMs - MOVE_COST_MS },
  });
  if (!fullyLinked(moved.positions, moved.arrows)) return moved;
  // Arrows pair up (A→B and B→A): keep each pair once, from the lower cell.
  const beams = moved.positions.flatMap((from, c) =>
    (moved.arrows[c] ?? []).flatMap((d) => {
      const t = target(from, d);
      return t !== null && t > from ? [{ from, to: t }] : [];
    })
  );
  // Every hit rerolls the arrows, so the same link can't be farmed.
  return {
    ...moved,
    ...rollArrows(moved.arrowsRng, moved.positions),
    lastHit: { timeMs: s.timeMs, damage: LINK_DAMAGE, beams },
    score: moved.score + LINK_DAMAGE,
    arrowsMs: s.timeMs,
  };
}
