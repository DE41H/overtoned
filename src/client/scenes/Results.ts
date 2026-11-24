import type { Engine, Label, SceneActivationContext } from 'excalibur';
import { CSS, easeOut } from '../theme';
import { button, label, Screen } from '../ui';
import type { ResultsData } from './Battle';

export class Results extends Screen<ResultsData> {
  private run: ResultsData = { score: 0, result: null, headline: '' };
  private big: Label | null = null;
  private countMs = 0;

  override onActivate(ctx: SceneActivationContext<ResultsData>) {
    if (ctx.data) this.run = ctx.data;
    super.onActivate(ctx);
  }

  protected build(W: number, H: number) {
    const { result, headline } = this.run;
    // One centred stack: headline, the score, the leaderboard line, then the buttons.
    const scoreSize = H < 640 ? 80 : 96;
    const total = 72 + 24 + scoreSize + 20 + 44 + 40 + 190;
    let y = Math.max(16, (H - total) / 2);
    label(this, W / 2, y + 36, headline, 30, 'display', CSS.paper, W - 48);
    y += 72 + 24;
    this.big = label(
      this,
      W / 2,
      y + scoreSize / 2,
      '0',
      scoreSize,
      'display',
      CSS.gold
    );
    this.countMs = 0;
    y += scoreSize + 20;
    const saved = result
      ? `Your best: ${result.best}    Rank #${result.rank}`
      : 'Score not saved. Log in to Reddit to join the leaderboard.';
    label(
      this,
      W / 2,
      y + 22,
      saved,
      16,
      'ui',
      result ? CSS.paper : CSS.muted,
      W - 48
    );
    y += 44 + 40;
    button(
      this,
      W / 2,
      y + 27,
      'Again?',
      () => void this.engine.goToScene('Battle')
    );
    button(
      this,
      W / 2,
      y + 27 + 68,
      'Leaderboard',
      () => void this.engine.goToScene('Leaderboard'),
      false
    );
    button(
      this,
      W / 2,
      y + 27 + 136,
      'Menu',
      () => void this.engine.goToScene('Menu'),
      false
    );
  }

  // Count the score up once: the single celebratory moment on this screen.
  override onPreUpdate(_engine: Engine, elapsed: number) {
    const { score } = this.run;
    const dur = Math.min(1200, 200 + score * 25);
    if (!this.big || this.countMs > dur) return;
    this.countMs += elapsed;
    this.big.text = String(
      Math.round(score * easeOut(Math.min(1, this.countMs / dur)))
    );
  }
}
