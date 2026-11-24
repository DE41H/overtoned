import { Actor, Color, Scene, vec, type PointerEvent } from 'excalibur';
import type { SubmitResponse } from '../../shared/api';
import {
  legalMoves,
  makeChart,
  simulate,
  type Chart,
  type Input,
  type State,
} from '../../shared/engine/engine';
import { daySeed } from '../../shared/engine/rng';
import { trackForDay } from '../../shared/tracks';
import { devScene, post, session } from '../api';
import { music, startClock } from '../clock';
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

export class Battle extends Scene {
  private view: GridView | null = null;
  private chart: Chart | null = null;
  private now: (() => number) | null = null;
  private inputs: Input[] = [];
  private selected: number | null = null;
  private endedAt: number | null = null;
  private veil: Actor[] = [];

  private get seed() {
    return daySeed(session.day);
  }

  override onInitialize() {
    // The first tap starts the run (browsers only allow audio after a gesture); later taps play.
    this.input.pointers.primary.on('down', (e: PointerEvent) =>
      this.now ? this.tap(e) : this.start()
    );
  }

  override onActivate() {
    this.clear(false);
    const { width: W, height: H } = fit(this);
    const track = trackForDay(session.day);
    const chart = makeChart(track, this.seed);
    this.chart = chart;
    this.now = null;
    this.inputs = [];
    this.selected = null;
    this.endedAt = null;
    this.view = new GridView(this, chart, track.title);
    this.view.draw(simulate(chart, this.seed, [], 0), 0);

    const shade = new Actor({
      pos: vec(W / 2, H / 2),
      width: W,
      height: H,
      color: new Color(26, 16, 48, 0.72),
    });
    this.add(shade);
    const prompt = label(this, W / 2, H / 2 - 10, 'Tap to start', 34);
    const hint = label(
      this,
      W / 2,
      H / 2 + 30,
      'Tap a fighter, then a gold square',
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
    if (!this.now || !this.view || !this.chart || this.endedAt !== null) return;
    const cell = this.view.cellAt(e.screenPos.x, e.screenPos.y);
    if (cell === null) return;
    const timeMs = this.now();
    const { positions } = simulate(this.chart, this.seed, this.inputs, timeMs);
    const who = positions.indexOf(cell);
    if (who >= 0) this.selected = who === this.selected ? null : who;
    else if (
      this.selected !== null &&
      legalMoves(positions, this.selected).includes(cell)
    ) {
      this.inputs.push({ timeMs, char: this.selected, to: cell });
    } else this.selected = null;
  }

  override onPreUpdate() {
    if (!this.now || !this.view || !this.chart) return;
    fit(this); // the run isn't rebuilt on resize, so keep the camera on the resized screen
    const t = this.now();
    const state = simulate(this.chart, this.seed, this.inputs, t);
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
    const result = await post<SubmitResponse>('/api/submit', {
      day: session.day,
      inputs: this.inputs,
    });
    if (result) session.best = result.best;
    const headline =
      state.enemyHp <= 0
        ? 'You broke the record'
        : state.dead !== null
          ? `${FIGHTER_NAMES[state.dead] ?? 'A fighter'} fell`
          : 'You lasted the whole song';
    void this.engine.goToScene<ResultsData>('Results', {
      sceneActivationData: { score: state.score, result, headline },
    });
  }
}
