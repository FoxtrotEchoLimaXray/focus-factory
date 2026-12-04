import { serialize } from '../save/format';
import type { SaveStorage } from '../save/storage';
import type { Game } from './game';

export const AUTOSAVE_INTERVAL_MS = 5000;

/**
 * Save at most every few seconds while the state changes, and immediately when
 * the page is hidden or closed (the moments that matter on mobile).
 * Returns a function that saves right away and stops autosaving.
 */
export function startAutosave(game: Game, storage: SaveStorage): () => void {
  let lastSaved = 0;
  let dirty = false;

  const save = () => {
    try {
      storage.write(serialize(game.world, game.clock()));
      lastSaved = game.clock();
      dirty = false;
    } catch (e) {
      // Storage full or blocked (private mode): keep playing, report once.
      console.warn('Saving failed', e);
    }
  };

  const unsubscribe = game.state.subscribe(() => {
    dirty = true;
    if (game.clock() - lastSaved >= AUTOSAVE_INTERVAL_MS) save();
  });
  // Catch the last changes even if the state goes quiet.
  const timer = setInterval(() => dirty && save(), AUTOSAVE_INTERVAL_MS);

  const onHide = () => {
    if (document.visibilityState === 'hidden') save();
  };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', save);

  return () => {
    save();
    unsubscribe();
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('pagehide', save);
  };
}
