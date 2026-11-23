import { Scene } from 'excalibur';
import { loadSession } from '../api';
import { FONTS } from '../theme';

export class Boot extends Scene {
  override onActivate() {
    // Text is rasterised once and cached, so the display font must be ready before any scene draws text.
    const font = document.fonts
      .load(`italic bold 32px ${FONTS.display}`)
      .catch(() => []);
    void Promise.all([loadSession(), font]).then(() =>
      this.engine.goToScene('Preloader')
    );
  }
}
