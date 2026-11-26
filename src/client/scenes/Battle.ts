import { screen, type Scene, type Touch } from '../app.ts';
import type {
  StartResponse,
  SubmitRequest,
  SubmitResponse,
} from '../../shared/api.ts';
import {
  legalMoves,
  makeChart,
  Run,
  type State,
} from '../../shared/engine/engine.ts';
import { target, type Dir } from '../../shared/engine/formations.ts';
import { encodeInputs } from '../../shared/inputs.ts';
import { trackForDay } from '../../shared/tracks.ts';
import { devScene, post, session } from '../api.ts';
import {
  music,
  musicSettled,
  playMusic,
  setMusicVolume,
  startClock,
  stopMusic,
} from '../clock.ts';
import { GridView } from '../render/view.ts';
import { CSS, FIGHTER_NAMES, progress } from '../theme.ts';
import { drawItems, label, type Item, type Label } from '../ui.ts';
import { showResults } from './Results.ts';

export type ResultsData = {
  score: number;
  result: SubmitResponse | null;
  headline: string;
};

const END_HOLD_MS = 1700; // let the final hit play out before the results screen
const FADE_MS = 900; // music fades out over the end hold
const VEIL_OUT_MS = 200;
const SWIPE_PX = 24; // a drag at least this long from a fighter moves it that way

export class Battle implements Scene {
  private view: GridView | null = null;
  private run: Run | null = null;
  /** This run's /api/start ticket, requested on activate so it's ready by the end. */
  private ticket: Promise<StartResponse | null> = Promise.resolve(null);
  private now: ((at?: number) => number) | null = null;
  private selected: number | null = null;
  private endedAt: number | null = null;
  /** The "Tap to start" cover; `items` so ui's label() can add to it. */
  private veil: { items: Item[]; goneAt: number | null } = {
    items: [],
    goneAt: null,
  };
  private prompt: Label | null = null;
  /** Where each finger's press on a fighter began, so dragging it far enough moves the fighter. */
  private presses = new Map<number, { x: number; y: number; char: number }>();

  private get seed() {
    return session.day;
  }

  // The first tap starts the run (browsers only allow audio after a gesture); later taps play.
  // Until the song has loaded, taps on the veil do nothing.
  down(t: Touch) {
    if (this.now) this.tap(t);
    else if (music.settled && this.veil.goneAt === null) this.start();
  }

  // A swipe moves the fighter the moment it passes SWIPE_PX, without waiting for the finger to lift.
  move(t: Touch) {
    this.swipe(t);
  }

  up(t: Touch) {
    this.swipe(t);
    this.presses.delete(t.id);
  }

  cancel(id: number) {
    this.presses.delete(id);
  }

  resize() {
    if (this.veil.goneAt === null) this.buildVeil(); // keep "Tap to start" centred
  }

  enter() {
    const track = trackForDay(session.day);
    const chart = makeChart(track, this.seed);
    this.run = new Run(chart, this.seed);
    this.ticket = post<StartResponse>('/api/start');
    this.now = null;
    this.selected = null;
    this.endedAt = null;
    this.presses.clear();
    this.view = new GridView(chart, track.title);
    this.view.draw(this.run.state, 0);
    this.buildVeil();
    // Dev layout checks: skip the tap and show a fighter selected.
    if (devScene === 'Battle' && location.hash === '#play') {
      this.start();
      this.selected = 1;
    }
  }

  private buildVeil() {
    const { width: W, height: H } = screen;
    const veil: Battle['veil'] = { items: [], goneAt: null };
    this.veil = veil;
    veil.items.push({
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      alpha: 0.85, // the page, mostly opaque
      paint: (c) => {
        c.fillStyle = CSS.bg;
        c.fillRect(0, 0, screen.width, screen.height);
      },
    });
    const ready = 'Tap to start';
    const prompt = label(
      veil,
      W / 2,
      H / 2 - 10,
      music.settled ? ready : 'Loading the song…',
      34
    );
    if (!music.settled)
      void musicSettled().then(() => {
        prompt.text = ready;
      });
    this.prompt = prompt;
    label(
      veil,
      W / 2,
      H / 2 + 30,
      'Tap a fighter, then a gold square. Or swipe it.',
      15,
      'ui',
      CSS.muted
    );
  }

  private start() {
    this.veil.goneAt = performance.now();
    playMusic();
    this.now = startClock();
  }

  /** Tap a fighter to select it (tap again to drop it), then tap a gold square to move it there. */
  private tap({ x, y, at, id }: Touch) {
    if (!this.now || !this.view || !this.run || this.endedAt !== null) return;
    const cell = this.view.cellAt(x, y);
    if (cell === null) return;
    const timeMs = this.moveTime(this.run, this.now, at);
    const { positions } = this.run.advance(timeMs);
    const who = positions.indexOf(cell);
    if (who >= 0) this.presses.set(id, { x, y, char: who });
    if (who >= 0) this.selected = who === this.selected ? null : who;
    else if (
      this.selected !== null &&
      legalMoves(positions, this.selected).includes(cell)
    ) {
      this.run.push({ timeMs, char: this.selected, to: cell });
    } else this.selected = null;
  }

  /** Releasing after a drag that started on a fighter moves it one square that way. */
  private swipe({ x, y, at, id }: Touch) {
    const press = this.presses.get(id);
    if (!press || !this.now || !this.run || this.endedAt !== null) return;
    const dx = x - press.x;
    const dy = y - press.y;
    if (Math.hypot(dx, dy) < SWIPE_PX) return;
    this.presses.delete(id); // one square per swipe
    // 5 right, 3 left, 7 down, 1 up (see Dir).
    const dir: Dir =
      Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 5 : 3) : dy > 0 ? 7 : 1;
    const timeMs = this.moveTime(this.run, this.now, at);
    const { positions } = this.run.advance(timeMs);
    const from = positions[press.char];
    const to = from === undefined ? null : target(from, dir);
    this.selected = press.char; // stays selected, like after a tap move
    if (to !== null && legalMoves(positions, press.char).includes(to))
      this.run.push({ timeMs, char: press.char, to });
  }

  /**
   * Whole ms (the submit encoding has no fractions), never before what the run already processed,
   * so the server's replay from scratch sees exactly the moves in the order this run did.
   */
  private moveTime(run: Run, now: (at?: number) => number, at: number): number {
    return Math.max(Math.round(now(at)), Math.ceil(run.state.timeMs));
  }

  frame(c: CanvasRenderingContext2D, wall: number) {
    this.tick();
    this.view?.paint(c);
    this.drawVeil(c, wall);
  }

  /** The prompt pulses; once the run starts the whole veil fades out. */
  private drawVeil(c: CanvasRenderingContext2D, wall: number) {
    const { items, goneAt } = this.veil;
    if (!items.length) return;
    const out = goneAt === null ? 1 : 1 - progress(wall, goneAt, VEIL_OUT_MS);
    if (out <= 0) {
      this.veil.items = [];
      return;
    }
    if (this.prompt)
      this.prompt.alpha = 0.775 + 0.225 * Math.cos((wall / 1400) * Math.PI * 2);
    c.save();
    c.globalAlpha = out;
    drawItems(c, items, wall);
    c.restore();
  }

  private tick() {
    if (!this.now || !this.view || !this.run) return;
    const t = this.now();
    // Whole ms only, so a tap's rounded time is never behind the processed state (see moveTime).
    const state = this.run.advance(Math.floor(t));
    this.view.draw(state, t, this.selected);
    if (state.over && this.endedAt === null) {
      this.endedAt = t;
      this.selected = null;
    }
    if (this.endedAt === null) return;
    setMusicVolume(Math.max(0, 1 - (t - this.endedAt) / FADE_MS));
    if (t - this.endedAt > END_HOLD_MS) {
      this.now = null;
      void this.finish(state);
    }
  }

  private async finish(state: State) {
    stopMusic();
    const headline =
      state.dead !== null
        ? `${FIGHTER_NAMES[state.dead] ?? 'A fighter'} fell`
        : 'You survived the song';
    let result: SubmitResponse | null = null;
    try {
      result = await this.submit();
    } finally {
      // Whatever the network does, the player always reaches their score.
      showResults({ score: state.score, result, headline });
    }
  }

  private async submit(): Promise<SubmitResponse | null> {
    const ticket = await this.ticket;
    const body: SubmitRequest | null = ticket && {
      day: session.day,
      sessionId: ticket.sessionId,
      inputs: encodeInputs(this.run?.inputs ?? []),
    };
    // No ticket (offline or logged out): nothing the server would accept, so skip the call.
    const result = body && (await post<SubmitResponse>('/api/submit', body));
    if (result) session.best = result.best;
    return result;
  }
}
