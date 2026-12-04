import { get } from 'svelte/store';
import { describe, expect, it } from 'vitest';
import { HUB } from '../sim/factory';
import { BUILD_LOCKED, commandWorld, createWorld } from '../sim/world';
import { Game } from './game';

const MIN = 60_000;

function setup() {
  let now = 1_700_000_000_000;
  const game = new Game(() => now);
  return {
    game,
    state: () => get(game.state),
    advanceBy: (ms: number) => {
      now += ms;
      game.tick();
    },
  };
}

describe('Game', () => {
  it('grants Sparks only for completed focus sessions', () => {
    const { game, state, advanceBy } = setup();
    game.command('start');
    advanceBy(25 * MIN);
    expect(state().factory.inventory.spark).toBe(100);
    expect(state().completedFocusSessions).toBe(1);

    // skip the break, then skip a focus: no reward for skipping
    game.command('skip');
    game.command('start');
    game.command('skip');
    expect(state().factory.inventory.spark).toBe(100);
  });

  it('runs the factory once per elapsed second, even after a long gap', () => {
    const { game, state, advanceBy } = setup();
    game.command('start');
    advanceBy(25 * MIN); // +100 sparks
    expect(game.build('coiler', { col: 0, row: 0 }).ok).toBe(true);
    game.connect(HUB, 1);
    game.connect(1, HUB);

    advanceBy(10_000);
    expect(state().factory.inventory.coil).toBe(1);

    advanceBy(30_500); // a throttled background tab: one tick 30.5 s late
    expect(state().factory.inventory.coil).toBe(4);
    advanceBy(500); // the leftover half second is not lost
    expect(state().factory.inventory.coil).toBe(4);
    advanceBy(9_000);
    expect(state().factory.inventory.coil).toBe(5);
  });

  it('only allows building in the break after a completed focus', () => {
    const { game, advanceBy } = setup();
    expect(game.build('coiler', { col: 0, row: 0 })).toEqual({ ok: false, reason: BUILD_LOCKED });
    game.command('start');
    advanceBy(25 * MIN);
    expect(game.build('coiler', { col: 0, row: 0 }).ok).toBe(true);
    advanceBy(5 * MIN);
    expect(game.build('coiler', { col: 1, row: 0 }).ok).toBe(false);
  });

  it('taps place machines and link them; the tool resets when the window closes', () => {
    const { game, state, advanceBy } = setup();
    game.command('start');
    advanceBy(25 * MIN);
    game.setMode({ type: 'place', kind: 'coiler' });
    game.tapCell({ col: 0, row: 0 });
    game.tapCell({ col: 1, row: 0 });
    expect(state().factory.machines).toHaveLength(2);

    game.select(1);
    game.setMode({ type: 'link', from: 1 });
    game.tapCell(state().factory.hubCell);
    expect(state().factory.machines[0].output).toBe(HUB);

    game.setMode({ type: 'place', kind: 'coiler' });
    advanceBy(5 * MIN);
    expect(get(game.ui).mode).toEqual({ type: 'select' });
  });
});

describe('Game with a loaded world', () => {
  it('catches up on start and reports time away', () => {
    const T0 = 1_700_000_000_000;
    let w = createWorld(T0);
    w = commandWorld(w, 'start', T0).world;
    const game = new Game(() => T0 + 3 * 60 * MIN, w);
    game.tick();
    expect(get(game.away)).toMatchObject({ awayMs: 3 * 60 * MIN, focusCompleted: 1 });
    expect(game.world.factory.inventory.spark).toBe(100);
    game.dismissAway();
    expect(get(game.away)).toBeNull();
  });

  it('does not report short gaps', () => {
    const { game, advanceBy } = setup();
    advanceBy(60_000);
    expect(get(game.away)).toBeNull();
  });
});
