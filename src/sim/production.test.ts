import { describe, expect, it } from 'vitest';
import { HUB, addResources, build, connect, createFactory, type Factory } from './factory';
import { machineStatus, simulate } from './production';
import { buildAt, depositCell } from './testing';

function must(r: { ok: true; value: Factory } | { ok: false; reason: string }): Factory {
  if (!r.ok) throw new Error(r.reason);
  return r.value;
}

/** Hub -> Coiler -> Hub, with `sparks` in the hub after paying for the coiler. */
function coilerLoop(sparks: number): Factory {
  let f = addResources(createFactory(), { spark: 20 + sparks });
  f = must(build(f, 'coiler', { col: 0, row: 0 }));
  f = must(connect(f, HUB, 1));
  return must(connect(f, 1, HUB));
}

describe('single machine', () => {
  it('crafts once every recipe.seconds ticks', () => {
    const f = coilerLoop(100);
    expect(simulate(f, 9).factory.inventory.coil).toBe(0);
    expect(simulate(f, 10).factory.inventory.coil).toBe(1);
    expect(simulate(f, 60).factory.inventory.coil).toBe(6); // 6 per minute
  });

  it('matches the advertised rate over a long run', () => {
    const { factory, produced } = simulate(coilerLoop(1000), 600);
    expect(produced.coil).toBe(60);
    expect(factory.inventory.coil).toBe(60);
  });

  it('accounts for every spark (hub + buffer + consumed)', () => {
    const { factory } = simulate(coilerLoop(100), 95);
    const m = factory.machines[0];
    const inFlight = m.progress !== null ? 2 : 0; // sparks inside the current craft
    expect(factory.inventory.spark + m.buffer.spark + inFlight + factory.inventory.coil * 2).toBe(
      100,
    );
  });

  it('stops when inputs run dry', () => {
    const { factory } = simulate(coilerLoop(10), 3600);
    expect(factory.inventory.coil).toBe(5);
    expect(factory.inventory.spark).toBe(0);
    expect(factory.machines[0].progress).toBeNull();
  });

  it('does nothing without a hub feed', () => {
    let f = addResources(createFactory(), { spark: 100 });
    f = must(build(f, 'coiler', { col: 0, row: 0 }));
    f = must(connect(f, 1, HUB));
    expect(simulate(f, 600).factory.inventory).toEqual({ spark: 80, coil: 0, core: 0 });
  });

  it('blocks with output held when it has nowhere to send it', () => {
    let f = addResources(createFactory(), { spark: 120 });
    f = must(build(f, 'coiler', { col: 0, row: 0 }));
    f = must(connect(f, HUB, 1));
    const m = simulate(f, 600).factory.machines[0];
    expect(m.held).toBe(1);
    expect(m.progress).toBeNull();
    // took one craft's worth plus a full buffer, then stopped pulling
    expect(simulate(f, 600).factory.inventory.spark).toBe(100 - 2 - 4);
  });
});

describe('chains', () => {
  it('Hub -> Coiler -> Fuser -> Hub turns Sparks into Cores', () => {
    let f = addResources(createFactory(), { spark: 5000, coil: 8 }); // ~1080 sparks/h needed
    f = must(build(f, 'coiler', { col: 0, row: 0 })); // 1
    f = must(build(f, 'fuser', { col: 1, row: 0 })); // 2 (pays 8 coils)
    f = must(connect(f, HUB, 1));
    f = must(connect(f, HUB, 2)); // fuser draws its sparks from the hub
    f = must(connect(f, 1, 2));
    f = must(connect(f, 2, HUB));

    const { factory, produced } = simulate(f, 3600);
    // The coiler (6 coils/min) is the bottleneck for the fuser (needs 8/min):
    // 3 cores/min for an hour, minus start-up.
    expect(produced.core).toBeGreaterThanOrEqual(175);
    expect(produced.core).toBeLessThanOrEqual(180);
    expect(factory.inventory.coil).toBe(0); // coils went to the fuser, not the hub
  });

  it('downstream back-pressure stalls the upstream machine', () => {
    let f = addResources(createFactory(), { spark: 1000, coil: 8 });
    f = must(build(f, 'coiler', { col: 0, row: 0 }));
    f = must(build(f, 'fuser', { col: 1, row: 0 }));
    f = must(connect(f, HUB, 1));
    f = must(connect(f, 1, 2)); // fuser gets coils but never sparks
    const { factory } = simulate(f, 3600);
    const [coiler, fuser] = factory.machines;
    expect(fuser.buffer.coil).toBe(4); // full
    expect(coiler.held).toBe(1); // stuck
    expect(factory.inventory.core).toBe(0);
  });
});

describe('simulate', () => {
  it('is the same whether run in one go or tick by tick', () => {
    const start = coilerLoop(500);
    const once = simulate(start, 437).factory;
    let stepped = start;
    for (let i = 0; i < 437; i++) stepped = simulate(stepped, 1).factory;
    expect(stepped).toEqual(once);
  });

  it('does not mutate its input and ignores non-positive time', () => {
    const f = coilerLoop(100);
    const snapshot = structuredClone(f);
    simulate(f, 100);
    expect(f).toEqual(snapshot);
    expect(simulate(f, 0).factory).toEqual(f);
    expect(simulate(f, -5).factory).toEqual(f);
  });
});

describe('drills', () => {
  function drillToHub(resource: 'spark' | 'coil'): Factory {
    let f = addResources(createFactory(), { spark: 40 });
    f = buildAt(f, 'drill', depositCell(f, resource));
    return must(connect(f, 1, HUB));
  }

  it('mine their deposit only while drills are active', () => {
    const f = drillToHub('spark');
    expect(simulate(f, 600).factory.inventory.spark).toBe(0);
    expect(simulate(f, 600, { drillsActive: true }).factory.inventory.spark).toBe(60);
    expect(simulate(drillToHub('coil'), 600, { drillsActive: true }).factory.inventory.coil).toBe(
      60,
    );
  });

  it('keep progress across inactive time', () => {
    const f = drillToHub('spark');
    let s = simulate(f, 7, { drillsActive: true }).factory;
    s = simulate(s, 1000).factory; // break: nothing happens
    expect(s.inventory.spark).toBe(0);
    s = simulate(s, 3, { drillsActive: true }).factory; // 7 + 3 = 10 s of work
    expect(s.inventory.spark).toBe(1);
  });
});

describe('machineStatus', () => {
  it('describes what a machine is doing', () => {
    let f = addResources(createFactory(), { spark: 100 });
    f = buildAt(f, 'coiler', { col: 0, row: 0 });
    expect(machineStatus(f, f.machines[0], false)).toBe('unlinked');
    f = must(connect(f, 1, HUB));
    expect(machineStatus(f, f.machines[0], false)).toBe('starved');
    f = must(connect(f, HUB, 1));
    f = simulate(f, 1).factory;
    expect(machineStatus(f, f.machines[0], false)).toBe('working');

    let d = addResources(createFactory(), { spark: 40 });
    d = must(connect(buildAt(d, 'drill', depositCell(d, 'spark')), 1, HUB));
    expect(machineStatus(d, d.machines[0], false)).toBe('waiting-focus');
  });
});
