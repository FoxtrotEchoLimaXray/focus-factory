/**
 * Daily rules: streak boost, soft daily cap, and the stats they're based on.
 * A "day" is the player's local calendar day. Pure functions only.
 */
import { emptyInventory, type Inventory } from './resources';

/** Each consecutive study day after the first adds this much... */
export const STREAK_BONUS_PER_DAY = 0.1;
/** ...up to this total bonus. */
export const STREAK_BONUS_MAX = 0.5;
/** Focus minutes per day that earn full rewards. */
export const DAILY_FULL_MINUTES = 240;
/** Reward factor for focus beyond the daily full amount (soft cap). */
export const AFTER_CAP_FACTOR = 0.25;

export interface DayStats {
  focusMinutes: number;
  sessions: number;
}

export interface Stats {
  /** Keyed by local date 'YYYY-MM-DD'. */
  days: Record<string, DayStats>;
  totalFocusMinutes: number;
  bestStreak: number;
  /** Sparks paid out by focus rewards (after boost and cap). */
  rewardSparks: number;
  /** Everything machines delivered to the hub (incl. drills). */
  produced: Inventory;
  /** Completed Pomodoro sets. */
  setsCompleted: number;
}

export function emptyStats(): Stats {
  return {
    days: {},
    totalFocusMinutes: 0,
    bestStreak: 0,
    rewardSparks: 0,
    produced: emptyInventory(),
    setsCompleted: 0,
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

export function dayKey(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The key `offset` days from `key` (negative = earlier). DST-safe. */
export function shiftDay(key: string, offset: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d + offset, 12); // noon avoids DST edges
  return dayKey(date.getTime());
}

function studied(stats: Stats, key: string): boolean {
  return (stats.days[key]?.sessions ?? 0) > 0;
}

/** Consecutive study days ending at `key` (0 if `key` had no session). */
export function streakEndingAt(stats: Stats, key: string): number {
  let n = 0;
  while (studied(stats, shiftDay(key, -n))) n++;
  return n;
}

/**
 * The streak a session on day `key` belongs to: yesterday's streak plus today.
 * It's the same before and after today's first session, so drills during
 * that session and its reward use the same boost.
 */
export function streakFor(stats: Stats, key: string): number {
  return streakEndingAt(stats, shiftDay(key, -1)) + 1;
}

export function streakBonus(streak: number): number {
  return Math.min(STREAK_BONUS_MAX, STREAK_BONUS_PER_DAY * Math.max(0, streak - 1));
}

/** Focus minutes beyond the daily full amount count at AFTER_CAP_FACTOR. */
export function cappedMinutes(minutesBefore: number, minutes: number): number {
  const full = Math.max(0, Math.min(minutes, DAILY_FULL_MINUTES - minutesBefore));
  return full + (minutes - full) * AFTER_CAP_FACTOR;
}

/** Multiplier for drills during a focus session on `key`. */
export function drillRate(stats: Stats, key: string): number {
  const done = stats.days[key]?.focusMinutes ?? 0;
  const cap = done >= DAILY_FULL_MINUTES ? AFTER_CAP_FACTOR : 1;
  return cap * (1 + streakBonus(streakFor(stats, key)));
}

/** Record a completed focus session and return the boosted, capped reward minutes. */
export function recordSession(
  stats: Stats,
  key: string,
  minutes: number,
): { stats: Stats; rewardMinutes: number } {
  const day = stats.days[key] ?? { focusMinutes: 0, sessions: 0 };
  const rewardMinutes =
    cappedMinutes(day.focusMinutes, minutes) * (1 + streakBonus(streakFor(stats, key)));
  const days = {
    ...stats.days,
    [key]: { focusMinutes: day.focusMinutes + minutes, sessions: day.sessions + 1 },
  };
  const next: Stats = { ...stats, days, totalFocusMinutes: stats.totalFocusMinutes + minutes };
  next.bestStreak = Math.max(stats.bestStreak, streakEndingAt(next, key));
  return { stats: next, rewardMinutes };
}

export function addProduced(stats: Stats, produced: Inventory): Stats {
  if (produced.spark === 0 && produced.coil === 0 && produced.core === 0) return stats;
  return {
    ...stats,
    produced: {
      spark: stats.produced.spark + produced.spark,
      coil: stats.produced.coil + produced.coil,
      core: stats.produced.core + produced.core,
    },
  };
}

/** The streak shown to the player: today's if studied today, else yesterday's. */
export function currentStreak(stats: Stats, today: string): number {
  return streakEndingAt(stats, today) || streakEndingAt(stats, shiftDay(today, -1));
}

/** The last `n` days ending today, oldest first, including days with no focus. */
export function lastDays(
  stats: Stats,
  today: string,
  n: number,
): { key: string; focusMinutes: number; sessions: number }[] {
  return Array.from({ length: n }, (_, i) => {
    const key = shiftDay(today, i - (n - 1));
    const d = stats.days[key];
    return { key, focusMinutes: d?.focusMinutes ?? 0, sessions: d?.sessions ?? 0 };
  });
}
