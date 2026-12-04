<script lang="ts">
  import type { Game } from '../app/game';
  import {
    currentStreak,
    DAILY_FULL_MINUTES,
    dayKey,
    lastDays,
    STREAK_BONUS_MAX,
    streakBonus,
    streakFor,
  } from '../sim/daily';
  import { RESOURCES, RESOURCE_NAMES } from '../sim/resources';
  import { formatDuration } from './format';

  let { game, onclose }: { game: Game; onclose: () => void } = $props();
  // svelte-ignore state_referenced_locally
  const world = game.state;
  // svelte-ignore state_referenced_locally
  const now = game.now;

  const stats = $derived($world.stats);
  const today = $derived(dayKey($now));
  const todayStats = $derived(stats.days[today] ?? { focusMinutes: 0, sessions: 0 });
  const streak = $derived(currentStreak(stats, today));
  const nextBonus = $derived(streakBonus(streakFor(stats, today)));
  const week = $derived(lastDays(stats, today, 7));
  const scaleMax = $derived(Math.max(60, ...week.map((d) => d.focusMinutes)));
  const fullFrac = $derived(Math.min(1, todayStats.focusMinutes / DAILY_FULL_MINUTES));

  const weekday = (key: string) =>
    new Date(`${key}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' });
  const pct = (x: number) => `${Math.round(x * 100)}%`;
</script>

<div
  class="backdrop"
  role="presentation"
  onclick={(e) => e.target === e.currentTarget && onclose()}
>
  <div class="ff-panel card" role="dialog" aria-modal="true" aria-label="Stats">
    <header>
      <h2>Stats</h2>
      <button aria-label="Close" onclick={onclose}>×</button>
    </header>

    <section>
      <h3>Today</h3>
      <p>
        {todayStats.focusMinutes} min focused · {todayStats.sessions}
        session{todayStats.sessions === 1 ? '' : 's'}
      </p>
      <div class="meter" aria-hidden="true"><div style:width={pct(fullFrac)}></div></div>
      <p class="muted">
        {#if fullFrac < 1}
          Full rewards for {DAILY_FULL_MINUTES - todayStats.focusMinutes} more minutes today, then 25%.
        {:else}
          Full-reward time used up for today: focus now pays 25%.
        {/if}
      </p>
    </section>

    <section>
      <h3>Streak</h3>
      <p>
        {streak} day{streak === 1 ? '' : 's'} · best {stats.bestStreak}
      </p>
      <p class="muted">
        Next session: +{pct(nextBonus)} reward and Drill speed (max +{pct(STREAK_BONUS_MAX)}).
      </p>
    </section>

    <section>
      <h3>Focus minutes, last 7 days</h3>
      <div class="chart" role="img" aria-label="Focus minutes per day for the last 7 days">
        {#each week as d (d.key)}
          <div class="col" tabindex="-1">
            <div class="plot">
              {#if d.key === today && d.focusMinutes > 0}
                <span class="value">{d.focusMinutes}</span>
              {/if}
              <div
                class="bar"
                style:height={pct(d.focusMinutes / scaleMax)}
                class:empty={d.focusMinutes === 0}
              ></div>
            </div>
            <span class="day" class:today={d.key === today}>{weekday(d.key)}</span>
            <span class="tip" role="tooltip">
              {d.key}<br />{d.focusMinutes} min · {d.sessions} session{d.sessions === 1 ? '' : 's'}
            </span>
          </div>
        {/each}
      </div>
      <details>
        <summary class="muted">Show as table</summary>
        <table>
          <thead><tr><th>Day</th><th>Minutes</th><th>Sessions</th></tr></thead>
          <tbody>
            {#each week as d (d.key)}
              <tr><td>{d.key}</td><td>{d.focusMinutes}</td><td>{d.sessions}</td></tr>
            {/each}
          </tbody>
        </table>
      </details>
    </section>

    <section>
      <h3>All time</h3>
      <p>
        {$world.completedFocusSessions} sessions · {formatDuration(
          stats.totalFocusMinutes * 60_000,
        )} focused
      </p>
      <p>
        {stats.setsCompleted} Pomodoro set{stats.setsCompleted === 1 ? '' : 's'} completed
      </p>
      <p>{stats.rewardSparks} Sparks earned from focus</p>
      <p>
        Factory delivered:
        {RESOURCES.map((r) => `${stats.produced[r]} ${RESOURCE_NAMES[r]}`).join(', ')}
      </p>
    </section>
  </div>
</div>

<style>
  .backdrop {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    background: rgba(10, 11, 14, 0.55);
  }
  .card {
    position: static;
    width: min(360px, calc(100% - 24px));
    max-height: calc(100% - 24px);
    overflow-y: auto;
    font-size: 13px;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  h2 {
    margin: 0;
    font-size: 16px;
    color: #e8794a;
  }
  h3 {
    margin: 14px 0 4px;
    font-size: 12px;
    font-weight: normal;
    color: #9aa3b5;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }
  p {
    margin: 4px 0;
  }
  .meter {
    height: 6px;
    margin: 6px 0;
    background: #2b303a;
    border-radius: 3px;
    overflow: hidden;
  }
  .meter > div {
    height: 100%;
    background: #5fbf8a;
  }
  /* Single-series bar chart: one hue, thin bars, rounded data end, baseline. */
  .chart {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 2px;
    height: 120px;
    padding-top: 16px;
  }
  .col {
    position: relative;
    display: grid;
    grid-template-rows: 1fr auto;
    outline: none;
  }
  .plot {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    align-items: center;
    border-bottom: 1px solid #3a4050;
  }
  .bar {
    width: 60%;
    max-width: 22px;
    background: #e8794a;
    border-radius: 4px 4px 0 0;
  }
  .bar.empty {
    height: 0 !important;
  }
  .value {
    font-size: 11px;
    color: #e6e8ee;
    margin-bottom: 2px;
  }
  .day {
    text-align: center;
    font-size: 11px;
    color: #9aa3b5;
    padding-top: 3px;
  }
  .day.today {
    color: #e6e8ee;
  }
  .tip {
    display: none;
    position: absolute;
    bottom: 100%;
    left: 50%;
    transform: translateX(-50%);
    white-space: nowrap;
    padding: 4px 6px;
    background: #14161c;
    border: 1px solid #3a4050;
    border-radius: 4px;
    font-size: 11px;
    z-index: 1;
  }
  .col:hover .tip,
  .col:focus .tip {
    display: block;
  }
  .col:hover .bar {
    filter: brightness(1.15);
  }
  details {
    margin-top: 6px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    margin-top: 4px;
    font-size: 12px;
  }
  th,
  td {
    text-align: right;
    padding: 2px 4px;
  }
  th:first-child,
  td:first-child {
    text-align: left;
  }
  th {
    color: #9aa3b5;
    font-weight: normal;
  }
</style>
