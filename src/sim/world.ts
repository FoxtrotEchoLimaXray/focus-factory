/**
 * The whole game state and how it moves through time. Pure functions only.
 *
 * Timer events split the timeline into segments so the factory sees each
 * moment correctly: drills mine only while focus runs, and a focus reward
 * lands at the moment the session ended, even if we're catching up hours
 * later. Live play and offline catch-up both go through advanceWorld().
 */
import {
  addResources,
  CHARGE_PER_FOCUS_MINUTE,
  chargeBattery,
  createFactory,
  effects,
  type Factory,
  type Result,
} from './factory';
import {
  addProduced,
  DAILY_FULL_MINUTES,
  dayKey,
  drillRate,
  emptyStats,
  recordSession,
  streakBonus,
  streakFor,
  type Stats,
} from './daily';
import { SPARKS_PER_FOCUS_MINUTE } from './machines';
import type { Inventory } from './resources';
import { simulate } from './production';
import {
  advance,
  applySettings,
  createTimer,
  DEFAULT_TIMER_SETTINGS,
  dispatch,
  phaseDurationMs,
  sanitizeSettings,
  type TimerCommand,
  type TimerEvent,
  type TimerSettings,
  type TimerState,
} from './timer';

export interface World {
  settings: TimerSettings;
  timer: TimerState;
  factory: Factory;
  completedFocusSessions: number;
  /** Timestamp up to which the factory has been simulated, in whole seconds. */
  simulatedUntil: number;
  /**
   * When the current build window closes. It opens only when a focus session
   * completes and lasts the break's length; pausing the break does not extend it.
   */
  buildWindowEnd: number | null;
  stats: Stats;
  prefs: Prefs;
  /** The most recent focus reward, for the UI to announce. */
  lastReward: RewardInfo | null;
}

export interface Prefs {
  sound: boolean;
  /** 0..1 */
  volume: number;
}

export const DEFAULT_PREFS: Prefs = { sound: true, volume: 0.6 };

export interface RewardInfo {
  at: number;
  sparks: number;
  streak: number;
  /** Streak bonus applied, e.g. 0.2 for +20%. */
  bonus: number;
  /** True if part of the session was past the daily full-reward amount. */
  softCapped: boolean;
  /** True if this session completed a Pomodoro set (supply crate delivered). */
  setBonus: boolean;
  /** Seconds of factory power added to the battery. */
  charge: number;
}

/** Delivered when a Pomodoro set (e.g. 4 focus sessions) is completed. */
export const SET_BONUS: Inventory = { spark: 0, coil: 10, core: 2 };

/** The set crate, after research. */
export function crate(f: Factory): Inventory {
  const m = effects(f).crateMultiplier;
  return { spark: SET_BONUS.spark * m, coil: SET_BONUS.coil * m, core: SET_BONUS.core * m };
}

export interface WorldResult {
  world: World;
  events: TimerEvent[];
}

export const TICK_MS = 1000;

export function createWorld(now: number, settings = DEFAULT_TIMER_SETTINGS): World {
  return {
    settings,
    timer: createTimer(settings),
    factory: createFactory(),
    completedFocusSessions: 0,
    simulatedUntil: now,
    buildWindowEnd: null,
    stats: emptyStats(),
    prefs: DEFAULT_PREFS,
    lastReward: null,
  };
}

export function isFocusRunning(t: TimerState): boolean {
  return t.phase === 'focus' && t.status === 'running';
}

/** Run the factory for every whole second between simulatedUntil and `until`. */
function runFactory(w: World, until: number, drillsActive: boolean): World {
  const seconds = Math.floor((until - w.simulatedUntil) / TICK_MS);
  if (seconds <= 0) return w;
  // Streak boost and daily cap for drills, as of the start of this stretch.
  const bonus = 1 + effects(w.factory).drillBonus;
  const rate = drillsActive ? drillRate(w.stats, dayKey(w.simulatedUntil)) * bonus : 0;
  const r = simulate(w.factory, seconds, { drillsActive, drillRate: rate });
  return {
    ...w,
    factory: r.factory,
    stats: addProduced(w.stats, r.produced),
    simulatedUntil: w.simulatedUntil + seconds * TICK_MS,
  };
}

function rewardFocus(w: World, at: number, durationMs: number): World {
  const key = dayKey(at);
  const minutes = durationMs / 60_000;
  const before = w.stats.days[key]?.focusMinutes ?? 0;
  const streak = streakFor(w.stats, key);
  const { stats, rewardMinutes } = recordSession(w.stats, key, minutes);
  const lens = 1 + effects(w.factory).rewardBonus;
  const sparks = Math.floor(rewardMinutes * SPARKS_PER_FOCUS_MINUTE * lens);
  const charged = chargeBattery(w.factory, rewardMinutes * CHARGE_PER_FOCUS_MINUTE);
  return {
    ...w,
    completedFocusSessions: w.completedFocusSessions + 1,
    factory: addResources(charged.factory, { spark: sparks }),
    stats: { ...stats, rewardSparks: stats.rewardSparks + sparks },
    lastReward: {
      at,
      sparks,
      streak,
      bonus: streakBonus(streak),
      softCapped: before + minutes > DAILY_FULL_MINUTES,
      setBonus: false,
      charge: charged.stored,
    },
  };
}

function applyEvent(w: World, e: TimerEvent): World {
  switch (e.type) {
    case 'focusCompleted': {
      let next = rewardFocus(w, e.at, e.durationMs);
      if (e.completesSet) {
        next = {
          ...next,
          factory: addResources(next.factory, crate(next.factory)),
          stats: { ...next.stats, setsCompleted: next.stats.setsCompleted + 1 },
          lastReward: next.lastReward && { ...next.lastReward, setBonus: true },
        };
      }
      // The build window lasts as long as the break that follows: long after a set.
      return {
        ...next,
        buildWindowEnd: e.at + phaseDurationMs(w.settings, 'break', e.completesSet),
      };
    }
    case 'skipped':
      // Skipping a focus must not open a window; skipping a break closes it.
      return { ...w, buildWindowEnd: null };
    case 'breakCompleted':
      return w;
  }
}

/** Bring the timer and the factory up to `now`. */
export function advanceWorld(w: World, now: number): WorldResult {
  // If the clock went backwards, don't simulate; restart from the new time.
  let world = now < w.simulatedUntil ? { ...w, simulatedUntil: now } : w;

  // Before the first event the timer is as it was; every timer event leads
  // out of a running focus (focus never starts by itself), so after it drills stop.
  let drillsActive = isFocusRunning(world.timer);
  const { state, events } = advance(world.timer, world.settings, now);
  world = { ...world, timer: state };

  for (const e of events) {
    world = applyEvent(runFactory(world, e.at, drillsActive), e);
    drillsActive = false;
  }
  return { world: runFactory(world, now, drillsActive), events };
}

/** Catch up to `now`, then apply a player command (start/pause/reset/skip). */
export function commandWorld(w: World, cmd: TimerCommand, now: number): WorldResult {
  const caughtUp = advanceWorld(w, now);
  const { state, events } = dispatch(caughtUp.world.timer, caughtUp.world.settings, cmd, now);
  let world: World = { ...caughtUp.world, timer: state };
  for (const e of events) world = applyEvent(world, e);
  return { world, events: [...caughtUp.events, ...events] };
}

export function setWorldSettings(w: World, settings: TimerSettings): World {
  const s = sanitizeSettings(settings);
  return { ...w, settings: s, timer: applySettings(w.timer, s) };
}

export function setPrefs(w: World, prefs: Prefs): World {
  return { ...w, prefs: { sound: prefs.sound, volume: Math.min(1, Math.max(0, prefs.volume)) } };
}

export const BUILD_LOCKED = 'Building opens during the break after a completed focus session.';

/** Milliseconds left to build; 0 when the window is closed. */
export function buildWindowRemainingMs(w: World, now: number): number {
  if (w.timer.phase !== 'break' || w.buildWindowEnd === null) return 0;
  return Math.max(0, w.buildWindowEnd - now);
}

/** Apply a factory change (build/move/remove/link) if the build window is open. */
export function factoryAction(
  w: World,
  now: number,
  action: (f: Factory) => Result<Factory>,
): Result<World> {
  if (buildWindowRemainingMs(w, now) <= 0) return { ok: false, reason: BUILD_LOCKED };
  const r = action(w.factory);
  return r.ok ? { ok: true, value: { ...w, factory: r.value } } : r;
}

/**
 * Safety guard for very long absences. The battery is what really limits
 * offline production; this only bounds how much time we ever simulate.
 */
export const OFFLINE_CAP_MS = 48 * 60 * 60 * 1000;

export interface CatchUpReport {
  /** Real time since the world was last brought up to date. */
  awayMs: number;
  /** How much of that the factory actually simulated (<= the cap). */
  simulatedMs: number;
  capped: boolean;
  /** The battery was charged when the gap began and empty at the end. */
  batteryRanOut: boolean;
  before: Inventory;
  after: Inventory;
  focusCompleted: number;
}

/**
 * advanceWorld() with the offline cap. Used on app start and on every tick, so
 * a reopened app and a laptop waking from sleep behave the same way.
 * The timer always moves to the real `now` (it's timestamp based); only the
 * factory simulation is limited. Timer events past the cap still apply, so a
 * focus session that finished while away still pays its reward.
 */
export function catchUp(
  w: World,
  now: number,
  capMs = OFFLINE_CAP_MS,
): WorldResult & { report: CatchUpReport } {
  const awayMs = Math.max(0, now - w.simulatedUntil);
  const limit = w.simulatedUntil + capMs;

  let result: WorldResult;
  if (now <= limit) {
    result = advanceWorld(w, now);
  } else {
    const first = advanceWorld(w, limit);
    // Skip the factory past the rest of the gap, then let the timer catch up.
    const second = advanceWorld({ ...first.world, simulatedUntil: now }, now);
    result = { world: second.world, events: [...first.events, ...second.events] };
  }

  return {
    ...result,
    report: {
      awayMs,
      simulatedMs: Math.min(awayMs, capMs),
      capped: awayMs > capMs,
      batteryRanOut: w.factory.battery > 0 && result.world.factory.battery <= 0,
      before: w.factory.inventory,
      after: result.world.factory.inventory,
      focusCompleted: result.events.filter((e) => e.type === 'focusCompleted').length,
    },
  };
}
