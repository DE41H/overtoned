import {
  invalidate,
  isCurrent,
  screen,
  type Scene,
  type Touch,
} from './app.ts';
import { sketchRect } from './render/sketch.ts';
import {
  COLORS,
  CSS,
  easeOut,
  FONTS,
  progress,
  REDUCED_MOTION,
  rgba,
} from './theme.ts';

/**
 * Something laid out once and drawn every frame, centred on (x, y): a label, a button, a picture.
 * `shownAt` drives the drift-in, `pressedAt` a button's squash.
 */
export type Item = {
  x: number;
  y: number;
  w: number;
  h: number;
  alpha: number;
  paint: (c: CanvasRenderingContext2D, now: number) => void;
  click?: () => void;
  shownAt?: number;
  pressedAt?: number;
};

export type Label = Item & { text: string };

/** Anything that holds items: a screen, or the battle's start veil. */
export type Layer = { items: Item[] };

const PRESS_MS = 70; // squash in, then out, then the click fires
const SHOW_MS = 340; // the drift-in
const SLOP_PX = 10; // fingers land a little off; buttons forgive it

export function drawItems(
  c: CanvasRenderingContext2D,
  items: Item[],
  now: number
) {
  // No copy: a click that changes screens replaces the items array instead of editing this one.
  for (const it of items) {
    let alpha = it.alpha;
    let dy = 0;
    if (it.shownAt !== undefined) {
      alpha *= progress(now, it.shownAt, 260);
      dy = 14 * (1 - easeOut(progress(now, it.shownAt, SHOW_MS)));
    }
    let scale = 1;
    if (it.pressedAt !== undefined) {
      const p = now - it.pressedAt;
      scale = 1 - 0.07 * Math.max(0, 1 - Math.abs(p - PRESS_MS) / PRESS_MS);
      if (p >= PRESS_MS * 2 && it.click) {
        const click = it.click;
        it.click = undefined; // once only, like the old busy flag
        click();
      }
    }
    if (alpha <= 0) continue;
    c.save();
    c.globalAlpha *= Math.min(1, alpha);
    c.translate(it.x, it.y + dy);
    if (scale !== 1) c.scale(scale, scale);
    it.paint(c, now);
    c.restore();
  }
}

/** True once none of the items is mid-animation, so redrawing them would change nothing. */
export function settled(items: Item[], now: number): boolean {
  return items.every(
    (it) =>
      (it.shownAt === undefined || now - it.shownAt > SHOW_MS) &&
      (it.pressedAt === undefined ||
        (!it.click && now - it.pressedAt > PRESS_MS * 2))
  );
}

/** Presses the button under the touch: the nearest one, if the slop makes two overlap. */
export function pressAt(items: Item[], t: Touch) {
  let best: Item | null = null;
  let bestD = Infinity;
  for (const it of items) {
    if (!it.click || it.pressedAt !== undefined) continue;
    const dx = Math.abs(t.x - it.x);
    const dy = Math.abs(t.y - it.y);
    if (dx > it.w / 2 + SLOP_PX || dy > it.h / 2 + SLOP_PX) continue;
    const d = Math.max(dx - it.w / 2, dy - it.h / 2);
    if (d < bestD) [best, bestD] = [it, d];
  }
  if (best) best.pressedAt = t.at;
}

const measurer = document.createElement('canvas').getContext('2d');

/** Greedy word wrap; honours explicit newlines. */
export function wrap(
  c: CanvasRenderingContext2D,
  str: string,
  max: number
): string[] {
  const out: string[] = [];
  for (const para of str.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && c.measureText(next).width > max) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

export function label(
  layer: Layer,
  x: number,
  y: number,
  text: string,
  size = 28,
  font: 'display' | 'ui' = 'display',
  color: string = CSS.paper,
  maxWidth?: number,
  align: CanvasTextAlign = 'center'
): Label {
  let wrappedText: string | null = null;
  let lines: string[] = [];
  // the hand font has one weight; faux bold smears it
  const css = `${font === 'display' ? '' : 'bold '}${size}px ${FONTS[font]}`;
  const l: Label = {
    x,
    y,
    w: 0,
    h: 0,
    alpha: 1,
    text,
    paint: (c) => {
      c.font = css;
      c.textAlign = align;
      c.textBaseline = 'middle';
      c.fillStyle = color;
      if (l.text !== wrappedText) {
        // Measure only when the text changes, not every frame.
        wrappedText = l.text;
        lines =
          maxWidth === undefined
            ? l.text.split('\n')
            : wrap(c, l.text, maxWidth);
      }
      const lh = size * 1.1;
      lines.forEach((line, i) =>
        c.fillText(line, 0, (i - (lines.length - 1) / 2) * lh)
      );
    },
  };
  layer.items.push(l);
  return l;
}

/** Hand-drawn box button: marker-filled for the main action, outlined for the rest. Presses with a quick squash. */
export function button(
  layer: Layer,
  x: number,
  y: number,
  text: string,
  onClick: () => void,
  primary = true
): Item {
  const font = `bold 19px ${FONTS.ui}`;
  if (measurer) measurer.font = font;
  const tw = measurer?.measureText(text).width ?? text.length * 11;
  const w = Math.max(200, tw + 64);
  const h = 54;
  const b: Item = {
    x,
    y,
    w,
    h,
    alpha: 1,
    click: onClick,
    paint: (ctx) => {
      ctx.translate(-w / 2, -h / 2);
      if (primary) {
        ctx.beginPath();
        ctx.roundRect(5, 5, w - 10, h - 10, 8);
        ctx.fillStyle = rgba(COLORS.gold);
        ctx.fill();
      }
      ctx.beginPath();
      sketchRect(ctx, 5, 5, w - 10, h - 10, text.length);
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.strokeStyle = rgba(COLORS.ink, primary ? 1 : 0.7);
      ctx.stroke();
      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = CSS.ink;
      ctx.fillText(text, w / 2, h / 2);
    },
  };
  layer.items.push(b);
  return b;
}

/** A scene laid out once in build(), rebuilt from scratch whenever the webview changes size (rotation, expanded view). */
export abstract class Screen implements Scene, Layer {
  items: Item[] = [];

  protected abstract build(width: number, height: number): void;

  /** Runs each frame before the items are drawn; draw anything that sits under them here. */
  protected update(_c: CanvasRenderingContext2D, _now: number, _dt: number) {}

  enter(): void {
    this.rebuild();
    this.stagger();
  }

  resize(): void {
    this.rebuild();
  }

  frame(c: CanvasRenderingContext2D, now: number, dt: number): void {
    this.update(c, now, dt);
    drawItems(c, this.items, now);
  }

  down(t: Touch): void {
    pressAt(this.items, t);
  }

  /** Screens with their own motion (a spinning record, a count-up) override this. */
  still(now: number): boolean {
    return settled(this.items, now);
  }

  protected isCurrent(): boolean {
    return isCurrent(this);
  }

  /** Everything drifts up and fades in, top to bottom, a beat apart. */
  protected stagger() {
    if (REDUCED_MOTION) return;
    // Busy screens (the leaderboard) squeeze the stagger so the whole sweep stays under 600ms.
    const step = Math.min(45, 600 / this.items.length);
    const now = performance.now();
    [...this.items]
      .sort((a, b) => a.y - b.y)
      .forEach((it, i) => (it.shownAt = now + i * step));
  }

  protected rebuild() {
    this.items = [];
    this.build(screen.width, screen.height);
    invalidate();
  }
}
