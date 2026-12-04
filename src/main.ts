import { mount } from 'svelte';
import { derived, get } from 'svelte/store';
import { startAutosave } from './app/autosave';
import { SoundPlayer } from './audio/sounds';
import { Game } from './app/game';
import { registerServiceWorker } from './app/registerSw';
import { FactoryView, type ViewState } from './render/FactoryView';
import { loadWorld } from './save/load';
import { localSaveStorage } from './save/storage';
import { buildWindowRemainingMs, isFocusRunning } from './sim/world';
import App from './ui/App.svelte';

const factoryHost = document.getElementById('factory');
const uiHost = document.getElementById('ui');
if (!factoryHost || !uiHost) throw new Error('#factory or #ui element missing');

// Dev builds get a clock that can be pushed forward from the console:
//   dev.skip(25)   -> jump 25 minutes ahead (finishes a running focus session)
//   dev.skip(600)  -> 10 hours: try offline progress and its 8 h cap
// The offset is kept across reloads so saves stay consistent with the clock.
const DEV_OFFSET_KEY = 'focus-factory:dev-offset';
let devOffsetMs = import.meta.env.DEV ? Number(localStorage.getItem(DEV_OFFSET_KEY) ?? 0) : 0;
const clock = () => Date.now() + devOffsetMs;

const storage = localSaveStorage();
const loaded = loadWorld(storage, clock());
const game = new Game(clock, loaded.world);
const sounds = new SoundPlayer();
game.onSfx = (name) => sounds.play(name, game.world.prefs);
game.startLoop(); // the first tick catches up on offline progress (capped)
startAutosave(game, storage);
if (loaded.message) game.showToast(loaded.message);
registerServiceWorker(() =>
  game.showToast('Update downloaded. It applies next time you open Focus Factory.'),
);

if (import.meta.env.DEV) {
  const dev = {
    skip(minutes: number) {
      devOffsetMs += minutes * 60_000;
      localStorage.setItem(DEV_OFFSET_KEY, String(devOffsetMs));
      game.tick();
    },
  };
  Object.assign(window, { game, dev });
}

mount(App, { target: uiHost, props: { game } });

const viewState = derived([game.state, game.ui], ([w, ui]): ViewState => ({
  factory: w.factory,
  ui,
  focusRunning: isFocusRunning(w.timer),
  canBuild: buildWindowRemainingMs(w, game.clock()) > 0,
}));
const view = await FactoryView.create(factoryHost, get(viewState), {
  onTap: (c) => game.tapCell(c),
});
viewState.subscribe((s) => view.setState(s));
