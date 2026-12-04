import { describe, expect, it } from 'vitest';
import {
  addResources,
  BATTERY_CAPACITY,
  batteryCapacity,
  build,
  chargeBattery,
  connect,
  HUB,
} from './factory';
import { DEFAULT_TIMER_SETTINGS } from './timer';
import { at, buildAt, depositCell, must, plainCell, unlockAll } from './testing';
import {
  advanceWorld,
  BUILD_LOCKED,
  buildWindowRemainingMs,
  catchUp,
  commandWorld,
  createWorld,
  factoryAction,
  SET_BONUS,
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
  const coilerAt = (w: World) => factoryAction(w, T0, (f) => build(f, 'coiler', at(-1, -1)));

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
    const built = factoryAction(w, T0 + 26 * MIN, (f) => build(f, 'coiler', at(-1, -1)));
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

describe('catchUp (offline progress)', () => {
  const HOUR = 60 * MIN;

  /** A coiler fed from the hub with plenty of Sparks and a full battery. */
  function busyFactory(battery = BATTERY_CAPACITY): World {
    const w0 = createWorld(T0);
    let f = addResources(w0.factory, { spark: 100_000 });
    f = buildAt(f, 'coiler', plainCell(f));
    f = must(connect(f, HUB, 1));
    f = must(connect(f, 1, HUB));
    return { ...w0, factory: { ...f, battery } };
  }

  it('simulates the whole gap while the battery lasts', () => {
    const r = catchUp(busyFactory(), T0 + 2 * HOUR);
    expect(r.world.factory.inventory.coil).toBe(720); // 6/min * 120 min
    expect(r.world.factory.battery).toBe(BATTERY_CAPACITY - 2 * 3600);
    expect(r.report).toMatchObject({ awayMs: 2 * HOUR, capped: false, batteryRanOut: false });
  });

  it('the factory stops when the battery runs out', () => {
    const r = catchUp(busyFactory(3600), T0 + 20 * HOUR); // 1 h of charge
    expect(r.world.factory.inventory.coil).toBe(360);
    expect(r.world.factory.battery).toBe(0);
    expect(r.report).toMatchObject({ awayMs: 20 * HOUR, capped: false, batteryRanOut: true });
    expect(r.world.simulatedUntil).toBe(T0 + 20 * HOUR);
    // Still stopped afterwards
    expect(catchUp(r.world, T0 + 21 * HOUR).world.factory.inventory.coil).toBe(360);
  });

  it('only simulates up to the 48-hour safety guard', () => {
    const r = catchUp(busyFactory(), T0 + 72 * HOUR);
    expect(r.report).toMatchObject({ capped: true, simulatedMs: 48 * HOUR });
  });

  it('still moves the timer to now and pays for a focus that ended while away', () => {
    const w = commandWorld(busyFactory(), 'start', T0).world;
    const r = catchUp(w, T0 + 20 * HOUR);
    expect(r.world.timer).toMatchObject({ phase: 'focus', status: 'idle' });
    expect(r.report.focusCompleted).toBe(1);
    expect(r.world.completedFocusSessions).toBe(1);
  });

  it('reports inventory before and after', () => {
    const r = catchUp(busyFactory(), T0 + HOUR);
    expect(r.report.after.coil - r.report.before.coil).toBe(360);
    expect(r.report.after.spark).toBeLessThan(r.report.before.spark);
  });

  it('handles 8 hours of a 40-machine factory quickly', () => {
    const w0 = busyFactory();
    let f = { ...unlockAll(w0.factory), battery: BATTERY_CAPACITY };
    for (let i = 0; i < 39; i++) {
      f = buildAt(addResources(f, { spark: 20 }), 'coiler', plainCell(f));
      f = must(connect(f, HUB, f.nextId - 1));
      f = must(connect(f, f.nextId - 1, HUB));
    }
    const start = performance.now();
    catchUp({ ...w0, factory: f }, T0 + 8 * HOUR);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

describe('daily rules in the world', () => {
  const day = (d: number, h = 9) => new Date(2026, 11, d, h).getTime();

  function sessionAt(w: World, start: number): World {
    const started = commandWorld(w, 'start', start).world;
    return advanceWorld(started, start + 30 * MIN).world; // focus + break done
  }

  it('a streak boosts the focus reward and is announced', () => {
    let w = createWorld(day(1));
    w = sessionAt(w, day(1));
    expect(w.lastReward).toMatchObject({ sparks: 100, streak: 1, bonus: 0 });
    w = sessionAt(w, day(2));
    expect(w.lastReward).toMatchObject({ sparks: 110, streak: 2 });
    w = sessionAt(w, day(4)); // missed day 3
    expect(w.lastReward).toMatchObject({ sparks: 100, streak: 1 });
    expect(w.stats.bestStreak).toBe(2);
    expect(w.stats.rewardSparks).toBe(310);
  });

  it('the soft cap reduces rewards past 4 hours in a day', () => {
    // 5-minute long breaks so every session fits a 30-minute slot
    let w = createWorld(day(1, 6), { ...DEFAULT_TIMER_SETTINGS, longBreakMinutes: 5 });
    for (let i = 0; i < 9; i++) w = sessionAt(w, day(1, 6) + i * 30 * MIN); // 225 min
    w = sessionAt(w, day(1, 6) + 9 * 30 * MIN);
    // 15 full minutes + 10 at 25% = 17.5 min -> 70 sparks
    expect(w.lastReward).toMatchObject({ sparks: 70, softCapped: true });
    w = sessionAt(w, day(1, 6) + 10 * 30 * MIN);
    expect(w.lastReward?.sparks).toBe(25);
  });

  it('drills mine faster with a streak, and production is counted in stats', () => {
    let w = sessionAt(withDrill(), T0); // day 1 of a streak, drill mines 150
    expect(w.stats.produced.spark).toBe(150);
    const nextDay = T0 + 24 * 60 * MIN;
    w = commandWorld(w, 'start', nextDay).world;
    w = advanceWorld(w, nextDay + 10 * MIN).world;
    // +10% speed: 600 s * 1.1 / 10 s = 66 items
    expect(w.stats.produced.spark).toBe(150 + 66);
  });
});

describe('Pomodoro sets in the world', () => {
  it('the 4th session delivers the set bonus and opens a long build window', () => {
    const morning = new Date(2026, 11, 1, 9).getTime(); // stay within one day: no streak bonus
    let w = createWorld(morning);
    let t = morning;
    for (let i = 0; i < 4; i++) {
      w = commandWorld(w, 'start', t).world;
      t += 25 * MIN;
      w = advanceWorld(w, t).world;
      if (i < 3) {
        expect(w.lastReward?.setBonus).toBe(false);
        expect(buildWindowRemainingMs(w, t)).toBe(5 * MIN);
        t += 5 * MIN;
        w = advanceWorld(w, t).world;
      }
    }
    expect(w.lastReward?.setBonus).toBe(true);
    expect(w.factory.inventory).toEqual({ spark: 400, ...SET_BONUS_NO_SPARK });
    expect(w.stats.setsCompleted).toBe(1);
    expect(buildWindowRemainingMs(w, t)).toBe(15 * MIN);
  });
});

const SET_BONUS_NO_SPARK = { coil: SET_BONUS.coil, core: SET_BONUS.core };

describe('battery', () => {
  const HOUR = 60 * MIN;
  const morning = new Date(2026, 11, 1, 9).getTime();

  it('a completed focus charges 10 minutes of power per focus minute', () => {
    let w = { ...createWorld(morning), factory: { ...createWorld(morning).factory, battery: 0 } };
    w = commandWorld(w, 'start', morning).world;
    w = advanceWorld(w, morning + 25 * MIN).world;
    expect(w.factory.battery).toBe(25 * 600);
    expect(w.lastReward?.charge).toBe(25 * 600);
  });

  it('charge stops at capacity; Capacitors add 4 hours', () => {
    let f = createWorld(morning).factory;
    expect(chargeBattery({ ...f, battery: BATTERY_CAPACITY - 100 }, 5000)).toMatchObject({
      stored: 100,
    });
    f = { ...f, research: ['capacitors'] };
    expect(batteryCapacity(f)).toBe(BATTERY_CAPACITY + 4 * 3600);
  });

  it('an idle factory does not use power', () => {
    let f = createWorld(morning).factory;
    f = buildAt(addResources(f, { spark: 20 }), 'coiler', plainCell(f)); // no inputs
    const w = { ...createWorld(morning), factory: f };
    const r = advanceWorld(w, morning + 5 * HOUR).world;
    expect(r.factory.battery).toBe(f.battery);
  });

  it('drills keep mining during focus even with an empty battery', () => {
    let w = withDrill();
    w = { ...w, factory: { ...w.factory, battery: 0 } };
    w = commandWorld(w, 'start', T0).world;
    w = advanceWorld(w, T0 + 10 * MIN).world;
    expect(w.factory.inventory.spark).toBe(60);
  });
});
