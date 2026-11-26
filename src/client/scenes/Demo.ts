import { go } from '../app.ts';
import { Run } from '../../shared/engine/engine.ts';
import demo from '../demo-inputs.json';
import { GridView } from '../render/view.ts';
import { button, Screen } from '../ui.ts';

const SELECT_LEAD_MS = 700; // show the fighter selected this long before each scripted move

// The demo is a recorded input list replayed through the real engine, not a video.
export class Demo extends Screen {
  private view: GridView | null = null;
  private run: Run | null = null;
  private t0: number | null = null;
  private done = false;

  protected build(W: number, H: number) {
    this.done = false;
    this.t0 = null;
    this.view = new GridView(demo.chart, ' ', 76);
    this.run = new Run(demo.chart, demo.seed, demo.inputs);
    button(this, W / 2, H - 40, 'Skip', () => this.finish(), false);
  }

  override still(): boolean {
    return false; // the ghost run plays every frame
  }

  protected override update(c: CanvasRenderingContext2D) {
    if (!this.view || !this.run) return;
    if (this.done) return this.view.paint(c);
    // Start the clock on the first frame, not in build(): a slow audio decode can stall the
    // loop and make the first frame jump seconds ahead, which used to skip the whole demo.
    this.t0 ??= performance.now(); // fine here: no music to stay in sync with
    const now = performance.now() - this.t0;
    const upcoming = demo.inputs.find(
      (i) => i.timeMs > now && i.timeMs - now <= SELECT_LEAD_MS
    );
    this.view.draw(this.run.advance(now), now, upcoming?.char ?? null);
    this.view.setTitle(
      demo.captions.filter((c) => c.timeMs <= now).at(-1)?.text ?? ''
    );
    this.view.paint(c);
    if (now >= demo.endMs) this.finish();
  }

  private finish() {
    if (this.done) return;
    this.done = true;
    go('Menu');
  }
}
