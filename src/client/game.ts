import { Color, DisplayMode, Engine, Flags } from 'excalibur';
import { CSS } from './theme';
import { Battle } from './scenes/Battle';
import { Boot } from './scenes/Boot';
import { Demo } from './scenes/Demo';
import { Menu } from './scenes/Menu';
import { Preloader } from './scenes/Preloader';
import { Results } from './scenes/Results';

// The battle view redraws a full-screen 2D canvas every frame; in WebGL mode that would be a texture upload per frame.
Flags.useCanvasGraphicsContext();

const game = new Engine({
  canvasElementId: 'game',
  displayMode: DisplayMode.FillContainer,
  backgroundColor: Color.fromHex(CSS.bg),
  suppressPlayButton: true,
  scenes: { Boot, Preloader, Menu, Demo, Battle, Results },
});
void game.start('Boot');
