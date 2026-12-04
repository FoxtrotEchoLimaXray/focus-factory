import { describe, expect, it } from 'vitest';
import {
  advance,
  applySettings,
  createTimer,
  DEFAULT_TIMER_SETTINGS,
  dispatch,
  elapsedMs,
  remainingMs,
  sanitizeSettings,
  type TimerSettings,
  type TimerState,
} from './timer';

const MIN = 60_000;
const T0 = 1_700_000_000_000;
const settings: TimerSettings = DEFAULT_TIMER_SETTINGS; // 25 / 5 / 15, sets of 4

function started(at = T0): TimerState {
  return dispatch(createTimer(settings), settings, 'start', at).state;
}

describe('idle timer', () => {
  it('starts in focus with the full duration, unaffected by the clock', () => {
    const s = createTimer(settings);
    expect(s.phase).toBe('focus');
    expect(s.status).toBe('idle');
    expect(remainingMs(s, T0)).toBe(25 * MIN);
    expect(remainingMs(s, T0 + 999 * MIN)).toBe(25 * MIN);
  });
});

describe('running', () => {
  it('derives remaining time from timestamps', () => {
    const s = started();
    expect(remainingMs(s, T0 + 10 * MIN)).toBe(15 * MIN);
    expect(remainingMs(s, T0 + 10 * MIN + 500)).toBe(15 * MIN - 500);
  });

  it('start while running is a no-op', () => {
    const s = started();
    const again = dispatch(s, settings, 'start', T0 + MIN).state;
    expect(again).toEqual(s);
  });

  it('tolerates the clock jumping backwards', () => {
    const s = started();
    expect(elapsedMs(s, T0 - 5 * MIN)).toBe(0);
    expect(remainingMs(s, T0 - 5 * MIN)).toBe(25 * MIN);
  });
});

describe('pause / resume', () => {
  it('freezes time while paused and continues after resume', () => {
    let s = started();
    s = dispatch(s, settings, 'pause', T0 + 10 * MIN).state;
    expect(s.status).toBe('paused');
    // an hour passes while paused
    expect(remainingMs(s, T0 + 70 * MIN)).toBe(15 * MIN);
    s = dispatch(s, settings, 'start', T0 + 70 * MIN).state;
    expect(remainingMs(s, T0 + 75 * MIN)).toBe(10 * MIN);
  });

  it('completes on the original schedule after pausing (no drift)', () => {
    let s = started();
    s = dispatch(s, settings, 'pause', T0 + 10 * MIN).state;
    s = dispatch(s, settings, 'start', T0 + 20 * MIN).state; // 10 min paused
    const { events } = advance(s, settings, T0 + 36 * MIN);
    expect(events).toEqual([
      { type: 'focusCompleted', at: T0 + 35 * MIN, durationMs: 25 * MIN, completesSet: false },
    ]);
  });
});

describe('phase transitions', () => {
  it('does nothing before the phase ends', () => {
    const s = started();
    const r = advance(s, settings, T0 + 25 * MIN - 1);
    expect(r.events).toEqual([]);
    expect(r.state).toBe(s);
  });

  it('focus completes exactly at its end time and the break starts then', () => {
    const r = advance(started(), settings, T0 + 25 * MIN);
    expect(r.events).toEqual([
      { type: 'focusCompleted', at: T0 + 25 * MIN, durationMs: 25 * MIN, completesSet: false },
    ]);
    expect(r.state.phase).toBe('break');
    expect(r.state.status).toBe('running');
    expect(r.state.runStartedAt).toBe(T0 + 25 * MIN);
  });

  it('a late tick (background tab) still times the break from the focus end', () => {
    const r = advance(started(), settings, T0 + 27 * MIN);
    expect(r.state.phase).toBe('break');
    expect(remainingMs(r.state, T0 + 27 * MIN)).toBe(3 * MIN);
  });

  it('a long absence completes focus and break, then waits idle for the next focus', () => {
    const r = advance(started(), settings, T0 + 8 * 60 * MIN);
    expect(r.events).toEqual([
      { type: 'focusCompleted', at: T0 + 25 * MIN, durationMs: 25 * MIN, completesSet: false },
      { type: 'breakCompleted', at: T0 + 30 * MIN },
    ]);
    expect(r.state.phase).toBe('focus');
    expect(r.state.status).toBe('idle');
  });

  it('commands advance first, so pausing after the end does not lose the completion', () => {
    const r = dispatch(started(), settings, 'pause', T0 + 26 * MIN);
    expect(r.events.map((e) => e.type)).toEqual(['focusCompleted']);
    expect(r.state.phase).toBe('break');
    expect(r.state.status).toBe('paused');
    expect(remainingMs(r.state, T0 + 99 * MIN)).toBe(4 * MIN);
  });
});

describe('skip', () => {
  it('skipping focus starts a break without a focus reward', () => {
    const r = dispatch(started(), settings, 'skip', T0 + 3 * MIN);
    expect(r.events).toEqual([{ type: 'skipped', phase: 'focus', at: T0 + 3 * MIN }]);
    expect(r.state.phase).toBe('break');
    expect(r.state.status).toBe('running');
    expect(remainingMs(r.state, T0 + 3 * MIN)).toBe(5 * MIN);
  });

  it('skipping a break goes to an idle focus', () => {
    const inBreak = advance(started(), settings, T0 + 25 * MIN).state;
    const r = dispatch(inBreak, settings, 'skip', T0 + 26 * MIN);
    expect(r.state.phase).toBe('focus');
    expect(r.state.status).toBe('idle');
  });
});

describe('reset', () => {
  it('returns the current phase to idle at full duration', () => {
    const r = dispatch(started(), settings, 'reset', T0 + 10 * MIN);
    expect(r.state.status).toBe('idle');
    expect(r.state.phase).toBe('focus');
    expect(remainingMs(r.state, T0 + 10 * MIN)).toBe(25 * MIN);
  });
});

describe('settings', () => {
  it('apply immediately to an idle phase', () => {
    const s = applySettings(createTimer(settings), {
      ...settings,
      focusMinutes: 50,
      breakMinutes: 10,
    });
    expect(remainingMs(s, T0)).toBe(50 * MIN);
  });

  it('do not change a phase that is already running', () => {
    const s = applySettings(started(), { ...settings, focusMinutes: 50, breakMinutes: 10 });
    expect(remainingMs(s, T0)).toBe(25 * MIN);
  });

  it('are used for the next phase', () => {
    const next: TimerSettings = { ...settings, breakMinutes: 10 };
    const r = advance(started(), next, T0 + 25 * MIN);
    expect(remainingMs(r.state, T0 + 25 * MIN)).toBe(10 * MIN);
  });

  it('are clamped to sane ranges', () => {
    expect(sanitizeSettings({ ...settings, focusMinutes: 0, breakMinutes: 999 })).toEqual({
      focusMinutes: 1,
      breakMinutes: 60,
      longBreakMinutes: 15,
      sessionsPerSet: 4,
    });
    expect(sanitizeSettings({ ...settings, focusMinutes: NaN, breakMinutes: 4.6 })).toEqual({
      focusMinutes: 1,
      breakMinutes: 5,
      longBreakMinutes: 15,
      sessionsPerSet: 4,
    });
  });
});

describe('Pomodoro sets', () => {
  /** Complete `n` focus sessions back to back (each followed by its break). */
  function sessions(n: number, s: TimerState = createTimer(settings), t0 = T0) {
    let state = s;
    let t = t0;
    const events = [];
    for (let i = 0; i < n; i++) {
      state = dispatch(state, settings, 'start', t).state;
      const r = advance(state, settings, t + 25 * MIN);
      events.push(...r.events);
      state = r.state;
      t += 25 * MIN;
      if (i < n - 1) {
        const b = advance(state, settings, t + state.durationMs);
        state = b.state;
        t += 15 * MIN;
      }
    }
    return { state, events };
  }

  it('every 4th completed focus gets a long break and completes the set', () => {
    const three = sessions(3);
    expect(three.state).toMatchObject({ phase: 'break', longBreak: false, setProgress: 3 });
    expect(remainingMs(three.state, Infinity)).toBe(0);

    const four = sessions(4);
    expect(four.state).toMatchObject({ phase: 'break', longBreak: true, setProgress: 0 });
    expect(four.state.durationMs).toBe(15 * MIN);
    expect(
      four.events.filter((e) => e.type === 'focusCompleted').map((e) => e.completesSet),
    ).toEqual([false, false, false, true]);
  });

  it('after the long break a new set starts', () => {
    const four = sessions(4);
    const after = advance(four.state, settings, Number.MAX_SAFE_INTEGER).state;
    expect(after).toMatchObject({
      phase: 'focus',
      status: 'idle',
      longBreak: false,
      setProgress: 0,
    });
  });

  it('skipped focus sessions do not count towards the set', () => {
    let s = sessions(2).state; // in a break, progress 2
    s = dispatch(s, settings, 'skip', T0 + 66 * MIN).state; // skip the break
    s = dispatch(s, settings, 'start', T0 + 66 * MIN).state;
    s = dispatch(s, settings, 'skip', T0 + 67 * MIN).state; // skip a focus
    expect(s).toMatchObject({ phase: 'break', longBreak: false, setProgress: 2 });
  });

  it('respects a custom set size and long-break length', () => {
    const custom = { ...settings, sessionsPerSet: 2, longBreakMinutes: 30 };
    let s = dispatch(createTimer(custom), custom, 'start', T0).state;
    s = advance(s, custom, T0 + 30 * MIN).state; // focus 1 + its break
    s = dispatch(s, custom, 'start', T0 + 30 * MIN).state;
    const r = advance(s, custom, T0 + 55 * MIN);
    expect(r.state).toMatchObject({ longBreak: true });
    expect(r.state.durationMs).toBe(30 * MIN);
  });
});
