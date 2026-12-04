import { describe, expect, it } from 'vitest';
import { DEFAULT_SEED, generateDeposits } from '../sim/deposits';
import { BATTERY_CAPACITY, connect, HUB } from '../sim/factory';
import { at, buildAt, must, richFactory } from '../sim/testing';
import { emptyStats } from '../sim/daily';
import { DEFAULT_TIMER_SETTINGS } from '../sim/timer';
import { commandWorld, createWorld, DEFAULT_PREFS, type World } from '../sim/world';
import { deserialize, SAVE_VERSION, serialize } from './format';

const T0 = 1_700_000_000_000;

function sampleWorld(): World {
  let f = buildAt(richFactory(), 'coiler', at(-1, -1));
  f = must(connect(f, HUB, 1));
  f = must(connect(f, 1, HUB));
  const w = commandWorld({ ...createWorld(T0), factory: f }, 'start', T0).world;
  return { ...w, completedFocusSessions: 3, buildWindowEnd: T0 - 1000 };
}

/** A save exactly as milestone 3 would have written it (format v1). */
const V1_SAVE = JSON.stringify({
  version: 1,
  savedAt: T0,
  world: {
    settings: { focusMinutes: 30, breakMinutes: 5 },
    timer: {
      phase: 'focus',
      status: 'paused',
      durationMs: 1_800_000,
      runStartedAt: null,
      elapsedBeforeRunMs: 600_000,
    },
    factory: {
      grid: { cols: 16, rows: 12 },
      hubCell: { col: 7, row: 5 },
      inventory: { spark: 12, coil: 3, core: 0 },
      machines: [
        {
          id: 1,
          kind: 'coiler',
          cell: { col: 0, row: 0 },
          output: 'hub',
          buffer: { spark: 2, coil: 0, core: 0 },
          progress: 4,
          held: 0,
        },
      ],
      hubOutputs: [1],
      nextId: 2,
    },
    completedFocusSessions: 2,
    simulatedUntil: T0,
  },
});

describe('save round trip', () => {
  it('loads exactly what was saved', () => {
    const w = sampleWorld();
    const r = deserialize(serialize(w, T0 + 5));
    expect(r).toEqual({ status: 'ok', world: w, savedAt: T0 + 5, migratedFrom: null });
  });

  it('writes the current version number', () => {
    expect(JSON.parse(serialize(sampleWorld(), T0)).version).toBe(SAVE_VERSION);
  });
});

describe('loading an older save (v1, milestone 3)', () => {
  const r = deserialize(V1_SAVE);

  it('upgrades to the current version', () => {
    expect(r.status).toBe('ok');
    if (r.status !== 'ok') return;
    expect(r.migratedFrom).toBe(1);
    expect(r.savedAt).toBe(T0);
  });

  it('keeps all v1 progress', () => {
    if (r.status !== 'ok') throw new Error(r.status);
    const w = r.world;
    expect(w.settings).toEqual({
      focusMinutes: 30,
      breakMinutes: 5,
      longBreakMinutes: 15,
      sessionsPerSet: 4,
    });
    expect(w.timer.status).toBe('paused');
    expect(w.timer.elapsedBeforeRunMs).toBe(600_000);
    expect(w.factory.inventory).toEqual({ spark: 12, coil: 3, core: 0 });
    expect(w.factory.machines[0]).toMatchObject({ id: 1, kind: 'coiler', progress: 4 });
    expect(w.factory.hubOutputs).toEqual([1]);
    expect(w.completedFocusSessions).toBe(2);
  });

  it('adds the fields introduced in later versions', () => {
    if (r.status !== 'ok') throw new Error(r.status);
    expect(r.world.buildWindowEnd).toBeNull();
    expect(r.world.factory.deposits).toEqual(
      generateDeposits({ cols: 16, rows: 12 }, { col: 7, row: 5 }, DEFAULT_SEED),
    );
    expect(r.world.stats).toEqual(emptyStats());
    expect(r.world.factory.land).toEqual({ col: 0, row: 0, cols: 16, rows: 12 });
  });

  it('round-trips after upgrading', () => {
    if (r.status !== 'ok') throw new Error(r.status);
    const again = deserialize(serialize(r.world, T0));
    expect(again.status === 'ok' && again.world).toEqual(r.world);
  });
});

/** A save as milestone 5 wrote it (format v2): no stats, prefs or lastReward. */
function v2Save(): string {
  const w = structuredClone(sampleWorld()) as Partial<World>;
  delete w.stats;
  delete w.prefs;
  delete w.lastReward;
  const settings = w.settings as Partial<World['settings']>;
  delete settings.longBreakMinutes;
  delete settings.sessionsPerSet;
  const timer = w.timer as Partial<World['timer']>;
  delete timer.longBreak;
  delete timer.setProgress;
  return JSON.stringify({ version: 2, savedAt: T0, world: w });
}

describe('loading an older save (v2, milestone 5)', () => {
  it('upgrades to the current version, keeping progress and adding stats and prefs', () => {
    const r = deserialize(v2Save());
    if (r.status !== 'ok') throw new Error(r.status);
    expect(r.migratedFrom).toBe(2);
    expect(r.world.completedFocusSessions).toBe(3);
    const { machines, inventory, hubOutputs } = sampleWorld().factory;
    expect(r.world.factory).toMatchObject({ machines, inventory, hubOutputs });
    expect(r.world.stats).toEqual(emptyStats());
    expect(r.world.prefs).toEqual(DEFAULT_PREFS);
    expect(r.world.lastReward).toBeNull();
  });
});

/** A save as the streak update wrote it (format v3): no Pomodoro sets yet. */
function v3Save(): string {
  const w = structuredClone(sampleWorld()) as unknown as Record<string, Record<string, unknown>>;
  delete w.settings.longBreakMinutes;
  delete w.settings.sessionsPerSet;
  delete w.timer.longBreak;
  delete w.timer.setProgress;
  delete w.stats.setsCompleted;
  return JSON.stringify({ version: 3, savedAt: T0, world: w });
}

describe('loading an older save (v3, before Pomodoro sets)', () => {
  it('upgrades with default set settings and a fresh set', () => {
    const r = deserialize(v3Save());
    if (r.status !== 'ok') throw new Error(r.status);
    expect(r.migratedFrom).toBe(3);
    expect(r.world.settings).toEqual(DEFAULT_TIMER_SETTINGS);
    expect(r.world.timer).toEqual(sampleWorld().timer);
    expect(r.world.stats.setsCompleted).toBe(0);
    const { machines, inventory, hubOutputs } = sampleWorld().factory;
    expect(r.world.factory).toMatchObject({ machines, inventory, hubOutputs });
  });
});

describe('loading an older save (v4, before land expansion)', () => {
  it('keeps the whole map owned', () => {
    const w = structuredClone(sampleWorld()) as unknown as Record<string, Record<string, unknown>>;
    delete w.factory.land;
    delete w.factory.landLevel;
    const r = deserialize(JSON.stringify({ version: 4, savedAt: T0, world: w }));
    if (r.status !== 'ok') throw new Error(r.status);
    expect(r.migratedFrom).toBe(4);
    expect(r.world.factory.land).toEqual({ col: 0, row: 0, cols: 20, rows: 14 });
    expect(r.world.factory.landLevel).toBe(0);
  });
});

describe('loading an older save (v5, before research)', () => {
  it('keeps every machine buildable', () => {
    const w = structuredClone(sampleWorld()) as unknown as Record<string, Record<string, unknown>>;
    delete w.factory.research;
    const r = deserialize(JSON.stringify({ version: 5, savedAt: T0, world: w }));
    if (r.status !== 'ok') throw new Error(r.status);
    expect(r.migratedFrom).toBe(5);
    expect(r.world.factory.research).toEqual(['twisting', 'smelting', 'kilns']);
  });
});

describe('loading an older save (v6, before the battery)', () => {
  it('starts with a full battery', () => {
    const w = structuredClone(sampleWorld()) as unknown as Record<string, Record<string, unknown>>;
    delete w.factory.battery;
    const r = deserialize(JSON.stringify({ version: 6, savedAt: T0, world: w }));
    if (r.status !== 'ok') throw new Error(r.status);
    expect(r.migratedFrom).toBe(6);
    expect(r.world.factory.battery).toBe(BATTERY_CAPACITY);
  });
});

describe('bad saves', () => {
  it('treats missing data as a new game', () => {
    expect(deserialize(null)).toEqual({ status: 'empty' });
    expect(deserialize('')).toEqual({ status: 'empty' });
  });

  it('rejects broken JSON, missing versions and unknown versions', () => {
    expect(deserialize('{not json').status).toBe('error');
    expect(deserialize('{"world":{}}').status).toBe('error');
    expect(deserialize('[1,2]').status).toBe('error');
    expect(deserialize(JSON.stringify({ version: 0, savedAt: T0, world: {} })).status).toBe(
      'error',
    );
  });

  it('refuses a save from a newer version instead of guessing', () => {
    const newer = JSON.stringify({ version: SAVE_VERSION + 1, savedAt: T0, world: {} });
    expect(deserialize(newer)).toEqual({
      status: 'error',
      reason: `Save is from a newer version (v${SAVE_VERSION + 1}).`,
    });
  });

  it('rejects damaged worlds', () => {
    const good = JSON.parse(serialize(sampleWorld(), T0));
    // Damaging raw JSON on purpose, so this one is deliberately untyped.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const damage = (fn: (s: Record<string, any>) => void) => {
      const s = structuredClone(good);
      fn(s);
      return deserialize(JSON.stringify(s)).status;
    };
    expect(damage(() => {})).toBe('ok');
    expect(damage((s) => (s.world.factory.inventory.spark = -5))).toBe('error');
    expect(damage((s) => (s.world.factory.machines[0].kind = 'teleporter'))).toBe('error');
    expect(damage((s) => (s.world.timer.phase = 'nap'))).toBe('error');
    expect(damage((s) => delete s.world.factory.deposits)).toBe('error');
    expect(damage((s) => (s.world.simulatedUntil = 'yesterday'))).toBe('error');
    expect(damage((s) => delete s.world.stats)).toBe('error');
    expect(damage((s) => (s.world.prefs.sound = 'loud'))).toBe('error');
    expect(damage((s) => (s.world.factory.research = ['teleportation']))).toBe('error');
    expect(damage((s) => (s.world.factory.battery = -1))).toBe('error');
  });

  it('reports a v1 save that cannot be upgraded', () => {
    const broken = JSON.stringify({ version: 1, savedAt: T0, world: null });
    expect(deserialize(broken).status).toBe('error');
  });
});
