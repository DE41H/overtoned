import { Scene } from 'excalibur';
import { devScene, loadSession, session } from '../api';
import { loadMusic } from '../clock';
import { FONTS } from '../theme';
import type { ResultsData } from './Battle';

export class Boot extends Scene {
  override onActivate() {
    // Text is rasterised once and cached, so the display font must be ready before any scene draws text.
    const font = document.fonts.load(`32px ${FONTS.display}`).catch(() => []);
    void Promise.all([loadSession(), font]).then(() => {
      // Same id as the load game.ts started → no-op; only a server-side correction starts a new one.
      void loadMusic(session.trackId);
      this.next();
    });
  }

  private next() {
    if (devScene === 'Results')
      void this.engine.goToScene<ResultsData>('Results', {
        sceneActivationData: {
          score: 27,
          result: null,
          headline: 'Green fell',
        },
      });
    else void this.engine.goToScene(devScene ?? 'Menu');
  }
}
