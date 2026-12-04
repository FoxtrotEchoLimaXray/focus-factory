import { writable, type Readable } from 'svelte/store';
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
  /** Focus sessions completed since the app opened (persisted in milestone 5). */
  completedFocusSessions: number;
}

export const TICK_MS = 1000;

/**
 * Owns the game state and runs the fixed 1 Hz simulation tick.
 * The interval only *triggers* a recompute from the clock; it never counts.
 */
export class Game {
  private readonly store = writable<GameState>({
    settings: DEFAULT_TIMER_SETTINGS,
    timer: createTimer(DEFAULT_TIMER_SETTINGS),
    completedFocusSessions: 0,
  });
  readonly state: Readable<GameState> = { subscribe: this.store.subscribe };

  private intervalId: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly clock: () => number = Date.now) {}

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
    this.store.update((g) => {
      const r = advance(g.timer, g.settings, this.clock());
      return this.applyEvents({ ...g, timer: r.state }, r.events);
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

  private applyEvents(g: GameState, events: TimerEvent[]): GameState {
    let completed = g.completedFocusSessions;
    for (const e of events) {
      if (e.type === 'focusCompleted') completed++;
      // Milestone 3: focusCompleted grants the base resource here.
    }
    return completed === g.completedFocusSessions ? g : { ...g, completedFocusSessions: completed };
  }
}
