import { describe, expect, it } from 'vitest';
import {
  cappedMinutes,
  currentStreak,
  lastDays,
  dayKey,
  drillRate,
  emptyStats,
  recordSession,
  shiftDay,
  streakBonus,
  streakEndingAt,
  streakFor,
  type Stats,
} from './daily';

/** Local time, like the player's clock. */
const at = (y: number, m: number, d: number, h = 10) => new Date(y, m - 1, d, h).getTime();

function studiedOn(...keys: string[]): Stats {
  let s = emptyStats();
  for (const k of keys) s = recordSession(s, k, 25).stats;
  return s;
}

describe('day keys', () => {
  it('uses the local calendar date', () => {
    expect(dayKey(at(2026, 12, 4, 0))).toBe('2026-12-04');
    expect(dayKey(at(2026, 12, 4, 23))).toBe('2026-12-04');
  });

  it('shifts across months, years and DST changes', () => {
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDay('2026-03-29', -1)).toBe('2026-03-28'); // EU DST start
    expect(shiftDay('2026-11-02', -1)).toBe('2026-11-01'); // US DST end
  });
});

describe('streaks', () => {
  it('counts consecutive study days', () => {
    const s = studiedOn('2026-12-01', '2026-12-02', '2026-12-03');
    expect(streakEndingAt(s, '2026-12-03')).toBe(3);
    expect(streakEndingAt(s, '2026-12-04')).toBe(0);
    expect(streakFor(s, '2026-12-04')).toBe(4); // studying today continues it
  });

  it('a missed day restarts the streak', () => {
    const s = studiedOn('2026-12-01', '2026-12-03');
    expect(streakFor(s, '2026-12-04')).toBe(2);
    expect(streakFor(s, '2026-12-05')).toBe(1);
  });

  it('is the same before and after the first session of the day', () => {
    const s = studiedOn('2026-12-03');
    const after = recordSession(s, '2026-12-04', 25).stats;
    expect(streakFor(after, '2026-12-04')).toBe(streakFor(s, '2026-12-04'));
  });

  it('tracks the best streak', () => {
    const s = studiedOn('2026-12-01', '2026-12-02', '2026-12-03', '2026-12-05');
    expect(s.bestStreak).toBe(3);
  });
});

describe('streak bonus', () => {
  it('adds 10% per extra day, up to 50%', () => {
    expect(streakBonus(1)).toBe(0);
    expect(streakBonus(2)).toBeCloseTo(0.1);
    expect(streakBonus(4)).toBeCloseTo(0.3);
    expect(streakBonus(6)).toBeCloseTo(0.5);
    expect(streakBonus(30)).toBeCloseTo(0.5);
  });
});

describe('soft daily cap', () => {
  it('pays full rewards up to 240 minutes a day, then 25%', () => {
    expect(cappedMinutes(0, 25)).toBe(25);
    expect(cappedMinutes(230, 20)).toBe(10 + 10 * 0.25);
    expect(cappedMinutes(300, 40)).toBe(10);
  });

  it('recordSession combines the cap and the streak', () => {
    let s = studiedOn('2026-12-03'); // streak 2 today -> +10%
    const first = recordSession(s, '2026-12-04', 25);
    expect(first.rewardMinutes).toBeCloseTo(27.5);
    s = first.stats;
    expect(s.days['2026-12-04']).toEqual({ focusMinutes: 25, sessions: 1 });
    expect(s.totalFocusMinutes).toBe(50);

    for (let i = 0; i < 8; i++) s = recordSession(s, '2026-12-04', 25).stats; // 225 min
    const crossing = recordSession(s, '2026-12-04', 25); // 15 full + 10 at 25%
    expect(crossing.rewardMinutes).toBeCloseTo((15 + 2.5) * 1.1);
  });

  it('drills slow down to 25% once the day is full, and get the streak boost', () => {
    const s = studiedOn('2026-12-03');
    expect(drillRate(s, '2026-12-04')).toBeCloseTo(1.1);
    let full = s;
    for (let i = 0; i < 10; i++) full = recordSession(full, '2026-12-04', 25).stats;
    expect(drillRate(full, '2026-12-04')).toBeCloseTo(0.25 * 1.1);
  });
});

describe('stats helpers', () => {
  it('current streak survives until a full day is missed', () => {
    const s = studiedOn('2026-12-02', '2026-12-03');
    expect(currentStreak(s, '2026-12-03')).toBe(2);
    expect(currentStreak(s, '2026-12-04')).toBe(2); // not studied yet today
    expect(currentStreak(s, '2026-12-05')).toBe(0);
  });

  it('lists the last days oldest first, filling gaps with zeros', () => {
    const s = studiedOn('2026-12-02', '2026-12-04', '2026-12-04');
    expect(lastDays(s, '2026-12-04', 3)).toEqual([
      { key: '2026-12-02', focusMinutes: 25, sessions: 1 },
      { key: '2026-12-03', focusMinutes: 0, sessions: 0 },
      { key: '2026-12-04', focusMinutes: 50, sessions: 2 },
    ]);
  });
});
