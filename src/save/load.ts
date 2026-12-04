import type { World } from '../sim/world';
import { deserialize } from './format';
import type { SaveStorage } from './storage';

export interface LoadOutcome {
  /** undefined = start a new game. */
  world?: World;
  /** Something the player should be told. */
  message?: string;
}

/**
 * Read the save. A save that cannot be loaded is copied to a backup first,
 * so starting fresh (and autosaving over it) never loses it.
 */
export function loadWorld(storage: SaveStorage, now: number): LoadOutcome {
  let raw: string | null;
  try {
    raw = storage.read();
  } catch {
    return { message: 'Could not read saved progress. Starting a new game.' };
  }
  const r = deserialize(raw);
  switch (r.status) {
    case 'empty':
      return {};
    case 'ok':
      return { world: r.world };
    case 'error':
      if (raw !== null) storage.backup(raw, now);
      return { message: `${r.reason} A backup was kept; starting a new game.` };
  }
}
