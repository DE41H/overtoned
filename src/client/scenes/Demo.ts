import { go, screen, type Touch } from '../app.ts';
import { Run, type State } from '../../shared/engine/engine.ts';
import demo from '../demo-inputs.json';
import { center, layout } from '../render/frame.ts';
import { sketchRect } from '../render/sketch.ts';
import { GridView } from '../render/view.ts';
import { COLORS, CSS, FONTS, progress, rgba } from '../theme.ts';
import { button, Screen, wrap, type Item } from '../ui.ts';

const SELECT_LEAD_MS = 700; // show the fighter selected this long before each scripted move
const BOTTOM_PAD = 76; // room for Skip

type Input = (typeof demo.inputs)[number];
/** A pause: a caption to tap past, or a scripted move the player makes themselves. */
type Stop = {
  timeMs: number;
  text: string;
  cell?: number;
  char?: number;
  input?: Input;
};

const STOPS: Stop[] = [
  ...demo.captions,
  ...demo.inputs.flatMap((input) =>
    input.say ? [{ timeMs: input.timeMs, text: input.say[0] ?? '', input }] : []
  ),
].sort((a, b) => a.timeMs - b.timeMs);

// The demo is a recorded input list replayed through the real engine, not a video.
// It pauses at each idea with a speech bubble; the first moves wait for the player's own taps.
export class Demo extends Screen {
  private view: GridView | null = null;
  private run: Run | null = null;
  private state: State | null = null;
  private skip: Item | null = null;
  private now = 0;
  private next = 0;
  private picked = false; // guided move: the fighter has been tapped
  private stopAt = 0; // wall time the current bubble appeared, for its pop-in
  private done = false;

  override enter() {
    this.done = false;
    this.now = 0;
    this.next = 0;
    this.picked = false;
    this.view = new GridView(demo.chart, '', BOTTOM_PAD);
    this.run = new Run(demo.chart, demo.seed, demo.inputs);
    this.state = this.run.state;
    super.enter();
  }

  protected build(W: number, H: number) {
    this.skip = button(this, W / 2, H - 40, 'Skip', () => this.finish(), false);
  }

  override still(): boolean {
    return false; // the ghost run plays every frame
  }

  /** The stop the demo is waiting on, if it has reached it. */
  private waiting(): Stop | null {
    const s = STOPS[this.next];
    return s && this.now >= Math.max(0, s.timeMs - 1) ? s : null;
  }

  override down(t: Touch) {
    super.down(t);
    if (this.skip?.pressedAt !== undefined || !this.view || !this.state) return;
    const stop = this.waiting();
    if (!stop) return;
    if (!stop.input) return this.pass();
    const cell = this.view.cellAt(t.x, t.y);
    if (!this.picked) {
      if (cell === this.state.positions[stop.input.char]) {
        this.picked = true;
        this.stopAt = t.at;
      }
    } else if (cell === stop.input.to) this.pass();
  }

  private pass() {
    this.next++;
    this.picked = false;
  }

  protected override update(
    c: CanvasRenderingContext2D,
    wall: number,
    dt: number
  ) {
    if (!this.view || !this.run) return;
    if (this.done) return this.view.paint(c);
    const was = this.waiting();
    // dt is capped by the loop, so a slow first frame can't jump past the opening stops.
    const limit = STOPS[this.next]?.timeMs ?? Infinity;
    this.now = Math.min(this.now + dt, Math.max(0, limit - 1));
    const stop = this.waiting();
    if (stop && !was) this.stopAt = wall;

    const auto = demo.inputs.find(
      (i) =>
        !i.say && i.timeMs > this.now && i.timeMs - this.now <= SELECT_LEAD_MS
    );
    const selected = stop?.input && this.picked ? stop.input.char : null;
    this.state = this.run.advance(this.now);
    this.view.draw(this.state, this.now, selected ?? auto?.char ?? null);
    this.view.paint(c);
    if (stop) this.bubble(c, stop, this.state, wall);
    if (this.now >= demo.endMs) this.finish();
  }

  /** A speech bubble pointing at the stop's square, fighter or the record; guided moves ring the square to tap. */
  private bubble(
    c: CanvasRenderingContext2D,
    stop: Stop,
    s: State,
    wall: number
  ) {
    const { width: W, height: H } = screen;
    const L = layout(W, H, '', BOTTOM_PAD);
    const input = stop.input;
    const text = input && this.picked ? (input.say?.[1] ?? '') : stop.text;
    const cell = input
      ? this.picked
        ? input.to
        : s.positions[input.char]
      : stop.char !== undefined
        ? s.positions[stop.char]
        : stop.cell;
    const a = progress(wall, this.stopAt, 160);

    let ax = L.rx;
    let ay = L.ry + L.r; // the record's bottom edge
    let below = true;
    if (cell !== undefined) {
      const p = center(L, cell);
      below = cell >= 6; // the bottom row points down over the HUD; others point up over the row above
      ax = p.x;
      ay = p.y + (below ? 0.42 : -0.42) * L.cell;
      if (input) {
        // a pulsing ring on the square to tap
        c.save();
        c.globalAlpha = a;
        c.beginPath();
        c.arc(p.x, p.y, L.cell * (0.46 + 0.03 * Math.sin(wall / 180)), 0, 7);
        c.lineWidth = 3;
        c.strokeStyle = rgba(COLORS.gold);
        c.stroke();
        c.restore();
      }
    }

    const size = W < 360 ? 18 : 20;
    const hint = input ? '' : 'tap to continue';
    c.save();
    c.globalAlpha = a;
    c.font = `${size}px ${FONTS.display}`;
    const lines = wrap(c, text, Math.min(W - 64, 300));
    const tw = Math.max(...lines.map((l) => c.measureText(l).width), 110);
    const pad = 12;
    const lh = size * 1.15;
    const bw = tw + pad * 2;
    const bh = lines.length * lh + (hint ? 16 : 0) + pad * 2;
    const tail = 12;
    const bx = Math.min(Math.max(16, ax - bw / 2), W - 16 - bw);
    const by = below ? ay + tail : ay - tail - bh;
    const tx = Math.min(Math.max(bx + 18, ax), bx + bw - 18);
    const base = below ? by : by + bh;

    c.beginPath();
    c.moveTo(tx - 9, base);
    c.lineTo(ax, ay);
    c.lineTo(tx + 9, base);
    c.fillStyle = CSS.bg;
    c.fill();
    c.lineWidth = 2;
    c.lineJoin = 'round';
    c.strokeStyle = CSS.ink;
    c.stroke();
    c.beginPath();
    c.roundRect(bx, by, bw, bh, 8);
    c.fill();
    c.beginPath();
    sketchRect(c, bx, by, bw, bh, this.next * 7 + (this.picked ? 3 : 0));
    c.lineCap = 'round';
    c.stroke();

    c.fillStyle = CSS.ink;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    lines.forEach((l, i) =>
      c.fillText(l, bx + bw / 2, by + pad + lh * (i + 0.5))
    );
    if (hint) {
      c.font = `12px ${FONTS.ui}`;
      c.fillStyle = CSS.muted;
      c.globalAlpha = a * (0.6 + 0.4 * Math.sin(wall / 300));
      c.fillText(hint, bx + bw / 2, by + bh - pad - 6);
    }
    c.restore();
  }

  private finish() {
    if (this.done) return;
    this.done = true;
    go('Menu');
  }
}
