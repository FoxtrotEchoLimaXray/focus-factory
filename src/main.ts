import { mount } from 'svelte';
import { derived, get } from 'svelte/store';
import { Game } from './app/game';
import { FactoryView, type ViewState } from './render/FactoryView';
import { buildWindowRemainingMs, isFocusRunning } from './sim/world';
import App from './ui/App.svelte';

const factoryHost = document.getElementById('factory');
const uiHost = document.getElementById('ui');
if (!factoryHost || !uiHost) throw new Error('#factory or #ui element missing');

// Dev builds get a clock that can be pushed forward from the console:
//   dev.skip(25)  -> jump 25 minutes ahead (finishes a running focus session)
let devOffsetMs = 0;
const game = new Game(() => Date.now() + devOffsetMs);
game.startLoop();

if (import.meta.env.DEV) {
  const dev = {
    skip(minutes: number) {
      devOffsetMs += minutes * 60_000;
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
