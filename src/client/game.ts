import {
  Color,
  DisplayMode,
  Engine,
  FadeInOut,
  Flags,
  type SceneConstructor,
} from 'excalibur';
import { session } from './api';
import { loadMusic } from './clock';
import { CSS } from './theme';
import { Battle } from './scenes/Battle';
import { Boot } from './scenes/Boot';
import { Demo } from './scenes/Demo';
import { Leaderboard } from './scenes/Leaderboard';
import { Menu } from './scenes/Menu';
import { Results } from './scenes/Results';

// Start on the song right away (today's id is known locally; Boot corrects it if the server disagrees).
void loadMusic(session.trackId);

// The battle view redraws a full-screen 2D canvas every frame; in WebGL mode that would be a texture upload per frame.
Flags.useCanvasGraphicsContext();

/** Each scene fades in from a blank page. */
const withFade = (scene: SceneConstructor) => ({
  scene,
  transitions: {
    in: new FadeInOut({
      duration: 220,
      direction: 'in',
      color: Color.fromHex(CSS.bg),
    }),
  },
});

const game = new Engine({
  canvasElementId: 'game',
  displayMode: DisplayMode.FillContainer,
  backgroundColor: Color.fromHex(CSS.bg),
  suppressPlayButton: true,
  enableCanvasTransparency: false, // the page is opaque; lets the browser skip blending the canvas
  scenes: {
    Boot,
    Menu: withFade(Menu),
    Demo: withFade(Demo),
    Battle: withFade(Battle),
    Results: withFade(Results),
    Leaderboard: withFade(Leaderboard),
  },
});
void game.start('Boot');
