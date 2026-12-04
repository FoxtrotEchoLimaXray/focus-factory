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
}

export const DEFAULT_TIMER_SETTINGS: TimerSettings = { focusMinutes: 25, breakMinutes: 5 };

export const LIMITS = {
  focusMinutes: { min: 1, max: 120 },
  breakMinutes: { min: 1, max: 60 },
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
}

export type TimerEvent =
  | { type: 'focusCompleted'; at: number; durationMs: number }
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
  return {
    focusMinutes: clamp(s.focusMinutes, LIMITS.focusMinutes.min, LIMITS.focusMinutes.max),
    breakMinutes: clamp(s.breakMinutes, LIMITS.breakMinutes.min, LIMITS.breakMinutes.max),
  };
}

export function phaseDurationMs(settings: TimerSettings, phase: Phase): number {
  const s = sanitizeSettings(settings);
  return (phase === 'focus' ? s.focusMinutes : s.breakMinutes) * MINUTE;
}

function idle(settings: TimerSettings, phase: Phase): TimerState {
  return {
    phase,
    status: 'idle',
    durationMs: phaseDurationMs(settings, phase),
    runStartedAt: null,
    elapsedBeforeRunMs: 0,
  };
}

function running(settings: TimerSettings, phase: Phase, startedAt: number): TimerState {
  return {
    phase,
    status: 'running',
    durationMs: phaseDurationMs(settings, phase),
    runStartedAt: startedAt,
    elapsedBeforeRunMs: 0,
  };
}

export function createTimer(settings: TimerSettings = DEFAULT_TIMER_SETTINGS): TimerState {
  return idle(settings, 'focus');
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
      events.push({ type: 'focusCompleted', at: endAt, durationMs: state.durationMs });
      state = running(settings, 'break', endAt);
    } else {
      events.push({ type: 'breakCompleted', at: endAt });
      state = idle(settings, 'focus');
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
      return { state: idle(settings, state.phase), events };

    case 'skip': {
      // Skipping never grants a focus reward: only `focusCompleted` does.
      events.push({ type: 'skipped', phase: state.phase, at: now });
      const next =
        state.phase === 'focus' ? running(settings, 'break', now) : idle(settings, 'focus');
      return { state: next, events };
    }
  }
}

/** New settings apply immediately only to a phase that hasn't started yet. */
export function applySettings(s: TimerState, settings: TimerSettings): TimerState {
  if (s.status !== 'idle') return s;
  return { ...s, durationMs: phaseDurationMs(settings, s.phase) };
}
