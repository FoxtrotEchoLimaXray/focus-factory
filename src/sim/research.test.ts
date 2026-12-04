import { describe, expect, it } from 'vitest';
import {
  addResources,
  build,
  connect,
  craftSeconds,
  createFactory,
  expandLand,
  HUB,
  research,
  researchState,
  type Factory,
} from './factory';
import { MACHINES } from './machines';
import { simulate } from './production';
import { RESEARCH, RESEARCH_IDS, researchEffects, scaledSeconds } from './research';
import { at, buildAt, must, unlockAll, withDeposit } from './testing';
import { advanceWorld, commandWorld, createWorld, crate, SET_BONUS, type World } from './world';

const MIN = 60_000;

function funded(...done: Factory['research']): Factory {
  const f = unlockAll(addResources(createFactory(), { spark: 5000, coil: 5000, core: 5000 }));
  return { ...f, research: done };
}

describe('research rules', () => {
  it('every prerequisite exists and the tree has no cycles', () => {
    for (const id of RESEARCH_IDS) {
      for (const r of RESEARCH[id].requires) {
        expect(RESEARCH_IDS).toContain(r);
        expect(RESEARCH[r].requires).not.toContain(id);
      }
    }
  });

  it('researching pays the cost and records it once', () => {
    const f = funded();
    const g = must(research(f, 'twisting'));
    expect(g.research).toEqual(['twisting']);
    expect(g.inventory.coil).toBe(5000 - 20);
    expect(research(g, 'twisting')).toEqual({
      ok: false,
      reason: 'Twisting is already researched.',
    });
  });

  it('prerequisites come first', () => {
    const f = funded();
    expect(researchState(f, 'kilns')).toBe('locked');
    expect(research(f, 'kilns')).toEqual({ ok: false, reason: 'Research Smelting first.' });
    const g = must(research(f, 'smelting'));
    expect(researchState(g, 'kilns')).toBe('available');
  });

  it('needs the resources', () => {
    expect(research(createFactory(), 'twisting')).toEqual({
      ok: false,
      reason: 'Not enough resources.',
    });
  });
});

describe('research effects', () => {
  it('locks Twister, Crucible and Kiln until researched', () => {
    const f = funded();
    expect(build(f, 'twister', at(1, 1))).toEqual({
      ok: false,
      reason: 'Research Twisting first.',
    });
    expect(build(f, 'kiln', at(1, 1))).toEqual({ ok: false, reason: 'Research Kilns first.' });
    expect(build(f, 'coiler', at(1, 1)).ok).toBe(true);
    expect(build(must(research(f, 'twisting')), 'twister', at(1, 1)).ok).toBe(true);
  });

  it('long belts extend reach by one tile each', () => {
    let f = funded();
    f = buildAt(f, 'coiler', at(-1, 0)); // 1
    f = buildAt(f, 'fuser', at(4, 0)); // 2: 5 away
    f = buildAt(f, 'fuser', at(5, 0)); // 3: 6 away
    expect(connect(f, 1, 2).ok).toBe(false);
    f = must(research(f, 'longBelts1'));
    expect(connect(f, 1, 2).ok).toBe(true);
    expect(connect(f, 1, 3)).toEqual({ ok: false, reason: 'Too far: belts reach 5 tiles.' });
    f = must(research(f, 'longBelts2'));
    expect(connect(f, 1, 3).ok).toBe(true);
  });

  it('precision tools shorten converter craft times, not drills', () => {
    expect(craftSeconds(funded(), 'fuser')).toBe(15);
    expect(craftSeconds(funded('precision1'), 'fuser')).toBe(12);
    expect(craftSeconds(funded('precision1', 'precision2'), 'fuser')).toBe(9);
    expect(craftSeconds(funded('precision1', 'precision2'), 'drill')).toBe(
      MACHINES.drill.recipe.seconds,
    );
    expect(scaledSeconds(1, researchEffects(['precision1', 'precision2']))).toBe(1);
  });

  it('faster crafting shows up in production', () => {
    let f = funded('precision1'); // coiler: 10 s -> 8 s
    f = buildAt(f, 'coiler', at(1, 0));
    f = must(connect(f, HUB, 1));
    f = must(connect(f, 1, HUB));
    expect(simulate(f, 80).produced.coil).toBe(10);
  });

  it('deep drills mine 25% faster', () => {
    const drillWorld = (done: Factory['research']): World => {
      let f = withDeposit(funded(...done), 'spark', at(2, 0));
      f = must(connect(buildAt(f, 'drill', at(2, 0)), 1, HUB));
      const T = new Date(2026, 11, 1, 9).getTime();
      return commandWorld({ ...createWorld(T), factory: f }, 'start', T).world;
    };
    const T = new Date(2026, 11, 1, 9).getTime();
    const plain = advanceWorld(drillWorld([]), T + 10 * MIN).world;
    const deep = advanceWorld(drillWorld(['deepDrills']), T + 10 * MIN).world;
    expect(plain.stats.produced.spark).toBe(60);
    expect(deep.stats.produced.spark).toBe(75);
  });

  it('surveying is required for the 4th land expansion onwards', () => {
    let f = { ...funded(), land: createFactory().land };
    for (let i = 0; i < 3; i++) f = must(expandLand(f));
    expect(expandLand(f)).toEqual({ ok: false, reason: 'Research Surveying first.' });
    expect(expandLand(must(research(f, 'surveying'))).ok).toBe(true);
  });

  it('supply contracts double the set crate; the focus lens adds 20% to rewards', () => {
    expect(crate(funded())).toEqual(SET_BONUS);
    expect(crate(funded('supplyContracts'))).toEqual({ spark: 0, coil: 20, core: 4 });

    const T = new Date(2026, 11, 1, 9).getTime();
    const w = { ...createWorld(T), factory: funded('focusLens') };
    const done = advanceWorld(commandWorld(w, 'start', T).world, T + 25 * MIN).world;
    expect(done.lastReward?.sparks).toBe(120);
  });
});
