import { Actor, Color, Scene, vec, type PointerEvent } from 'excalibur';
import type {
  StartResponse,
  SubmitRequest,
  SubmitResponse,
} from '../../shared/api';
import {
  legalMoves,
  makeChart,
  Run,
  type State,
} from '../../shared/engine/engine';
import { target, type Dir } from '../../shared/engine/formations';
import { encodeInputs } from '../../shared/inputs';
import { trackForDay } from '../../shared/tracks';
import { devScene, post, session } from '../api';
import { music, musicSettled, startClock } from '../clock';
import { GridView } from '../render/view';
import { CSS, FIGHTER_NAMES } from '../theme';
import { fit, label } from '../ui';

export type ResultsData = {
  score: number;
  result: SubmitResponse | null;
  headline: string;
};

const END_HOLD_MS = 1700; // let the final hit play out before the results screen
const FADE_MS = 900; // music fades out over the end hold
const SWIPE_PX = 24; // a drag at least this long from a fighter moves it that way

export class Battle extends Scene {
  private view: GridView | null = null;
  private run: Run | null = null;
  /** This run's /api/start ticket, requested on activate so it's ready by the end. */
  private ticket: Promise<StartResponse | null> = Promise.resolve(null);
  private now: (() => number) | null = null;
  private selected: number | null = null;
  private endedAt: number | null = null;
  private veil: Actor[] = [];
  /** Where a press on a fighter began, so releasing after a drag can move it. */
  private press: { x: number; y: number; char: number } | null = null;

  private get seed() {
    return session.day;
  }

  override onInitialize() {
    // The first tap starts the run (browsers only allow audio after a gesture); later taps play.
    // Until the song has loaded, taps on the veil do nothing.
    this.input.pointers.primary.on('down', (e: PointerEvent) => {
      if (this.now) this.tap(e);
      else if (music.settled && this.veil.length) this.start();
    });
    this.input.pointers.primary.on('up', (e: PointerEvent) => this.swipe(e));
  }

  override onActivate() {
    this.clear(false);
    const { width: W, height: H } = fit(this);
    const track = trackForDay(session.day);
    const chart = makeChart(track, this.seed);
    this.run = new Run(chart, this.seed);
    this.ticket = post<StartResponse>('/api/start');
    this.now = null;
    this.selected = null;
    this.endedAt = null;
    this.view = new GridView(this, chart, track.title);
    this.view.draw(this.run.state, 0);

    const shade = new Actor({
      pos: vec(W / 2, H / 2),
      width: W,
      height: H,
      color: Color.fromHex(`${CSS.bg}d9`), // the page, mostly opaque
    });
    this.add(shade);
    const ready = 'Tap to start';
    const prompt = label(
      this,
      W / 2,
      H / 2 - 10,
      music.settled ? ready : 'Loading the song…',
      34
    );
    if (!music.settled)
      void musicSettled().then(() => {
        if (this.veil.includes(prompt)) prompt.text = ready;
      });
    const hint = label(
      this,
      W / 2,
      H / 2 + 30,
      'Tap a fighter, then a gold square. Or swipe it.',
      15,
      'ui',
      CSS.muted
    );
    prompt.actions.repeatForever((a) => a.fade(0.55, 700).fade(1, 700));
    this.veil = [shade, prompt, hint];
    // Dev layout checks: skip the tap and show a fighter selected.
    if (devScene === 'Battle' && location.hash === '#play') {
      this.start();
      this.selected = 1;
    }
  }

  private start() {
    for (const o of this.veil) {
      o.actions.clearActions();
      o.actions.fade(0, 200).die();
    }
    this.veil = [];
    if (music.sound) {
      music.sound.volume = 1;
      void music.sound.play();
    }
    this.now = startClock();
  }

  /** Tap a fighter to select it (tap again to drop it), then tap a gold square to move it there. */
  private tap(e: PointerEvent) {
    if (!this.now || !this.view || !this.run || this.endedAt !== null) return;
    const cell = this.view.cellAt(e.screenPos.x, e.screenPos.y);
    if (cell === null) return;
    const timeMs = this.moveTime(this.run, this.now);
    const { positions } = this.run.advance(timeMs);
    const who = positions.indexOf(cell);
    this.press =
      who >= 0 ? { x: e.screenPos.x, y: e.screenPos.y, char: who } : null;
    if (who >= 0) this.selected = who === this.selected ? null : who;
    else if (
      this.selected !== null &&
      legalMoves(positions, this.selected).includes(cell)
    ) {
      this.run.push({ timeMs, char: this.selected, to: cell });
    } else this.selected = null;
  }

  /** Releasing after a drag that started on a fighter moves it one square that way. */
  private swipe(e: PointerEvent) {
    const press = this.press;
    this.press = null;
    if (!press || !this.now || !this.run || this.endedAt !== null) return;
    const dx = e.screenPos.x - press.x;
    const dy = e.screenPos.y - press.y;
    if (Math.hypot(dx, dy) < SWIPE_PX) return;
    // 5 right, 3 left, 7 down, 1 up (see Dir).
    const dir: Dir =
      Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 5 : 3) : dy > 0 ? 7 : 1;
    const timeMs = this.moveTime(this.run, this.now);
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
  private moveTime(run: Run, now: () => number): number {
    return Math.max(Math.round(now()), Math.ceil(run.state.timeMs));
  }

  override onPreUpdate() {
    if (!this.now || !this.view || !this.run) return;
    fit(this); // the run isn't rebuilt on resize, so keep the camera on the resized screen
    const t = this.now();
    // Whole ms only, so a tap's rounded time is never behind the processed state (see moveTime).
    const state = this.run.advance(Math.floor(t));
    this.view.draw(state, t, this.selected);
    if (state.over && this.endedAt === null) {
      this.endedAt = t;
      this.selected = null;
    }
    if (this.endedAt === null) return;
    if (music.sound)
      music.sound.volume = Math.max(0, 1 - (t - this.endedAt) / FADE_MS);
    if (t - this.endedAt > END_HOLD_MS) {
      this.now = null;
      void this.finish(state);
    }
  }

  private async finish(state: State) {
    music.sound?.stop();
    const ticket = await this.ticket;
    const body: SubmitRequest | null = ticket && {
      day: session.day,
      sessionId: ticket.sessionId,
      inputs: encodeInputs(this.run?.inputs ?? []),
    };
    // No ticket (offline or logged out): nothing the server would accept, so skip the call.
    const result = body && (await post<SubmitResponse>('/api/submit', body));
    if (result) session.best = result.best;
    const headline =
      state.dead !== null
        ? `${FIGHTER_NAMES[state.dead] ?? 'A fighter'} fell`
        : 'You survived the song';
    void this.engine.goToScene<ResultsData>('Results', {
      sceneActivationData: { score: state.score, result, headline },
    });
  }
}
