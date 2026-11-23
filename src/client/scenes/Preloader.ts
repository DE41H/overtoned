import { Scene, Sound } from 'excalibur';
import { devScene, session } from '../api';
import { music } from '../clock';
import { CSS } from '../theme';
import { fit, label } from '../ui';
import type { ResultsData } from './Battle';

export class Preloader extends Scene {
  override onActivate() {
    const { width, height } = fit(this);
    // Decoding a whole song can take a few seconds.
    label(
      this,
      width / 2,
      height / 2,
      "Loading today's song",
      14,
      'ui',
      CSS.muted
    );
    const sound = new Sound(`audio/${session.trackId}.mp3`);
    void sound
      .load()
      .then(
        () => (music.sound = sound),
        // A missing file only logs a warning; Battle then runs silently on the audio clock.
        (err: unknown) => console.warn('song failed to load', err)
      )
      .then(() => this.next());
  }

  private next() {
    if (devScene === 'Results')
      void this.engine.goToScene<ResultsData>('Results', {
        sceneActivationData: {
          score: 27,
          result: null,
          headline: 'Verdigris fell',
        },
      });
    else
      void this.engine.goToScene(
        devScene ?? (session.demoSeen ? 'Menu' : 'Demo')
      );
  }
}
