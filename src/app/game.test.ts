import { get } from 'svelte/store';
import { describe, expect, it } from 'vitest';
import { HUB } from '../sim/factory';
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

  it('reports why a build failed', () => {
    const { game } = setup();
    expect(game.build('coiler', { col: 0, row: 0 })).toEqual({
      ok: false,
      reason: 'Not enough resources.',
    });
  });
});
