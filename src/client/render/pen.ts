import { CSS, FONTS, rgba } from '../theme.ts';
import { wrap } from '../ui.ts';
import { sketchArc, sketchLine, sketchRect } from './sketch.ts';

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

// Opcodes for the command buffer. Each is followed by a fixed number of operands (POINTS: a count first).
const FILL_RRECT = 0; // style, x, y, w, h, r
const FILL_CIRCLE = 1; // style, x, y, r
const FILL_TRI = 2; // style, x1, y1, x2, y2, x3, y3
const STROKE_RECT = 3; // style, width, seed, x, y, w, h
const STROKE_ARC = 4; // style, width, seed, x, y, r, from, to
const LINE = 5; // style, width, seed, x1, y1, x2, y2
const POINTS = 6; // style, width, seed, n, x0, y0, … x(n-1), y(n-1)
const TEXT = 7; // text, font, color, x, y, ox, oy, scale, alpha, stroke, wrap

const fonts = new Map<number, string>();
const fontCss = (size: number, font: keyof typeof FONTS) => {
  const key = size * 2 + (font === 'display' ? 0 : 1);
  let css = fonts.get(key);
  if (css === undefined) {
    css = `${font === 'display' ? '' : 'bold '}${size}px ${FONTS[font]}`;
    fonts.set(key, css);
  }
  return css;
};

// Wrapped titles only change when the caption does, so measuring them every frame is wasted work.
const wrapped = new Map<string, string[]>();
const wrapCached = (c: CanvasRenderingContext2D, str: string, max: number) => {
  const key = `${c.font}\u0000${max}\u0000${str}`;
  let lines = wrapped.get(key);
  if (lines === undefined) {
    if (wrapped.size > 64) wrapped.clear();
    lines = wrap(c, str, max);
    wrapped.set(key, lines);
  }
  return lines;
};

/**
 * Records drawing calls (named like Phaser's Graphics, which this view was first written for) and
 * replays them onto a 2D canvas, so each layer draws in order however the calls interleave.
 * Strokes come out hand-drawn: wobbly, traced twice like a pen sketch.
 *
 * Calls go into one flat number buffer (plus a string table), both reused every frame: recording
 * allocates nothing once warm, and replay skips style changes that wouldn't change anything.
 */
export class Pen {
  private num: number[] = [];
  private str: string[] = [];
  private nn = 0;
  private ns = 0;
  private fillCss = '#000';
  private lineCss = '#000';
  private lineW = 1;
  /** Counts strokes since clear(); seeds each one's wobble, so it keeps its shape every frame. */
  private n = 0;

  clear() {
    this.nn = 0;
    this.ns = 0;
    this.n = 0;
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

  private s(v: string) {
    this.str[this.ns] = v;
    return this.ns++;
  }
  private put(v: number) {
    this.num[this.nn++] = v;
  }
  /** Starts a stroke command, or returns false when it would draw nothing (seeds still advance). */
  private stroke(op: number) {
    const seed = ++this.n * 7919;
    if (!(this.lineW > 0)) return false;
    this.put(op);
    this.put(this.s(this.lineCss));
    this.put(this.lineW);
    this.put(seed);
    return true;
  }
  private fill(op: number) {
    this.put(op);
    this.put(this.s(this.fillCss));
  }

  fillRoundedRect(x: number, y: number, w: number, h: number, r: number) {
    this.fill(FILL_RRECT);
    this.put(x);
    this.put(y);
    this.put(w);
    this.put(h);
    this.put(r);
    return this;
  }
  strokeRoundedRect(x: number, y: number, w: number, h: number, _r: number) {
    if (this.stroke(STROKE_RECT)) {
      this.put(x);
      this.put(y);
      this.put(w);
      this.put(h);
    }
    return this;
  }
  fillCircle(x: number, y: number, r: number) {
    this.fill(FILL_CIRCLE);
    this.put(x);
    this.put(y);
    this.put(Math.max(0, r));
    return this;
  }
  strokeCircle(x: number, y: number, r: number) {
    return this.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
  }
  strokeArc(x: number, y: number, r: number, from: number, to: number) {
    return this.arc(x, y, r, from, to);
  }
  private arc(x: number, y: number, r: number, from: number, to: number) {
    if (this.stroke(STROKE_ARC)) {
      this.put(x);
      this.put(y);
      this.put(r);
      this.put(from);
      this.put(to);
    }
    return this;
  }
  lineBetween(x1: number, y1: number, x2: number, y2: number) {
    if (this.stroke(LINE)) {
      this.put(x1);
      this.put(y1);
      this.put(x2);
      this.put(y2);
    }
    return this;
  }
  strokePoints(points: readonly (readonly [number, number])[]) {
    if (this.stroke(POINTS)) {
      this.put(points.length);
      for (const [x, y] of points) {
        this.put(x);
        this.put(y);
      }
    }
    return this;
  }
  fillTriangle(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    x3: number,
    y3: number
  ) {
    this.fill(FILL_TRI);
    this.put(x1);
    this.put(y1);
    this.put(x2);
    this.put(y2);
    this.put(x3);
    this.put(y3);
    return this;
  }
  text(str: string, x: number, y: number, st: TextStyle) {
    if (!str) return this;
    this.put(TEXT);
    this.put(this.s(str));
    this.put(this.s(fontCss(st.size, st.font)));
    this.put(this.s(st.color ?? CSS.paper));
    this.put(x);
    this.put(y);
    this.put(st.ox ?? 0);
    this.put(st.oy ?? 0);
    this.put(st.scale ?? 1);
    this.put(st.alpha ?? 1);
    this.put(st.stroke ?? 0);
    this.put(st.wrap ?? 0);
    this.put(st.size);
    return this;
  }

  /** Draws everything recorded since clear(). */
  replay(c: CanvasRenderingContext2D) {
    const { num: a, str } = this;
    const end = this.nn;
    let fill = '';
    let line = '';
    c.lineCap = 'round';
    c.lineJoin = 'round';
    const setFill = (css: string) => {
      if (css !== fill) c.fillStyle = fill = css;
    };
    let i = 0;
    while (i < end) {
      const op = a[i++] ?? -1;
      if (op <= FILL_TRI) {
        setFill(str[a[i++] ?? 0] ?? '');
        c.beginPath();
        if (op === FILL_RRECT)
          c.roundRect(
            a[i++] ?? 0,
            a[i++] ?? 0,
            a[i++] ?? 0,
            a[i++] ?? 0,
            a[i++] ?? 0
          );
        else if (op === FILL_CIRCLE)
          c.arc(a[i++] ?? 0, a[i++] ?? 0, a[i++] ?? 0, 0, Math.PI * 2);
        else {
          c.moveTo(a[i++] ?? 0, a[i++] ?? 0);
          c.lineTo(a[i++] ?? 0, a[i++] ?? 0);
          c.lineTo(a[i++] ?? 0, a[i++] ?? 0);
          c.closePath();
        }
        c.fill();
      } else if (op <= POINTS) {
        const css = str[a[i++] ?? 0] ?? '';
        if (css !== line) c.strokeStyle = line = css;
        const w = a[i++] ?? 1;
        const seed = a[i++] ?? 0;
        const at = i;
        // A firm line, then a thinner second pass slightly off it.
        for (let pass = 0; pass < 2; pass++) {
          i = at;
          const k = seed + pass * 31;
          c.lineWidth = pass ? Math.max(1, w * 0.45) : w;
          c.beginPath();
          if (op === STROKE_RECT)
            sketchRect(
              c,
              a[i++] ?? 0,
              a[i++] ?? 0,
              a[i++] ?? 0,
              a[i++] ?? 0,
              k
            );
          else if (op === STROKE_ARC)
            sketchArc(
              c,
              a[i++] ?? 0,
              a[i++] ?? 0,
              a[i++] ?? 0,
              a[i++] ?? 0,
              a[i++] ?? 0,
              k
            );
          else if (op === LINE)
            sketchLine(
              c,
              a[i++] ?? 0,
              a[i++] ?? 0,
              a[i++] ?? 0,
              a[i++] ?? 0,
              k
            );
          else {
            const n = a[i++] ?? 0;
            for (let p = 0; p < n - 1; p++) {
              const o = i + p * 2;
              sketchLine(
                c,
                a[o] ?? 0,
                a[o + 1] ?? 0,
                a[o + 2] ?? 0,
                a[o + 3] ?? 0,
                k + p
              );
            }
            i += n * 2;
          }
          c.stroke();
        }
      } else if (op === TEXT) {
        const text = str[a[i++] ?? 0] ?? '';
        const font = str[a[i++] ?? 0] ?? '';
        const color = str[a[i++] ?? 0] ?? '';
        const x = a[i++] ?? 0;
        const y = a[i++] ?? 0;
        const ox = a[i++] ?? 0;
        const oy = a[i++] ?? 0;
        const scale = a[i++] ?? 1;
        const alpha = a[i++] ?? 1;
        const stroke = a[i++] ?? 0;
        const max = a[i++] ?? 0;
        const size = a[i++] ?? 0;
        c.save();
        c.globalAlpha = alpha;
        c.translate(x, y);
        c.scale(scale, scale);
        c.font = font;
        c.textAlign = ox === 0 ? 'left' : ox === 1 ? 'right' : 'center';
        c.textBaseline = 'middle';
        const lines = max ? wrapCached(c, text, max) : [text];
        const lh = size * 1.25;
        const top = -oy * lh * lines.length;
        lines.forEach((ln, k) => {
          const ly = top + (k + 0.5) * lh;
          if (stroke) {
            c.lineWidth = stroke;
            c.strokeStyle = CSS.bg; // a paper halo keeps numbers readable over hatching
            c.strokeText(ln, 0, ly);
          }
          c.fillStyle = color;
          c.fillText(ln, 0, ly);
        });
        c.restore(); // styles go back to what `fill` and `line` remember
      } else break;
    }
  }
}
