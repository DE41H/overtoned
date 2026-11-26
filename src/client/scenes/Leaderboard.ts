import { go } from '../app.ts';
import type {
  LeaderboardEntry,
  LeaderboardResponse,
} from '../../shared/api.ts';
import { get, session } from '../api.ts';
import { CSS } from '../theme.ts';
import { button, label, Screen } from '../ui.ts';

/** Today's top scores. Shows "Loading" until the server answers, then rebuilds with the rows. */
export class Leaderboard extends Screen {
  private data: LeaderboardResponse | null = null;
  private loading = false;

  override enter(): void {
    this.data = null;
    this.loading = true;
    super.enter();
    void get<LeaderboardResponse>('/api/leaderboard').then((d) => {
      this.data = d;
      this.loading = false;
      if (!this.isCurrent()) return;
      this.rebuild();
      this.stagger();
    });
  }

  protected build(W: number, H: number) {
    const rows = this.data?.top ?? [];
    const me = this.data?.me ?? null;
    const showMe = me !== null && !rows.some((r) => r.rank === me.rank);
    const lines = Math.max(1, rows.length) + (showMe ? 1.5 : 0);
    // 25 rows have to fit a phone, so rows shrink with the screen height.
    const rowH = Math.max(18, Math.min(32, (H - 60 - 94 - 16) / lines));
    const fs = Math.round(rowH * 0.6);
    const total = 60 + lines * rowH + 40 + 54;
    let y = Math.max(8, (H - total) / 2);
    label(this, W / 2, y + 22, 'Today', 34);
    y += 60;

    const colW = Math.min(320, W - 48);
    const left = (W - colW) / 2;
    const rankW = fs * 1.8;
    const maxChars = Math.floor((colW - rankW - fs * 3) / (fs * 0.55));
    const row = (e: LeaderboardEntry, mine: boolean) => {
      const color = mine ? CSS.gold : CSS.paper;
      const mid = y + rowH / 2;
      const name =
        e.username.length > maxChars
          ? `${e.username.slice(0, maxChars - 1)}…`
          : e.username;
      // prettier-ignore
      {
        // Ranks use the UI font: the hand font's digits overhang and get clipped when right-aligned.
        label(this, left + rankW, mid, `${e.rank}`, fs * 0.8, 'ui', CSS.muted, undefined, 'right');
        label(this, left + rankW + 10, mid, name, fs * 0.85, 'ui', color, undefined, 'left');
        label(this, left + colW, mid, `${e.score}`, fs * 1.1, 'display', color, undefined, 'right');
      }
      y += rowH;
    };

    if (this.loading || rows.length === 0) {
      const msg = this.loading
        ? 'Loading'
        : this.data
          ? 'No scores yet today. Be the first.'
          : 'Leaderboard unavailable offline.';
      label(this, W / 2, y + rowH / 2, msg, 16, 'ui', CSS.muted, W - 48);
      y += rowH;
    }
    for (const r of rows) row(r, r.username === session.username);
    if (showMe) {
      label(this, W / 2, y + rowH / 4, '…', 18, 'ui', CSS.muted);
      y += rowH / 2;
      row(me, true);
    }
    y += 40;
    button(this, W / 2, y + 27, 'Back', () => go('Results'), false);
  }
}
