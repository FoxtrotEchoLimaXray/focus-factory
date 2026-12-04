/**
 * Versioned save format. Pure: no storage access here.
 *
 *   v1  milestone 3 shape: no map deposits, no build window
 *   v2  adds factory.deposits and world.buildWindowEnd
 *   v3  adds world.stats, world.prefs and world.lastReward
 *   v4  Pomodoro sets: settings.longBreakMinutes/sessionsPerSet,
 *       timer.longBreak/setProgress, stats.setsCompleted, lastReward.setBonus
 *   v5  land: factory.land and factory.landLevel (older maps are fully owned)
 *   v6  research: factory.research (older saves get the machine unlocks)
 *   v7  energy: factory.battery and lastReward.charge (older saves start full)
 *
 * To change the format: bump SAVE_VERSION, add a migration from the previous
 * version, and add a test that loads a save of the previous version.
 */
import { generateDeposits, DEFAULT_SEED } from '../sim/deposits';
import { BATTERY_CAPACITY } from '../sim/factory';
import { MACHINE_KINDS } from '../sim/machines';
import { RESEARCH_IDS } from '../sim/research';
import { RESOURCES } from '../sim/resources';
import { emptyStats } from '../sim/daily';
import { DEFAULT_PREFS, type World } from '../sim/world';

export const SAVE_VERSION = 7;

export interface SaveFile {
  version: number;
  savedAt: number;
  world: World;
}

export type LoadResult =
  | { status: 'empty' }
  | { status: 'ok'; world: World; savedAt: number; migratedFrom: number | null }
  | { status: 'error'; reason: string };

export function serialize(world: World, now: number): string {
  const file: SaveFile = { version: SAVE_VERSION, savedAt: now, world };
  return JSON.stringify(file);
}

type Json = Record<string, unknown>;

/** migrations[n] upgrades a version-n save object to version n+1. */
const migrations: Record<number, (save: Json) => Json> = {
  1: (save) => {
    const world = save.world as Json;
    const factory = world.factory as Json;
    const grid = factory.grid as { cols: number; rows: number };
    const hubCell = factory.hubCell as { col: number; row: number };
    return {
      ...save,
      version: 2,
      world: {
        ...world,
        buildWindowEnd: null,
        factory: { ...factory, deposits: generateDeposits(grid, hubCell, DEFAULT_SEED) },
      },
    };
  },
  2: (save) => {
    const world = save.world as Json;
    return {
      ...save,
      version: 3,
      world: {
        ...world,
        // Earlier sessions weren't dated, so daily history starts empty.
        stats: emptyStats(),
        prefs: DEFAULT_PREFS,
        lastReward: null,
      },
    };
  },
  3: (save) => {
    const world = save.world as Json;
    const lastReward = world.lastReward as Json | null;
    return {
      ...save,
      version: 4,
      world: {
        ...world,
        settings: { ...(world.settings as Json), longBreakMinutes: 15, sessionsPerSet: 4 },
        timer: { ...(world.timer as Json), longBreak: false, setProgress: 0 },
        stats: { ...(world.stats as Json), setsCompleted: 0 },
        lastReward: lastReward && { ...lastReward, setBonus: false },
      },
    };
  },
  4: (save) => {
    const world = save.world as Json;
    const factory = world.factory as Json;
    const grid = factory.grid as { cols: number; rows: number };
    return {
      ...save,
      version: 5,
      world: {
        ...world,
        // Maps from before land expansion stay fully owned: nobody loses tiles.
        factory: {
          ...factory,
          land: { col: 0, row: 0, cols: grid.cols, rows: grid.rows },
          landLevel: 0,
        },
      },
    };
  },
  5: (save) => {
    const world = save.world as Json;
    return {
      ...save,
      version: 6,
      world: {
        ...world,
        // Every machine was buildable before research existed: keep it that way.
        factory: { ...(world.factory as Json), research: ['twisting', 'smelting', 'kilns'] },
      },
    };
  },
  6: (save) => {
    const world = save.world as Json;
    const lastReward = world.lastReward as Json | null;
    return {
      ...save,
      version: 7,
      world: {
        ...world,
        // A full battery, so existing factories keep running after the update.
        factory: { ...(world.factory as Json), battery: BATTERY_CAPACITY },
        lastReward: lastReward && { ...lastReward, charge: 0 },
      },
    };
  },
};

export function deserialize(raw: string | null): LoadResult {
  if (raw === null || raw === '') return { status: 'empty' };

  let save: unknown;
  try {
    save = JSON.parse(raw);
  } catch {
    return { status: 'error', reason: 'Save data is not valid JSON.' };
  }
  if (!isObj(save) || !isInt(save.version) || !isNum(save.savedAt)) {
    return { status: 'error', reason: 'Save data has no version.' };
  }

  const from = save.version;
  if (from > SAVE_VERSION) {
    return { status: 'error', reason: `Save is from a newer version (v${from}).` };
  }
  if (from < 1) return { status: 'error', reason: `Unknown save version v${from}.` };

  let current: Json = save;
  try {
    for (let v = from; v < SAVE_VERSION; v++) current = migrations[v](current);
  } catch {
    return { status: 'error', reason: `Could not upgrade save from v${from}.` };
  }

  if (!isWorld(current.world)) {
    return { status: 'error', reason: 'Save data is damaged.' };
  }
  return {
    status: 'ok',
    world: current.world,
    savedAt: save.savedAt as number,
    migratedFrom: from === SAVE_VERSION ? null : from,
  };
}

// ---- structural validation (hand-written, to avoid a schema dependency) ----

function isObj(x: unknown): x is Json {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}
function isNum(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}
function isInt(x: unknown): x is number {
  return Number.isInteger(x);
}
function isCell(x: unknown): boolean {
  return isObj(x) && isInt(x.col) && isInt(x.row);
}
function isInventory(x: unknown): boolean {
  return isObj(x) && RESOURCES.every((r) => isNum(x[r]) && (x[r] as number) >= 0);
}
function isNodeId(x: unknown): boolean {
  return x === 'hub' || isInt(x);
}

function isMachine(x: unknown): boolean {
  return (
    isObj(x) &&
    isInt(x.id) &&
    MACHINE_KINDS.includes(x.kind as never) &&
    isCell(x.cell) &&
    (x.output === null || isNodeId(x.output)) &&
    isInventory(x.buffer) &&
    (x.progress === null || isNum(x.progress)) &&
    isInt(x.held)
  );
}

function isStats(x: unknown): boolean {
  return (
    isObj(x) &&
    isObj(x.days) &&
    Object.values(x.days).every((d) => isObj(d) && isNum(d.focusMinutes) && isInt(d.sessions)) &&
    isNum(x.totalFocusMinutes) &&
    isInt(x.bestStreak) &&
    isNum(x.rewardSparks) &&
    isInventory(x.produced) &&
    isInt(x.setsCompleted)
  );
}

function isWorld(x: unknown): x is World {
  if (!isObj(x)) return false;
  const { settings, timer, factory, prefs, lastReward } = x;
  return (
    isStats(x.stats) &&
    isObj(prefs) &&
    typeof prefs.sound === 'boolean' &&
    isNum(prefs.volume) &&
    (lastReward === null || (isObj(lastReward) && isNum(lastReward.sparks))) &&
    isObj(settings) &&
    isNum(settings.focusMinutes) &&
    isNum(settings.breakMinutes) &&
    isNum(settings.longBreakMinutes) &&
    isInt(settings.sessionsPerSet) &&
    isObj(timer) &&
    (timer.phase === 'focus' || timer.phase === 'break') &&
    ['idle', 'running', 'paused'].includes(timer.status as string) &&
    isNum(timer.durationMs) &&
    (timer.runStartedAt === null || isNum(timer.runStartedAt)) &&
    isNum(timer.elapsedBeforeRunMs) &&
    typeof timer.longBreak === 'boolean' &&
    isInt(timer.setProgress) &&
    isObj(factory) &&
    isObj(factory.grid) &&
    isInt(factory.grid.cols) &&
    isInt(factory.grid.rows) &&
    isCell(factory.hubCell) &&
    isObj(factory.land) &&
    [factory.land.col, factory.land.row, factory.land.cols, factory.land.rows].every(isInt) &&
    isInt(factory.landLevel) &&
    isNum(factory.battery) &&
    factory.battery >= 0 &&
    Array.isArray(factory.research) &&
    factory.research.every((r) => RESEARCH_IDS.includes(r as never)) &&
    Array.isArray(factory.deposits) &&
    factory.deposits.every(
      (d) => isObj(d) && isCell(d.cell) && RESOURCES.includes(d.resource as never),
    ) &&
    isInventory(factory.inventory) &&
    Array.isArray(factory.machines) &&
    factory.machines.every(isMachine) &&
    Array.isArray(factory.hubOutputs) &&
    factory.hubOutputs.every(isInt) &&
    isInt(factory.nextId) &&
    isInt(x.completedFocusSessions) &&
    isNum(x.simulatedUntil) &&
    (x.buildWindowEnd === null || isNum(x.buildWindowEnd))
  );
}
