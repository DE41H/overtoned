import { TextAlign, type SceneActivationContext } from 'excalibur';
import type { LeaderboardEntry, LeaderboardResponse } from '../../shared/api';
import { get, session } from '../api';
import { CSS } from '../theme';
import { button, label, Screen } from '../ui';

/** Today's top scores. Shows "Loading" until the server answers, then rebuilds with the rows. */
export class Leaderboard extends Screen {
  private data: LeaderboardResponse | null = null;
  private loading = false;

  override onActivate(ctx: SceneActivationContext): void {
    this.data = null;
    this.loading = true;
    super.onActivate(ctx);
    void get<LeaderboardResponse>('/api/leaderboard').then((d) => {
      this.data = d;
      this.loading = false;
      if (this.engine.currentScene !== this) return;
      this.rebuild();
      this.enter();
    });
  }

  protected build(W: number, H: number) {
    const rows = this.data?.top ?? [];
    const me = this.data?.me ?? null;
    const showMe = me !== null && !rows.some((r) => r.rank === me.rank);
    const PER_COL = 25;
    const cols = rows.length > PER_COL ? 2 : 1;
    const lines =
      Math.max(1, Math.min(rows.length, PER_COL)) + (showMe ? 1.5 : 0);
    // 25 rows have to fit a phone, so rows shrink with the screen height.
    const rowH = Math.max(18, Math.min(30, (H - 60 - 94 - 16) / lines));
    const fs = Math.round(rowH * 0.6);
    const total = 60 + lines * rowH + 40 + 54;
    let y = Math.max(8, (H - total) / 2);
    label(this, W / 2, y + 22, 'Today', 34);
    y += 60;
    const top = y;

    const gutter = 16;
    const colW = Math.min(320, (W - 32 - gutter * (cols - 1)) / cols);
    const x0 = W / 2 - (colW * cols + gutter * (cols - 1)) / 2;
    const row = (
      col: number,
      ry: number,
      e: LeaderboardEntry,
      mine: boolean
    ) => {
      const left = x0 + col * (colW + gutter);
      const color = mine ? CSS.gold : CSS.paper;
      const mid = ry + rowH / 2;
      const rankW = fs * 1.6;
      const maxChars = Math.max(
        4,
        Math.floor((colW - rankW - fs * 2.6) / (fs * 0.6))
      );
      const name =
        e.username.length > maxChars
          ? `${e.username.slice(0, maxChars - 1)}…`
          : e.username;
      label(
        this,
        left + rankW,
        mid,
        `${e.rank}`,
        fs * 0.8,
        'ui', // the hand font's digits overhang and get clipped when right-aligned
        CSS.muted,
        undefined,
        TextAlign.Right
      );
      label(
        this,
        left + rankW + 8,
        mid,
        name,
        fs * 0.85,
        'ui',
        color,
        undefined,
        TextAlign.Left
      );
      label(
        this,
        left + colW,
        mid,
        `${e.score}`,
        fs * 1.1,
        'display',
        color,
        undefined,
        TextAlign.Right
      );
    };

    if (this.loading || rows.length === 0) {
      const msg = this.loading
        ? 'Loading'
        : this.data
          ? 'No scores yet today. Be the first.'
          : 'Leaderboard unavailable offline.';
      label(this, W / 2, y + rowH / 2, msg, 16, 'ui', CSS.muted, W - 48);
    }
    rows.forEach((r, i) =>
      row(
        Math.floor(i / PER_COL),
        top + (i % PER_COL) * rowH,
        r,
        r.username === session.username
      )
    );
    y = top + Math.max(1, Math.min(rows.length, PER_COL)) * rowH;
    if (showMe) {
      label(this, W / 2, y + rowH / 4, '…', 18, 'ui', CSS.muted);
      y += rowH / 2;
      row(0, y, me, true);
      y += rowH;
    }
    y += 40;
    button(
      this,
      W / 2,
      y + 27,
      'Back',
      () => void this.engine.goToScene('Results'),
      false
    );
  }
}
