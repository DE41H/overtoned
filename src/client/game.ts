import { session } from './api.ts';
import { start } from './app.ts';
import { loadMusic } from './clock.ts';
import { Battle } from './scenes/Battle.ts';
import { Boot } from './scenes/Boot.ts';
import { Demo } from './scenes/Demo.ts';
import { Leaderboard } from './scenes/Leaderboard.ts';
import { Menu } from './scenes/Menu.ts';
import { Results } from './scenes/Results.ts';

// Start on the song right away (today's id is known locally; Boot corrects it if the server disagrees).
void loadMusic(session.trackId);

start(
  {
    Boot: new Boot(),
    Menu: new Menu(),
    Demo: new Demo(),
    Battle: new Battle(),
    Results: new Results(),
    Leaderboard: new Leaderboard(),
  },
  'Boot'
);
