import { go } from '../app.ts';
import { CSS, easeOut } from '../theme.ts';
import { button, label, Screen, type Label } from '../ui.ts';
import type { ResultsData } from './Battle.ts';

let last: ResultsData = { score: 0, result: null, headline: '' };

/** Opens the results screen for a finished run. (Coming back from the leaderboard shows it again.) */
export function showResults(run: ResultsData): void {
  last = run;
  go('Results');
}

export class Results extends Screen {
  private run: ResultsData = last;
  private big: Label | null = null;
  private countMs = 0;

  override enter() {
    this.run = last;
    super.enter();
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
    button(this, W / 2, y + 27, 'Again?', () => go('Battle'));
    button(
      this,
      W / 2,
      y + 27 + 68,
      'Leaderboard',
      () => go('Leaderboard'),
      false
    );
    button(this, W / 2, y + 27 + 136, 'Menu', () => go('Menu'), false);
  }

  override still(now: number): boolean {
    return this.countMs > this.countDur() && super.still(now);
  }

  private countDur() {
    return Math.min(1200, 200 + this.run.score * 25);
  }

  // Count the score up once: the single celebratory moment on this screen.
  protected override update(
    _c: CanvasRenderingContext2D,
    _now: number,
    elapsed: number
  ) {
    const { score } = this.run;
    const dur = this.countDur();
    if (!this.big || this.countMs > dur) return;
    this.countMs += elapsed;
    this.big.text = String(
      Math.round(score * easeOut(Math.min(1, this.countMs / dur)))
    );
  }
}
