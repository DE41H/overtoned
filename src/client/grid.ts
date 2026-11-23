import { Actor, Canvas, vec, type Scene } from 'excalibur';
import type { Chart, Landing, Running, State } from '../shared/engine/engine';
import {
  beatAt,
  CHAR_HP,
  ENEMY_HP,
  legalMoves,
  LEVEL_MOVES,
  levelFor,
} from '../shared/engine/engine';
import { target, type Cell, type Dir } from '../shared/engine/links';
import {
  COLORS,
  CSS,
  easeOut,
  FONTS,
  mix,
  progress,
  REDUCED_MOTION,
  rgba,
} from './theme';
import { wrap } from './ui';

const FINAL_MS = 600; // pattern flourishes play in a wave's last moments
const BEAM_MS = 160; // link beams draw between teammates
const BOLT_MS = 380; // then bolts fly up and land on the record
const DIR_VEC: Record<Dir, [number, number]> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

type Layout = {
  gx: number;
  gy: number;
  cell: number;
  size: number;
  rx: number;
  ry: number;
  r: number;
  hpY: number;
  hudY: number;
  titleY: number;
  titleFont: number;
  hudFont: number;
};

type Op = (c: CanvasRenderingContext2D) => void;
type TextStyle = {
  size: number;
  font: keyof typeof FONTS;
  color?: string;
  ox?: number; // origin, 0–1 across the text block
  oy?: number;
  scale?: number;
  alpha?: number;
  stroke?: number; // ink outline width
  wrap?: number; // max line width
};

/**
 * Records drawing calls (named like Phaser's Graphics, which this view was first written for) and
 * replays them onto a 2D canvas, so each layer draws in order however the calls interleave.
 */
class Pen {
  ops: Op[] = [];
  private fillCss = '#000';
  private lineCss = '#000';
  private lineW = 1;

  clear() {
    this.ops.length = 0;
    return this;
  }
  fillStyle(color: number, alpha = 1) {
    this.fillCss = rgba(color, alpha);
    return this;
  }
  lineStyle(width: number, color: number, alpha = 1) {
    this.lineW = width;
    this.lineCss = rgba(color, alpha);
    return this;
  }
  private fill(path: Op) {
    const css = this.fillCss;
    this.ops.push((c) => {
      c.fillStyle = css;
      c.beginPath();
      path(c);
      c.fill();
    });
    return this;
  }
  private stroke(path: Op) {
    const css = this.lineCss;
    const w = this.lineW;
    if (w > 0)
      this.ops.push((c) => {
        c.strokeStyle = css;
        c.lineWidth = w;
        c.beginPath();
        path(c);
        c.stroke();
      });
    return this;
  }
  fillRoundedRect(x: number, y: number, w: number, h: number, r: number) {
    return this.fill((c) => c.roundRect(x, y, w, h, r));
  }
  strokeRoundedRect(x: number, y: number, w: number, h: number, r: number) {
    return this.stroke((c) => c.roundRect(x, y, w, h, r));
  }
  fillCircle(x: number, y: number, r: number) {
    return this.fill((c) => c.arc(x, y, Math.max(0, r), 0, Math.PI * 2));
  }
  strokeCircle(x: number, y: number, r: number) {
    return this.stroke((c) => c.arc(x, y, Math.max(0, r), 0, Math.PI * 2));
  }
  strokeArc(x: number, y: number, r: number, from: number, to: number) {
    return this.stroke((c) => c.arc(x, y, r, from, to));
  }
  lineBetween(x1: number, y1: number, x2: number, y2: number) {
    return this.stroke((c) => {
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
    });
  }
  strokePoints(points: [number, number][]) {
    return this.stroke((c) => points.forEach(([x, y]) => c.lineTo(x, y)));
  }
  fillTriangle(...p: [number, number, number, number, number, number]) {
    return this.fill((c) => {
      c.moveTo(p[0], p[1]);
      c.lineTo(p[2], p[3]);
      c.lineTo(p[4], p[5]);
      c.closePath();
    });
  }
  text(str: string, x: number, y: number, st: TextStyle) {
    if (!str) return this;
    this.ops.push((c) => {
      c.save();
      c.globalAlpha = st.alpha ?? 1;
      c.translate(x, y);
      c.scale(st.scale ?? 1, st.scale ?? 1);
      c.font = `${st.font === 'display' ? 'italic ' : ''}bold ${st.size}px ${FONTS[st.font]}`;
      const ox = st.ox ?? 0;
      c.textAlign = ox === 0 ? 'left' : ox === 1 ? 'right' : 'center';
      c.textBaseline = 'middle';
      c.lineJoin = 'round';
      const lines = st.wrap ? wrap(c, str, st.wrap) : [str];
      const lh = st.size * 1.25;
      const top = -(st.oy ?? 0) * lh * lines.length;
      lines.forEach((line, i) => {
        const ly = top + (i + 0.5) * lh;
        if (st.stroke) {
          c.lineWidth = st.stroke;
          c.strokeStyle = '#1a1030';
          c.strokeText(line, 0, ly);
        }
        c.fillStyle = st.color ?? CSS.paper;
        c.fillText(line, 0, ly);
      });
      c.restore();
    });
    return this;
  }
}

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
  private shookFor = -Infinity;
  private quakeFor = -Infinity;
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
      quality: Math.min(3, devicePixelRatio || 1),
      draw: (c) => layers.forEach((l) => l.ops.forEach((op) => op(c))),
    });
    const actor = new Actor({ pos: vec(0, 0), anchor: vec(0, 0) });
    actor.graphics.use(this.canvas);
    scene.add(actor);
  }

  /**
   * One vertical stack, centred: caption (two lines reserved so it never jumps), record, HP row,
   * grid, HUD. Every piece scales from the space left over, so nothing overlaps on small phones.
   */
  private layout(): Layout {
    const { width: W, height: H } = this.scene.engine.screen.resolution;
    const M = 16;
    const titleFont = W < 360 || H < 640 ? 18 : 21;
    const titleH = this.title ? Math.ceil(titleFont * 1.3 * 2) : 0;
    const r = Math.max(24, Math.min(W * 0.14, H * 0.085, 80));
    const hpH = 44; // bar, then the attack name and hp count, then room above the grid frame
    const hudH = 60; // level line, then damage and level
    const fixed = 2 * M + titleH + r * 2.25 + 18 + hpH + hudH + this.bottomPad;
    const size = Math.max(150, Math.min(W - 2 * M - 16, H - fixed, 480));
    const y0 = Math.max(0, (H - fixed - size) / 2);
    const titleY = y0 + M + titleH;
    const ry = titleY + 6 + r * 1.25;
    const hpY = ry + r + 12;
    const gy = hpY + hpH;
    return {
      gx: (W - size) / 2,
      gy,
      cell: size / 3,
      size,
      rx: W / 2,
      ry,
      r,
      hpY,
      hudY: gy + size + 44,
      titleY,
      titleFont,
      hudFont: Math.round(Math.max(18, Math.min(size * 0.07, 28))),
    };
  }

  setTitle(t: string): void {
    this.title = t;
  }

  cellAt(px: number, py: number): Cell | null {
    const { gx, gy, cell } = this.layout();
    const c = Math.floor((px - gx) / cell);
    const r = Math.floor((py - gy) / cell);
    return r < 0 || r > 2 || c < 0 || c > 2 ? null : r * 3 + c;
  }

  draw(s: State, now: number, selected: number | null = null): void {
    const L = this.layout();
    const { gx, gy, cell } = L;
    const center = (i: Cell) => ({
      x: gx + (i % 3) * cell + cell / 2,
      y: gy + Math.floor(i / 3) * cell + cell / 2,
    });
    const beat = beatAt(this.chart, now);
    const pulse = beat >= 0 ? (1 - (beat - Math.floor(beat))) ** 3 : 0; // 1 on the beat, decaying to 0
    const hit = s.lastHit;
    const hitT = hit?.timeMs ?? -Infinity;
    const landT = hitT + BOLT_MS;

    const { width: W, height: H } = this.scene.engine.screen.resolution;
    if (this.canvasSize !== `${W}x${H}`) {
      this.canvasSize = `${W}x${H}`;
      this.canvas.width = W;
      this.canvas.height = H;
    }
    const b = this.base.clear();
    const f = this.fighters.clear();
    const fx = this.fx.clear();
    const tx = this.texts.clear();
    tx.text(this.title, L.rx, L.titleY, {
      size: L.titleFont,
      font: 'display',
      ox: 0.5,
      oy: 1,
      wrap: W - 32,
    });

    this.drawRecord(b, L, s, now, pulse, landT);

    // Stage: the grid frame breathes with the beat.
    b.lineStyle(2, COLORS.gold, 0.12 + 0.3 * pulse).strokeRoundedRect(
      gx - 8,
      gy - 8,
      L.size + 16,
      L.size + 16,
      18
    );
    for (let i = 0; i < 9; i++) {
      const { x, y } = center(i);
      b.fillStyle(COLORS.velvet).fillRoundedRect(
        x - cell / 2 + 4,
        y - cell / 2 + 4,
        cell - 8,
        cell - 8,
        12
      );
      b.lineStyle(1, COLORS.velvetLine, 1).strokeRoundedRect(
        x - cell / 2 + 4,
        y - cell / 2 + 4,
        cell - 8,
        cell - 8,
        12
      );
    }

    // The running attack: red hatching that thickens as its countdown runs out, a frame closing in
    // and the seconds left. The wave after it shows as a faint outline so players can plan.
    const run = s.over ? null : s.attack;
    const counts = new Array<number>(9).fill(0);
    const jolt = 1 - progress(now, s.moveMs, 260); // the countdown flinches when a move speeds it up
    if (run) {
      const left = Math.max(0, run.dueMs - now);
      const frac = Math.min(1, left / run.stepMs);
      for (const c of run.pattern.steps[run.step] ?? []) {
        const { x, y } = center(c);
        this.hatch(
          b,
          x - cell / 2 + 4,
          y - cell / 2 + 4,
          cell - 8,
          0.22 + 0.6 * (1 - frac)
        );
        const s2 = (cell - 8) * (1 + 0.16 * frac); // stays inside its neighbours' gutters
        b.lineStyle(3 + 3 * jolt, COLORS.alarm, 0.5 + 0.5 * (1 - frac));
        b.strokeRoundedRect(x - s2 / 2, y - s2 / 2, s2, s2, 14);
        counts[c] = Math.ceil(left / 1000);
      }
      for (const c of run.pattern.steps[run.step + 1] ?? []) {
        const { x, y } = center(c);
        b.lineStyle(2, COLORS.alarm, 0.35).strokeRoundedRect(
          x - cell / 2 + 12,
          y - cell / 2 + 12,
          cell - 24,
          cell - 24,
          10
        );
      }
    }
    const landing = s.lastLanding;
    const since = landing ? now - landing.timeMs : Infinity;
    if (landing && since < 380) {
      const p = since / 380;
      for (const c of landing.cells) {
        const { x, y } = center(c);
        fx.fillStyle(COLORS.alarm, 0.75 * (1 - p)).fillRoundedRect(
          x - cell / 2 + 4,
          y - cell / 2 + 4,
          cell - 8,
          cell - 8,
          12
        );
        fx.lineStyle(4 * (1 - p), COLORS.alarm, 1 - p).strokeCircle(
          x,
          y,
          cell * (0.3 + 0.22 * easeOut(p)) // stays inside its own cell
        );
      }
    }
    this.patternFx(b, fx, L, run, landing, now, center);
    const waves = run?.pattern.steps.length ?? 0;
    const incoming = run
      ? `${run.pattern.name}${waves > 1 ? `  ${run.step + 1}/${waves}` : ''}`
      : '';
    tx.text(incoming, gx, L.hpY + 12, {
      size: 17,
      font: 'display',
      color: CSS.alarm,
      alpha: 0.7 + 0.3 * pulse,
    });
    counts.forEach((n, i) => {
      if (n <= 0) return;
      const { x, y } = center(i);
      tx.text(String(n), x - cell * 0.31, y - cell * 0.31, {
        size: 24,
        font: 'display',
        ox: 0.5,
        oy: 0.5,
        stroke: 5,
        scale: 1 + 0.4 * jolt,
        alpha: 0.95,
      });
    });

    // Where the selected fighter can go: gold corner brackets.
    const moves =
      selected === null || s.over ? [] : legalMoves(s.positions, selected);
    for (const m of moves) {
      const { x, y } = center(m);
      const inset = cell * 0.14 - 3 * pulse;
      const half = cell / 2 - inset;
      const arm = cell * 0.16;
      b.fillStyle(COLORS.gold, 0.08).fillRoundedRect(
        x - half,
        y - half,
        half * 2,
        half * 2,
        8
      );
      b.lineStyle(3, COLORS.gold, 0.9);
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ] as const) {
        b.lineBetween(
          x + sx * half,
          y + sy * half,
          x + sx * (half - arm),
          y + sy * half
        );
        b.lineBetween(
          x + sx * half,
          y + sy * half,
          x + sx * half,
          y + sy * (half - arm)
        );
      }
    }

    // Heart pickup: pops in, then bobs gently.
    if (s.heart !== null) {
      const { x, y } = center(s.heart);
      const p = progress(now, s.heartMs, 320);
      const scale = p < 1 ? easeOut(p) * (1 + 0.25 * Math.sin(p * Math.PI)) : 1;
      this.heart(b, x, y + Math.sin(now / 320) * 4, cell * 0.2 * scale);
    }

    this.drawFighters(f, fx, s, now, selected, center, landT);
    this.drawHitFx(fx, L, s, now, center);
    this.drawHud(b, L, s, now);

    // A small camera jolt when a link lands.
    if (hit && now >= landT && this.shookFor !== hitT && !REDUCED_MOTION) {
      this.shookFor = hitT;
      this.scene.camera.shake(W * 0.006, W * 0.006, 180);
    }
    this.lastNow = now;
  }

  /** The opponent: a record that spins with the song, pulses on the beat and flinches when hit. */
  private drawRecord(
    g: Pen,
    L: Layout,
    s: State,
    now: number,
    pulse: number,
    landT: number
  ) {
    const hitP = progress(now, landT, 420);
    const hurt = now >= landT && hitP < 1;
    const shake =
      hurt && !REDUCED_MOTION ? Math.sin(hitP * 50) * (1 - hitP) * 8 : 0;
    const x = L.rx + shake;
    const y = L.ry;
    const r = L.r * (1 + 0.035 * pulse) * (hurt ? 1 - 0.06 * (1 - hitP) : 1);
    const spin = (Math.max(0, now) / 1000) * Math.PI * 1.1;
    const beaten = s.enemyHp <= 0;

    g.fillStyle(COLORS.gold, 0.06 + 0.1 * pulse).fillCircle(x, y, r * 1.25); // halo
    g.fillStyle(0x140b26).fillCircle(x, y, r);
    for (let k = 0.5; k < 0.97; k += 0.07)
      g.lineStyle(1, COLORS.velvetLine, 0.9).strokeCircle(x, y, r * k);
    // Light catching the grooves stays put while the disc turns underneath.
    g.lineStyle(3, COLORS.paper, 0.12);
    g.strokeArc(x, y, r * 0.8, -2.4, -1.7);
    g.strokeArc(x, y, r * 0.8, 0.74, 1.44);
    // A bright scratch on the grooves shows the spin; the label's face stays upright.
    g.lineStyle(3, COLORS.gold, 0.7);
    g.strokeArc(x, y, r * 0.66, spin, spin + 0.5);
    const lr = r * 0.42;
    g.fillStyle(beaten ? COLORS.ash : COLORS.gold).fillCircle(x, y, lr);
    g.fillStyle(COLORS.ink);
    const ey = y - lr * 0.12;
    const ex = lr * 0.32;
    if (hurt || beaten) {
      g.lineStyle(3, COLORS.ink).lineBetween(
        x - ex - 5,
        ey - 2,
        x - ex + 5,
        ey + 2
      );
      g.lineBetween(x + ex + 5, ey - 2, x + ex - 5, ey + 2);
    } else {
      g.fillCircle(x - ex, ey, lr * 0.11).fillCircle(x + ex, ey, lr * 0.11);
    }
    // Mouth: a flat line, or a gasp when hit.
    if (hurt) g.fillCircle(x, y + lr * 0.34, lr * 0.15);
    else g.fillRoundedRect(x - lr * 0.2, y + lr * 0.3, lr * 0.4, lr * 0.09, 2);
    if (hurt && !REDUCED_MOTION)
      g.fillStyle(COLORS.paper, 0.6 * (1 - hitP)).fillCircle(x, y, r);

    // HP bar, with a pale ghost of the latest damage draining away.
    const w = L.size;
    const bx = L.gx;
    const frac = s.enemyHp / ENEMY_HP;
    const ghost =
      s.lastHit && now >= landT
        ? (s.lastHit.damage / ENEMY_HP) *
          (1 - easeOut(progress(now, landT, 600)))
        : 0;
    const shownFrac =
      now < landT && s.lastHit ? frac + s.lastHit.damage / ENEMY_HP : frac;
    g.fillStyle(COLORS.velvet).fillRoundedRect(bx, L.hpY, w, 8, 4);
    g.fillStyle(COLORS.paper, 0.7).fillRoundedRect(
      bx,
      L.hpY,
      Math.min(1, frac + ghost) * w,
      8,
      4
    );
    g.fillStyle(COLORS.gold).fillRoundedRect(
      bx,
      L.hpY,
      Math.max(0.0001, Math.min(1, shownFrac)) * w,
      8,
      4
    );
    this.texts.text(
      `${Math.min(ENEMY_HP, Math.round(shownFrac * ENEMY_HP))} / ${ENEMY_HP}`,
      bx + w,
      L.hpY + 12,
      { size: 13, font: 'ui', color: CSS.muted, ox: 1 }
    );
  }

  private drawFighters(
    f: Pen,
    fx: Pen,
    s: State,
    now: number,
    selected: number | null,
    center: (c: Cell) => { x: number; y: number },
    landT: number
  ) {
    const { cell } = this.layout();
    const dt = Math.min(100, Math.max(0, now - this.lastNow));
    const glide = 1 - Math.exp(-dt / 45);
    const arrowsP = progress(now, s.arrowsMs + BOLT_MS, 280);

    s.positions.forEach((p, c) => {
      const goal = center(p);
      const cur = (this.shown[c] ??= { ...goal });
      cur.x += (goal.x - cur.x) * glide;
      cur.y += (goal.y - cur.y) * glide;
      if (Math.abs(goal.x - cur.x) + Math.abs(goal.y - cur.y) > cell * 2)
        Object.assign(cur, goal); // resized

      const hp = s.hp[c] ?? 0;
      const hurtP = progress(now, s.hurtMs[c] ?? -Infinity, 360);
      const healP = progress(now, s.healMs[c] ?? -Infinity, 500);
      const dead = s.dead === c;
      const lift = selected === c && !s.over ? 1 : 0;
      const shake =
        hurtP < 1 && !REDUCED_MOTION
          ? Math.sin(hurtP * 44) * (1 - hurtP) * 7
          : 0;
      const size = cell * 0.74 * (1 + 0.06 * lift);
      const x = cur.x + shake;
      const y = cur.y - 4 * lift;
      const half = size / 2;
      const color = COLORS.fighters[c] ?? COLORS.paper;
      const body = mix(COLORS.ash, color, hp / CHAR_HP); // greyer with every hit; fully grey = gone

      f.fillStyle(0x000000, 0.35).fillRoundedRect(
        x - half + 3,
        y - half + 6 + 4 * lift,
        size,
        size,
        size * 0.2
      ); // shadow
      f.fillStyle(body).fillRoundedRect(
        x - half,
        y - half,
        size,
        size,
        size * 0.2
      );
      f.fillStyle(mix(body, COLORS.ink, 0.35)).fillRoundedRect(
        x - half + 6,
        y - half + 6,
        size - 12,
        size - 12,
        size * 0.14
      );
      f.fillStyle(body).fillRoundedRect(
        x - half + 9,
        y - half + 9,
        size - 18,
        size - 18,
        size * 0.12
      );
      f.lineStyle(
        3,
        lift ? COLORS.gold : COLORS.paper,
        lift ? 1 : 0.85
      ).strokeRoundedRect(x - half, y - half, size, size, size * 0.2);

      // Face: winces when hit, crosses out when gone.
      const ink = COLORS.ink;
      const ex = size * 0.16;
      const ey = y - size * 0.04;
      if (dead) {
        f.lineStyle(3, ink);
        for (const sx of [-1, 1]) {
          f.lineBetween(x + sx * ex - 5, ey - 5, x + sx * ex + 5, ey + 5);
          f.lineBetween(x + sx * ex - 5, ey + 5, x + sx * ex + 5, ey - 5);
        }
      } else if (hurtP < 1) {
        f.lineStyle(3, ink)
          .lineBetween(x - ex - 5, ey, x - ex + 5, ey)
          .lineBetween(x + ex - 5, ey, x + ex + 5, ey);
      } else {
        f.fillStyle(ink)
          .fillCircle(x - ex, ey, size * 0.055)
          .fillCircle(x + ex, ey, size * 0.055);
      }
      f.fillStyle(ink).fillRoundedRect(
        x - size * 0.09,
        y + size * 0.14,
        size * 0.18,
        size * 0.05,
        2
      );

      // Arrow highlights on the frame: a glowing bar along the edge and a notch pointing out.
      if (!dead) {
        for (const d of s.arrows[c] ?? []) {
          const [dx, dy] = DIR_VEC[d];
          const t = target(p, d);
          const live = t !== null && s.positions.includes(t);
          const k = easeOut(arrowsP);
          const len = size * 0.42 * k;
          const ax = x + dx * half;
          const ay = y + dy * half;
          const hue = live ? COLORS.gold : COLORS.paper;
          f.lineStyle(9, hue, 0.25).lineBetween(
            ax - (dy * len) / 2,
            ay - (dx * len) / 2,
            ax + (dy * len) / 2,
            ay + (dx * len) / 2
          );
          f.lineStyle(4, hue, 1).lineBetween(
            ax - (dy * len) / 2,
            ay - (dx * len) / 2,
            ax + (dy * len) / 2,
            ay + (dx * len) / 2
          );
          const tip = size * 0.13 * k;
          f.fillStyle(hue).fillTriangle(
            ax + dx * tip,
            ay + dy * tip,
            ax - dy * tip * 0.8,
            ay - dx * tip * 0.8,
            ax + dy * tip * 0.8,
            ay + dx * tip * 0.8
          );
        }
      }

      if (hurtP < 1)
        fx.fillStyle(COLORS.alarm, 0.55 * (1 - hurtP)).fillRoundedRect(
          x - half,
          y - half,
          size,
          size,
          size * 0.2
        );
      if (healP < 1)
        fx.lineStyle(4 * (1 - healP), COLORS.heart, 1 - healP).strokeCircle(
          x,
          y,
          size * (0.5 + 0.5 * easeOut(healP))
        );
      if (
        now >= landT &&
        progress(now, landT, 300) < 1 &&
        s.lastHit?.beams.some((bm) => bm.from === p)
      ) {
        fx.lineStyle(
          3,
          COLORS.gold,
          1 - progress(now, landT, 300)
        ).strokeRoundedRect(
          x - half - 4,
          y - half - 4,
          size + 8,
          size + 8,
          size * 0.22
        );
      }
    });
  }

  /** Link attack: beams between teammates, bolts flying to the record, a damage pop and a burst. */
  private drawHitFx(
    fx: Pen,
    L: Layout,
    s: State,
    now: number,
    center: (c: Cell) => { x: number; y: number }
  ) {
    const hit = s.lastHit;
    if (!hit || now - hit.timeMs > 1400) return;
    const t = now - hit.timeMs;
    const beamP = Math.min(1, t / BEAM_MS);
    const fade = 1 - progress(now, hit.timeMs + BEAM_MS, 420);
    hit.beams.forEach((bm, i) => {
      const a = center(bm.from);
      const z = center(bm.to);
      const ex = a.x + (z.x - a.x) * easeOut(beamP);
      const ey = a.y + (z.y - a.y) * easeOut(beamP);
      fx.lineStyle(14, COLORS.gold, 0.25 * fade).lineBetween(a.x, a.y, ex, ey);
      fx.lineStyle(5, COLORS.paper, fade).lineBetween(a.x, a.y, ex, ey);
      // Bolt from the middle of the beam up into the record, with a short trail.
      const bt = (t - BEAM_MS * 0.6 - i * 30) / (BOLT_MS - BEAM_MS * 0.6);
      if (bt > 0 && bt < 1) {
        const mx = (a.x + z.x) / 2;
        const my = (a.y + z.y) / 2;
        const e = bt * bt;
        const bx = mx + (L.rx - mx) * e;
        const by = my + (L.ry - my) * e - Math.sin(bt * Math.PI) * L.cell * 0.4;
        fx.fillStyle(COLORS.gold, 0.35).fillCircle(bx, by, 14);
        fx.fillStyle(COLORS.paper).fillCircle(bx, by, 6);
      }
    });

    const landP = progress(now, hit.timeMs + BOLT_MS, 520);
    if (now >= hit.timeMs + BOLT_MS && landP < 1) {
      for (let k = 0; k < 12; k++) {
        const ang = (k / 12) * Math.PI * 2 + hit.timeMs;
        const d = L.r * (0.9 + 0.8 * easeOut(landP));
        fx.fillStyle(k % 2 ? COLORS.gold : COLORS.paper, 1 - landP).fillCircle(
          L.rx + Math.cos(ang) * d,
          L.ry + Math.sin(ang) * d,
          5 * (1 - landP) + 1
        );
      }
    }
    const popP = progress(now, hit.timeMs + BOLT_MS, 900);
    const shown = now >= hit.timeMs + BOLT_MS && popP < 1;
    const overshoot = popP < 0.2 ? 0.6 + 2 * popP : 1;
    if (shown)
      this.texts.text(
        `−${hit.damage}`,
        L.rx + L.r * 1.25,
        L.ry - L.r * 0.4 - 30 * easeOut(popP),
        {
          size: 44,
          font: 'display',
          color: CSS.gold,
          ox: 0.5,
          oy: 0.5,
          stroke: 6,
          scale: overshoot,
          alpha: 1 - popP ** 3,
        }
      );
  }

  /** Damage dealt on the left, attack level on the right, and a line filling toward the next level. */
  private drawHud(g: Pen, L: Layout, s: State, now: number) {
    const level = levelFor(s.moves);
    if (level > this.shownLevel) this.levelUpMs = now;
    this.shownLevel = level;
    const from = LEVEL_MOVES[level - 1] ?? 0;
    const to = LEVEL_MOVES[level];
    const levelP = to === undefined ? 1 : (s.moves - from) / (to - from);
    const sinceUp = now - this.levelUpMs;
    const bump =
      level > 1 && sinceUp < 700 ? 1 + 0.35 * (1 - sinceUp / 700) : 1;
    const y = L.gy + L.size + 16;
    g.fillStyle(COLORS.velvet).fillRoundedRect(L.gx, y, L.size, 4, 2);
    if (levelP > 0)
      g.fillStyle(COLORS.gold, 0.8).fillRoundedRect(
        L.gx,
        y,
        Math.max(4, L.size * levelP),
        4,
        2
      );
    this.texts.text(`${s.score} dmg`, L.gx, L.hudY, {
      size: L.hudFont,
      font: 'display',
      oy: 0.5,
    });
    this.texts.text(`Level ${level}`, L.gx + L.size, L.hudY, {
      size: L.hudFont,
      font: 'display',
      color: bump > 1 ? CSS.gold : CSS.paper,
      ox: 1,
      oy: 0.5,
      scale: bump,
    });
  }

  /** Extra flavour for some attack patterns, on top of the shared hatching and impact flash. */
  private patternFx(
    b: Pen,
    fx: Pen,
    L: Layout,
    run: Running | null,
    landing: Landing | null,
    now: number,
    center: (c: Cell) => { x: number; y: number }
  ) {
    const { cell } = L;
    // Earthquakes and landslides rumble the stage as each wave lands, and leave cracks behind.
    const since = landing ? now - landing.timeMs : Infinity;
    if (
      landing &&
      (landing.name === 'Earthquake' || landing.name === 'Landslide') &&
      since < 600
    ) {
      if (this.quakeFor !== landing.timeMs && !REDUCED_MOTION) {
        this.quakeFor = landing.timeMs;
        const w = this.scene.engine.screen.resolution.width;
        this.scene.camera.shake(w * 0.007, w * 0.007, 220);
      }
      const p = since / 600;
      fx.lineStyle(3, COLORS.ink, 0.9 * (1 - p));
      for (const c of landing.cells) {
        const { x, y } = center(c);
        const h = cell * 0.36;
        const crack: [number, number][] = [[x - h, y - h * 0.2]];
        for (let k = 1; k <= 4; k++)
          crack.push([x - h + (k * h) / 2, y + (k % 2 ? h * 0.25 : -h * 0.2)]);
        fx.strokePoints(crack);
      }
    }
    if (!run) return;
    const left = run.dueMs - now;
    const name = run.pattern.name;
    const cells = run.pattern.steps[run.step] ?? [];
    const p = 1 - Math.max(0, left) / FINAL_MS;
    // Rain: a drop falls into each target cell just before it lands.
    if (name === 'Rain' && left <= FINAL_MS) {
      for (const c of cells) {
        const { x, y } = center(c);
        const dy = y - cell * 0.5 + cell * 0.5 * p * p;
        b.fillStyle(COLORS.alarm, 0.35 + 0.65 * p).fillTriangle(
          x - cell * 0.07,
          dy,
          x + cell * 0.07,
          dy,
          x,
          dy - cell * 0.2
        );
        b.fillCircle(x, dy, cell * 0.07);
      }
    }
    // Ripple and Implode: a ring travels across the grid toward the wave.
    if ((name === 'Ripple' || name === 'Implode') && left <= FINAL_MS) {
      const { x, y } = center(4);
      const k = name === 'Ripple' ? p : 1 - p;
      b.lineStyle(3, COLORS.alarm, 0.5 * p).strokeCircle(
        x,
        y,
        cell * (0.2 + 1.4 * k)
      );
    }
    // Spin: arcs circle the stage for the whole attack.
    if (name === 'Spin') {
      const { x, y } = center(4);
      const a0 = (now / 400) % (Math.PI * 2);
      b.lineStyle(3, COLORS.alarm, 0.35);
      for (let k = 0; k < 4; k++)
        b.strokeArc(
          x,
          y,
          L.size * 0.56,
          a0 + (k * Math.PI) / 2,
          a0 + (k * Math.PI) / 2 + 0.5
        );
    }
  }

  private hatch(g: Pen, x: number, y: number, c: number, alpha: number) {
    g.fillStyle(COLORS.alarm, alpha * 0.35).fillRoundedRect(x, y, c, c, 12);
    g.lineStyle(4, COLORS.alarm, alpha);
    for (let d = -c + 10; d < c; d += 16) {
      g.lineBetween(
        x + Math.max(0, d),
        y + Math.max(0, -d),
        x + Math.min(c, c + d),
        y + Math.min(c, c - d)
      );
    }
  }

  private heart(g: Pen, x: number, y: number, r: number) {
    g.fillStyle(COLORS.heart, 0.25).fillCircle(x, y, r * 2.2);
    g.fillStyle(COLORS.heart);
    g.fillCircle(x - r * 0.55, y - r * 0.3, r * 0.62).fillCircle(
      x + r * 0.55,
      y - r * 0.3,
      r * 0.62
    );
    g.fillTriangle(
      x - r * 1.15,
      y - r * 0.1,
      x + r * 1.15,
      y - r * 0.1,
      x,
      y + r * 1.2
    );
    g.fillStyle(COLORS.paper, 0.85).fillCircle(
      x - r * 0.6,
      y - r * 0.5,
      r * 0.18
    );
  }
}
