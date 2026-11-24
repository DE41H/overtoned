import { Actor, Canvas, vec, type Scene } from 'excalibur';
import type { Chart, State } from '../../shared/engine/engine';
import { beatAt, levelFor } from '../../shared/engine/engine';
import type { Cell } from '../../shared/engine/links';
import { REDUCED_MOTION } from '../theme';
import { drawFighters } from './fighters';
import { BOLT_MS, cellAt, layout, type Frame, type Shake } from './frame';
import { drawHitFx } from './hitFx';
import { drawHud } from './hud';
import { drawPatternFx } from './patternFx';
import { Pen } from './pen';
import { drawRecord } from './record';
import { drawAttack, drawHints } from './stage';

/** Draws engine state. Holds no game rules: everything comes from `State`, animated from the audio clock. */
export class GridView {
  // Layers, bottom to top; all text sits above the shapes.
  private base = new Pen();
  private fighters = new Pen();
  private fx = new Pen();
  private texts = new Pen();
  private canvas: Canvas;
  private canvasSize = '';
  /** Smoothed on-screen fighter positions, so moves glide instead of jumping. */
  private shown: { x: number; y: number }[] = [];
  private lastNow = 0;
  private shaken = { hit: -Infinity, quake: -Infinity };
  private shownLevel = 1;
  private levelUpMs = -Infinity;

  constructor(
    private scene: Scene,
    private chart: Chart,
    private title = '',
    private bottomPad = 0
  ) {
    const layers = [this.base, this.fighters, this.fx, this.texts];
    this.canvas = new Canvas({
      width: 1,
      height: 1,
      cache: false,
      smoothing: true,
      // The whole screen is redrawn every frame; 3× DPR would fill 9× the pixels for little visible gain.
      quality: Math.min(2, devicePixelRatio || 1),
      draw: (c) => layers.forEach((l) => l.ops.forEach((op) => op(c))),
    });
    const actor = new Actor({ pos: vec(0, 0), anchor: vec(0, 0) });
    actor.graphics.use(this.canvas);
    scene.add(actor);
  }

  setTitle(t: string): void {
    this.title = t;
  }

  cellAt(px: number, py: number): Cell | null {
    const { width: W, height: H } = this.scene.engine.screen.resolution;
    return cellAt(layout(W, H, this.title, this.bottomPad), px, py);
  }

  draw(s: State, now: number, selected: number | null = null): void {
    const { width: W, height: H } = this.scene.engine.screen.resolution;
    if (this.canvasSize !== `${W}x${H}`) {
      this.canvasSize = `${W}x${H}`;
      this.canvas.width = W;
      this.canvas.height = H;
    }
    const L = layout(W, H, this.title, this.bottomPad);
    const beat = beatAt(this.chart, now);
    const hitT = s.lastHit?.timeMs ?? -Infinity;
    const F: Frame = {
      L,
      s,
      now,
      pulse: beat >= 0 ? (1 - (beat - Math.floor(beat))) ** 3 : 0,
      landT: hitT + BOLT_MS,
      base: this.base.clear(),
      fighters: this.fighters.clear(),
      fx: this.fx.clear(),
      texts: this.texts.clear(),
    };
    F.texts.text(this.title, L.rx, L.titleY, {
      size: L.titleFont,
      font: 'display',
      ox: 0.5,
      oy: 1,
      wrap: W - 32,
    });

    drawRecord(F);
    drawAttack(F);
    drawPatternFx(F, this.shake);
    drawHints(F, selected);
    const dt = Math.min(100, Math.max(0, now - this.lastNow));
    drawFighters(F, selected, this.shown, 1 - Math.exp(-dt / 45));
    drawHitFx(F);
    drawHud(F, this.levelBump(s, now));

    // A small camera jolt when a link lands.
    if (s.lastHit && now >= F.landT) this.shake('hit', hitT, 0.006, 180);
    this.lastNow = now;
  }

  private shake: Shake = (kind, at, frac, ms) => {
    if (this.shaken[kind] === at || REDUCED_MOTION) return;
    this.shaken[kind] = at;
    const w = this.scene.engine.screen.resolution.width;
    this.scene.camera.shake(w * frac, w * frac, ms);
  };

  /** Scale for the level label: swells for 700 ms after a level-up. */
  private levelBump(s: State, now: number): number {
    const level = levelFor(s.moves);
    if (level > this.shownLevel) this.levelUpMs = now;
    this.shownLevel = level;
    const sinceUp = now - this.levelUpMs;
    return level > 1 && sinceUp < 700 ? 1 + 0.35 * (1 - sinceUp / 700) : 1;
  }
}
