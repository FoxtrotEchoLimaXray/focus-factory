import { mount } from 'svelte';
import { Game } from './app/game';
import { DEFAULT_GRID } from './sim/grid';
import { FactoryView } from './render/FactoryView';
import App from './ui/App.svelte';

const factoryHost = document.getElementById('factory');
const uiHost = document.getElementById('ui');
if (!factoryHost || !uiHost) throw new Error('#factory or #ui element missing');

const game = new Game();
game.startLoop();

// Dev-only console access until milestone 4 adds the build UI, e.g.
//   game.build('coiler', { col: 0, row: 0 }); game.connect('hub', 1); game.connect(1, 'hub')
if (import.meta.env.DEV) Object.assign(window, { game });

mount(App, { target: uiHost, props: { game } });
await FactoryView.create(factoryHost, DEFAULT_GRID);
