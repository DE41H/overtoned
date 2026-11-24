import { simulate } from '../../shared/engine/engine';
import { post, session } from '../api';
import demo from '../demo-inputs.json';
import { GridView } from '../render/view';
import { button, Screen } from '../ui';

const SELECT_LEAD_MS = 700; // show the fighter selected this long before each scripted move

// The demo is a recorded input list replayed through the real engine, not a video.
export class Demo extends Screen {
  private view: GridView | null = null;
  private t0: number | null = null;
  private done = false;

  protected build(W: number, H: number) {
    this.done = false;
    this.t0 = null;
    this.view = new GridView(this, demo.chart, ' ', 76);
    button(this, W / 2, H - 40, 'Skip', () => this.finish(), false);
  }

  override onPreUpdate() {
    if (this.done || !this.view) return;
    // Start the clock on the first frame, not in build(): a slow audio decode can stall the
    // loop and make the first frame jump seconds ahead, which used to skip the whole demo.
    this.t0 ??= performance.now(); // fine here: no music to stay in sync with
    const now = performance.now() - this.t0;
    const upcoming = demo.inputs.find(
      (i) => i.timeMs > now && i.timeMs - now <= SELECT_LEAD_MS
    );
    this.view.draw(
      simulate(demo.chart, demo.seed, demo.inputs, now),
      now,
      upcoming?.char ?? null
    );
    this.view.setTitle(
      demo.captions.filter((c) => c.timeMs <= now).at(-1)?.text ?? ''
    );
    if (now >= demo.endMs) this.finish();
  }

  private finish() {
    if (this.done) return;
    this.done = true;
    if (!session.demoSeen) void post('/api/demo-seen');
    session.demoSeen = true;
    void this.engine.goToScene('Menu');
  }
}
