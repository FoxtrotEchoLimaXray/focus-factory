import { mount } from 'svelte';
import { Game } from './app/game';
import { FactoryView } from './render/FactoryView';
import App from './ui/App.svelte';

const factoryHost = document.getElementById('factory');
const uiHost = document.getElementById('ui');
if (!factoryHost || !uiHost) throw new Error('#factory or #ui element missing');

const game = new Game();
game.startLoop();

// Dev-only console access until milestone 4 adds the build UI, e.g.
//   game.build('coiler', { col: 0, row: 0 }); game.connect('hub', 1); game.connect(1, 'hub')
//   game.world.factory.deposits lists drill spots
if (import.meta.env.DEV) Object.assign(window, { game });

mount(App, { target: uiHost, props: { game } });
const view = await FactoryView.create(factoryHost, game.world.factory);
game.state.subscribe((w) => view.setFactory(w.factory));
