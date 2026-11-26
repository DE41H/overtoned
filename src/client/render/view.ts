import { screen, shake } from '../app.ts';
import type { Chart, State } from '../../shared/engine/engine.ts';
import { beatAt, type Attack } from '../../shared/engine/engine.ts';
import type { Cell } from '../../shared/engine/formations.ts';
import { drawFighters } from './fighters.ts';
import { BOLT_MS, cellAt, layout, type Frame, type Shake } from './frame.ts';
import { drawHitFx } from './hitFx.ts';
import { drawHud } from './hud.ts';
import { drawPatternFx } from './patternFx.ts';
import { Pen } from './pen.ts';
import { drawRecord } from './record.ts';
import { drawAttack, drawHints } from './stage.ts';
import { drawVolley } from './volley.ts';

/** Draws engine state. Holds no game rules: everything comes from `State`, animated from the audio clock. */
export class GridView {
  // Layers, bottom to top; all text sits above the shapes.
  private base = new Pen();
  private fighters = new Pen();
  private fx = new Pen();
  private texts = new Pen();
  /** Smoothed on-screen fighter positions, so moves glide instead of jumping. */
  private shown: { x: number; y: number }[] = [];
  private lastNow = 0;
  private shaken = { hit: -Infinity, quake: -Infinity };
  private shownAttack: Attack | null = null;
  private nameMs = -Infinity;

  private chart: Chart;
  private title: string;
  private bottomPad: number;

  constructor(chart: Chart, title = '', bottomPad = 0) {
    this.chart = chart;
    this.title = title;
    this.bottomPad = bottomPad;
  }

  /** Draws what the last draw() recorded. */
  paint(c: CanvasRenderingContext2D): void {
    c.save();
    for (const l of [this.base, this.fighters, this.fx, this.texts])
      l.replay(c);
    c.restore();
  }

  setTitle(t: string): void {
    this.title = t;
  }

  cellAt(px: number, py: number): Cell | null {
    const { width: W, height: H } = screen;
    return cellAt(layout(W, H, this.title, this.bottomPad), px, py);
  }

  draw(s: State, now: number, selected: number | null = null): void {
    const { width: W, height: H } = screen;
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
    drawVolley(F);
    drawPatternFx(F, this.shake);
    drawHints(F, selected);
    const dt = Math.min(100, Math.max(0, now - this.lastNow));
    drawFighters(F, selected, this.shown, 1 - Math.exp(-dt / 45));
    drawHitFx(F);
    drawHud(F, this.nameSince(s, now));

    // A small camera jolt when a link lands.
    if (s.lastHit && now >= F.landT) this.shake('hit', hitT, 0.006, 180);
    this.lastNow = now;
  }

  private shake: Shake = (kind, at, frac, ms) => {
    if (this.shaken[kind] === at) return;
    this.shaken[kind] = at;
    shake(screen.width * frac, ms);
  };

  /** When the running attack's name first showed, so the HUD can slide it in. */
  private nameSince(s: State, now: number): number {
    const p = s.attack?.pattern ?? null;
    if (p !== this.shownAttack) this.nameMs = now;
    this.shownAttack = p;
    return this.nameMs;
  }
}
