import { get, writable, type Readable } from 'svelte/store';
import type { Cell } from '../sim/grid';
import {
  addResources,
  build,
  connect,
  createFactory,
  type Factory,
  type NodeId,
  type Result,
} from '../sim/factory';
import { sparksForFocus, type MachineKind } from '../sim/machines';
import { simulate } from '../sim/production';
import {
  advance,
  applySettings,
  createTimer,
  dispatch,
  DEFAULT_TIMER_SETTINGS,
  sanitizeSettings,
  type TimerCommand,
  type TimerEvent,
  type TimerSettings,
  type TimerState,
} from '../sim/timer';

export interface GameState {
  settings: TimerSettings;
  timer: TimerState;
  factory: Factory;
  /** Focus sessions completed since the app opened (persisted in milestone 5). */
  completedFocusSessions: number;
  /** Timestamp up to which the factory has been simulated (whole seconds). */
  simulatedUntil: number;
}

export const TICK_MS = 1000;

/**
 * Owns the game state and runs the fixed 1 Hz simulation tick.
 * The interval only *triggers* a recompute from the clock; it never counts.
 */
export class Game {
  private readonly store;
  readonly state: Readable<GameState>;

  private intervalId: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly clock: () => number = Date.now) {
    this.store = writable<GameState>({
      settings: DEFAULT_TIMER_SETTINGS,
      timer: createTimer(DEFAULT_TIMER_SETTINGS),
      factory: createFactory(),
      completedFocusSessions: 0,
      simulatedUntil: clock(),
    });
    this.state = { subscribe: this.store.subscribe };
  }

  startLoop(): void {
    this.tick();
    this.intervalId = setInterval(() => this.tick(), TICK_MS);
    // Browsers throttle timers in hidden tabs; catch up as soon as we're visible.
    document.addEventListener('visibilitychange', this.onVisible);
  }

  stopLoop(): void {
    clearInterval(this.intervalId);
    document.removeEventListener('visibilitychange', this.onVisible);
  }

  private readonly onVisible = () => {
    if (document.visibilityState === 'visible') this.tick();
  };

  tick(): void {
    const now = this.clock();
    this.store.update((g) => {
      const r = advance(g.timer, g.settings, now);
      return this.runFactory(this.applyEvents({ ...g, timer: r.state }, r.events), now);
    });
  }

  command(cmd: TimerCommand): void {
    this.store.update((g) => {
      const r = dispatch(g.timer, g.settings, cmd, this.clock());
      return this.applyEvents({ ...g, timer: r.state }, r.events);
    });
  }

  setSettings(settings: TimerSettings): void {
    this.store.update((g) => {
      const s = sanitizeSettings(settings);
      return { ...g, settings: s, timer: applySettings(g.timer, s) };
    });
  }

  // Factory actions. Milestone 4 restricts these to breaks and adds the grid UI.

  build(kind: MachineKind, cell: Cell): Result<Factory> {
    return this.updateFactory((f) => build(f, kind, cell));
  }

  connect(from: NodeId, to: NodeId): Result<Factory> {
    return this.updateFactory((f) => connect(f, from, to));
  }

  private updateFactory(action: (f: Factory) => Result<Factory>): Result<Factory> {
    const r = action(get(this.store).factory);
    if (r.ok) this.store.update((g) => ({ ...g, factory: r.value }));
    return r;
  }

  /** Simulate every whole second that has passed since the last run. */
  private runFactory(g: GameState, now: number): GameState {
    if (now < g.simulatedUntil) return { ...g, simulatedUntil: now }; // clock went back
    const seconds = Math.floor((now - g.simulatedUntil) / TICK_MS);
    if (seconds === 0) return g;
    return {
      ...g,
      factory: simulate(g.factory, seconds).factory,
      simulatedUntil: g.simulatedUntil + seconds * TICK_MS,
    };
  }

  private applyEvents(g: GameState, events: TimerEvent[]): GameState {
    let next = g;
    for (const e of events) {
      if (e.type === 'focusCompleted') {
        next = {
          ...next,
          completedFocusSessions: next.completedFocusSessions + 1,
          factory: addResources(next.factory, { spark: sparksForFocus(e.durationMs) }),
        };
      }
    }
    return next;
  }
}
