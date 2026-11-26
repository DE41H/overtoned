import { go, isScene, type Scene } from '../app.ts';
import { devScene, loadSession, session } from '../api.ts';
import { loadMusic } from '../clock.ts';
import { FONTS } from '../theme.ts';
import { showResults } from './Results.ts';

export class Boot implements Scene {
  enter() {
    // Wait for the display font so no screen first draws in the fallback face.
    const font = document.fonts.load(`32px ${FONTS.display}`).catch(() => []);
    void Promise.all([loadSession(), font]).then(() => {
      // Same id as the load game.ts started → no-op; only a server-side correction starts a new one.
      void loadMusic(session.trackId);
      this.next();
    });
  }

  frame() {} // a blank page while loading

  private next() {
    if (devScene === 'Results')
      showResults({ score: 27, result: null, headline: 'Green fell' });
    else go(devScene !== null && isScene(devScene) ? devScene : 'Menu');
  }
}
