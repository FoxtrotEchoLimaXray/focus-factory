import { describe, expect, it } from 'vitest';
import { addResources, build, connect, HUB } from './factory';
import { buildAt, depositCell, must, plainCell } from './testing';
import {
  advanceWorld,
  BUILD_LOCKED,
  buildWindowRemainingMs,
  commandWorld,
  createWorld,
  factoryAction,
  type World,
} from './world';

const MIN = 60_000;
const T0 = 1_700_000_000_000;

/** A world with a Spark drill feeding the hub, plus `sparks` extra in the hub. */
function withDrill(sparks = 0): World {
  const w = createWorld(T0);
  let f = addResources(w.factory, { spark: 40 + sparks });
  f = buildAt(f, 'drill', depositCell(f, 'spark'));
  f = must(connect(f, 1, HUB));
  return { ...w, factory: f };
}

describe('advanceWorld', () => {
  it('drills mine during a running focus and stop exactly when it ends', () => {
    let w = commandWorld(withDrill(), 'start', T0).world;
    w = advanceWorld(w, T0 + 10 * MIN).world;
    expect(w.factory.inventory.spark).toBe(60); // 6 per minute

    // One call covering the end of focus and the whole break
    const r = advanceWorld(w, T0 + 40 * MIN);
    expect(r.events.map((e) => e.type)).toEqual(['focusCompleted', 'breakCompleted']);
    expect(r.world.factory.inventory.spark).toBe(150 + 100); // 25 min of drilling + reward
  });

  it('drills do not mine while paused or idle', () => {
    let w = advanceWorld(withDrill(), T0 + 30 * MIN).world; // idle
    expect(w.factory.inventory.spark).toBe(0);
    w = commandWorld(w, 'start', T0 + 30 * MIN).world;
    w = commandWorld(w, 'pause', T0 + 35 * MIN).world;
    w = advanceWorld(w, T0 + 90 * MIN).world;
    expect(w.factory.inventory.spark).toBe(30); // only the 5 running minutes
  });

  it('the same total arrives whether checked every second or once, hours later', () => {
    const start = commandWorld(withDrill(), 'start', T0).world;
    const once = advanceWorld(start, T0 + 8 * 60 * MIN).world;
    let stepped = start;
    for (let t = T0; t <= T0 + 40 * MIN; t += 1000) stepped = advanceWorld(stepped, t).world;
    stepped = advanceWorld(stepped, T0 + 8 * 60 * MIN).world;
    expect(stepped.factory).toEqual(once.factory);
    expect(once.completedFocusSessions).toBe(1);
  });

  it('the focus reward lands when focus ends, so machines use it during the break', () => {
    const w0 = createWorld(T0);
    let f = buildAt(addResources(w0.factory, { spark: 20 }), 'coiler', plainCell(w0.factory));
    f = must(connect(f, HUB, 1));
    f = must(connect(f, 1, HUB));
    let w: World = { ...w0, factory: f }; // 0 sparks left
    w = commandWorld(w, 'start', T0).world;

    // App closed for the whole focus + break; caught up in a single call.
    w = advanceWorld(w, T0 + 30 * MIN).world;
    // The coiler had nothing during focus, then 5 min (30 crafts) with the reward.
    expect(w.factory.inventory.coil).toBe(30);
    expect(w.factory.inventory.spark).toBe(100 - 60 - 4); // minus crafts, minus buffer
  });

  it('a clock jumping backwards does not simulate or crash', () => {
    const w = commandWorld(withDrill(), 'start', T0).world;
    const back = advanceWorld(w, T0 - 10 * MIN).world;
    expect(back.factory.inventory.spark).toBe(0);
    expect(back.simulatedUntil).toBe(T0 - 10 * MIN);
  });
});

describe('build window', () => {
  const coilerAt = (w: World) =>
    factoryAction(w, T0, (f) => build(f, 'coiler', { col: 0, row: 0 }));

  function afterFocus(): World {
    const w = commandWorld(createWorld(T0), 'start', T0).world;
    return advanceWorld(w, T0 + 25 * MIN).world; // break running, 100 sparks
  }

  it('is closed at the start and during focus', () => {
    const w = createWorld(T0);
    expect(buildWindowRemainingMs(w, T0)).toBe(0);
    expect(coilerAt(w)).toEqual({ ok: false, reason: BUILD_LOCKED });
    const focusing = commandWorld(w, 'start', T0).world;
    expect(buildWindowRemainingMs(focusing, T0 + MIN)).toBe(0);
  });

  it('opens for the break length after a completed focus', () => {
    const w = afterFocus();
    expect(buildWindowRemainingMs(w, T0 + 25 * MIN)).toBe(5 * MIN);
    expect(buildWindowRemainingMs(w, T0 + 29 * MIN)).toBe(MIN);
    const built = factoryAction(w, T0 + 26 * MIN, (f) => build(f, 'coiler', { col: 0, row: 0 }));
    expect(built.ok).toBe(true);
    const late = advanceWorld(w, T0 + 30 * MIN).world;
    expect(buildWindowRemainingMs(late, T0 + 30 * MIN)).toBe(0);
  });

  it('does not open when focus is skipped', () => {
    let w = commandWorld(createWorld(T0), 'start', T0).world;
    w = commandWorld(w, 'skip', T0 + MIN).world;
    expect(w.timer.phase).toBe('break');
    expect(buildWindowRemainingMs(w, T0 + MIN)).toBe(0);
  });

  it('is not extended by pausing the break', () => {
    let w = afterFocus();
    w = commandWorld(w, 'pause', T0 + 26 * MIN).world;
    expect(buildWindowRemainingMs(w, T0 + 29 * MIN)).toBe(MIN);
    expect(buildWindowRemainingMs(w, T0 + 31 * MIN)).toBe(0);
  });

  it('closes when the break is skipped, and a skipped focus cannot reopen it', () => {
    let w = commandWorld(afterFocus(), 'skip', T0 + 26 * MIN).world; // to focus
    w = commandWorld(w, 'start', T0 + 26 * MIN).world;
    w = commandWorld(w, 'skip', T0 + 27 * MIN).world; // back to a break
    expect(buildWindowRemainingMs(w, T0 + 27 * MIN)).toBe(0);
  });
});
