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

mount(App, { target: uiHost, props: { game } });
await FactoryView.create(factoryHost, DEFAULT_GRID);
