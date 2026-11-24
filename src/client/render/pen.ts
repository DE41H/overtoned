import { CSS, FONTS, rgba } from '../theme';
import { wrap } from '../ui';
import { sketchArc, sketchLine, sketchRect } from './sketch';

type Op = (c: CanvasRenderingContext2D) => void;
type SketchOp = (c: CanvasRenderingContext2D, seed: number) => void;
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
 * Strokes come out hand-drawn: wobbly, traced twice like a pen sketch.
 */
export class Pen {
  ops: Op[] = [];
  private fillCss = '#000';
  private lineCss = '#000';
  private lineW = 1;
  /** Counts strokes since clear(); seeds each one's wobble, so it keeps its shape every frame. */
  private n = 0;

  clear() {
    this.ops.length = 0;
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
  private stroke(path: SketchOp) {
    const css = this.lineCss;
    const w = this.lineW;
    const seed = ++this.n * 7919;
    if (w > 0)
      this.ops.push((c) => {
        c.strokeStyle = css;
        c.lineCap = 'round';
        c.lineJoin = 'round';
        // A firm line, then a thinner second pass slightly off it.
        for (const pass of [0, 1]) {
          c.lineWidth = pass ? Math.max(1, w * 0.45) : w;
          c.beginPath();
          path(c, seed + pass * 31);
          c.stroke();
        }
      });
    return this;
  }
  fillRoundedRect(x: number, y: number, w: number, h: number, r: number) {
    return this.fill((c) => c.roundRect(x, y, w, h, r));
  }
  strokeRoundedRect(x: number, y: number, w: number, h: number, _r: number) {
    return this.stroke((c, k) => sketchRect(c, x, y, w, h, k));
  }
  fillCircle(x: number, y: number, r: number) {
    return this.fill((c) => c.arc(x, y, Math.max(0, r), 0, Math.PI * 2));
  }
  strokeCircle(x: number, y: number, r: number) {
    return this.stroke((c, k) =>
      sketchArc(c, x, y, Math.max(0, r), 0, Math.PI * 2, k)
    );
  }
  strokeArc(x: number, y: number, r: number, from: number, to: number) {
    return this.stroke((c, k) => sketchArc(c, x, y, r, from, to, k));
  }
  lineBetween(x1: number, y1: number, x2: number, y2: number) {
    return this.stroke((c, k) => sketchLine(c, x1, y1, x2, y2, k));
  }
  strokePoints(points: [number, number][]) {
    return this.stroke((c, k) =>
      points.forEach(([x, y], i) => {
        const p = points[i + 1];
        if (p) sketchLine(c, x, y, p[0], p[1], k + i);
      })
    );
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
      c.font = `${st.font === 'display' ? '' : 'bold '}${st.size}px ${FONTS[st.font]}`;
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
          c.strokeStyle = CSS.bg; // a paper halo keeps numbers readable over hatching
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
