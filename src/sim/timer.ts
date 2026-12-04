/**
 * Pomodoro timer as pure functions over timestamps.
 *
 * Nothing here counts down. The state stores *when* the current run started and
 * how much time had already elapsed before it (to support pause). Remaining
 * time is always derived from `now`, so a throttled background tab or a closed
 * app can never drift: the next call simply sees a later clock.
 */

export type Phase = 'focus' | 'break';
export type TimerStatus = 'idle' | 'running' | 'paused';

export interface TimerSettings {
  focusMinutes: number;
  breakMinutes: number;
  /** Break after every `sessionsPerSet`-th completed focus session. */
  longBreakMinutes: number;
  sessionsPerSet: number;
}

export const DEFAULT_TIMER_SETTINGS: TimerSettings = {
  focusMinutes: 25,
  breakMinutes: 5,
  longBreakMinutes: 15,
  sessionsPerSet: 4,
};

export const LIMITS = {
  focusMinutes: { min: 1, max: 120 },
  breakMinutes: { min: 1, max: 60 },
  longBreakMinutes: { min: 1, max: 60 },
  sessionsPerSet: { min: 2, max: 8 },
} as const;

export interface TimerState {
  phase: Phase;
  status: TimerStatus;
  /** Duration of the current phase, locked in when the phase began. */
  durationMs: number;
  /** Timestamp the current running stretch began; null unless running. */
  runStartedAt: number | null;
  /** Time already spent in this phase before the current running stretch. */
  elapsedBeforeRunMs: number;
  /** True during the long break that ends a set. */
  longBreak: boolean;
  /** Completed focus sessions in the current set (resets when a set completes). */
  setProgress: number;
}

export type TimerEvent =
  | { type: 'focusCompleted'; at: number; durationMs: number; completesSet: boolean }
  | { type: 'breakCompleted'; at: number }
  | { type: 'skipped'; phase: Phase; at: number };

export type TimerCommand = 'start' | 'pause' | 'reset' | 'skip';

export interface TimerResult {
  state: TimerState;
  events: TimerEvent[];
}

const MINUTE = 60_000;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function sanitizeSettings(s: TimerSettings): TimerSettings {
  const field = (k: keyof TimerSettings) =>
    clamp(s[k] ?? DEFAULT_TIMER_SETTINGS[k], LIMITS[k].min, LIMITS[k].max);
  return {
    focusMinutes: field('focusMinutes'),
    breakMinutes: field('breakMinutes'),
    longBreakMinutes: field('longBreakMinutes'),
    sessionsPerSet: field('sessionsPerSet'),
  };
}

/** Duration of a phase; `long` picks the long break. */
export function phaseDurationMs(settings: TimerSettings, phase: Phase, long = false): number {
  const s = sanitizeSettings(settings);
  if (phase === 'focus') return s.focusMinutes * MINUTE;
  return (long ? s.longBreakMinutes : s.breakMinutes) * MINUTE;
}

/** Where the timer stands within a set; carried from phase to phase. */
interface SetInfo {
  longBreak: boolean;
  setProgress: number;
}

function idle(settings: TimerSettings, phase: Phase, set: SetInfo): TimerState {
  return {
    phase,
    status: 'idle',
    durationMs: phaseDurationMs(settings, phase, set.longBreak),
    runStartedAt: null,
    elapsedBeforeRunMs: 0,
    ...set,
  };
}

function running(settings: TimerSettings, phase: Phase, startedAt: number, set: SetInfo) {
  return { ...idle(settings, phase, set), status: 'running' as const, runStartedAt: startedAt };
}

export function createTimer(settings: TimerSettings = DEFAULT_TIMER_SETTINGS): TimerState {
  return idle(settings, 'focus', { longBreak: false, setProgress: 0 });
}

export function elapsedMs(s: TimerState, now: number): number {
  // max(0, …) guards against the system clock jumping backwards.
  const run =
    s.status === 'running' && s.runStartedAt !== null ? Math.max(0, now - s.runStartedAt) : 0;
  return Math.min(s.durationMs, s.elapsedBeforeRunMs + run);
}

export function remainingMs(s: TimerState, now: number): number {
  return s.durationMs - elapsedMs(s, now);
}

/**
 * Bring the state up to `now`, completing any phases that ended in between.
 * - Focus ends -> a break starts automatically at the exact moment focus ended.
 *   Every `sessionsPerSet`-th completed focus gets a long break and completes a set.
 * - Break ends -> the next focus waits (idle) until the player presses start.
 * Events carry the exact end timestamps, not `now`.
 */
export function advance(s: TimerState, settings: TimerSettings, now: number): TimerResult {
  const events: TimerEvent[] = [];
  let state = s;
  while (state.status === 'running' && state.runStartedAt !== null) {
    const endAt = state.runStartedAt + state.durationMs - state.elapsedBeforeRunMs;
    if (now < endAt) break;
    if (state.phase === 'focus') {
      const progress = state.setProgress + 1;
      const completesSet = progress >= sanitizeSettings(settings).sessionsPerSet;
      events.push({
        type: 'focusCompleted',
        at: endAt,
        durationMs: state.durationMs,
        completesSet,
      });
      state = running(settings, 'break', endAt, {
        longBreak: completesSet,
        setProgress: completesSet ? 0 : progress,
      });
    } else {
      events.push({ type: 'breakCompleted', at: endAt });
      state = idle(settings, 'focus', { longBreak: false, setProgress: state.setProgress });
    }
  }
  return { state, events };
}

/** Advance to `now`, then apply a player command. */
export function dispatch(
  s: TimerState,
  settings: TimerSettings,
  command: TimerCommand,
  now: number,
): TimerResult {
  const { state, events } = advance(s, settings, now);

  switch (command) {
    case 'start':
      if (state.status === 'running') return { state, events };
      return { state: { ...state, status: 'running', runStartedAt: now }, events };

    case 'pause':
      if (state.status !== 'running') return { state, events };
      return {
        state: {
          ...state,
          status: 'paused',
          runStartedAt: null,
          elapsedBeforeRunMs: elapsedMs(state, now),
        },
        events,
      };

    case 'reset':
      return {
        state: idle(settings, state.phase, {
          longBreak: state.longBreak,
          setProgress: state.setProgress,
        }),
        events,
      };

    case 'skip': {
      // Skipping never grants a reward or counts towards a set.
      events.push({ type: 'skipped', phase: state.phase, at: now });
      const set = { longBreak: false, setProgress: state.setProgress };
      const next =
        state.phase === 'focus'
          ? running(settings, 'break', now, set)
          : idle(settings, 'focus', set);
      return { state: next, events };
    }
  }
}

/** New settings apply immediately only to a phase that hasn't started yet. */
export function applySettings(s: TimerState, settings: TimerSettings): TimerState {
  if (s.status !== 'idle') return s;
  return { ...s, durationMs: phaseDurationMs(settings, s.phase, s.longBreak) };
}
