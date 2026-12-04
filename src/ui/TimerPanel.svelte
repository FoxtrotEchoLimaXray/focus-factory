<script lang="ts">
  import type { Game } from '../app/game';
  import { LIMITS, remainingMs, type TimerSettings } from '../sim/timer';
  import { formatClock } from './format';
  import { movable, resetPanelPositions } from './movable';

  let { game }: { game: Game } = $props();
  // `game` is created once in main.ts and never replaced, so capturing it is fine.
  // svelte-ignore state_referenced_locally
  const gameState = game.state;

  // svelte-ignore state_referenced_locally
  const now = game.now;

  const timer = $derived($gameState.timer);
  const remaining = $derived(remainingMs(timer, $now));
  const progress = $derived(1 - remaining / timer.durationMs);
  const clock = $derived(formatClock(remaining));
  const label = $derived(
    timer.phase === 'focus' ? 'Focus' : timer.longBreak ? 'Long break' : 'Break',
  );
  const setSize = $derived($gameState.settings.sessionsPerSet);
  // During the long break the finished set shows as full.
  const setFilled = $derived(timer.longBreak ? setSize : timer.setProgress);

  $effect(() => {
    document.title = timer.status === 'idle' ? 'Focus Factory' : `${clock} · ${label}`;
  });

  let showSettings = $state(false);

  const FIELDS: { key: keyof TimerSettings; label: string }[] = [
    { key: 'focusMinutes', label: 'Focus (min)' },
    { key: 'breakMinutes', label: 'Break (min)' },
    { key: 'longBreakMinutes', label: 'Long break (min)' },
    { key: 'sessionsPerSet', label: 'Sessions per set' },
  ];

  function onSetting(key: keyof TimerSettings, e: Event) {
    const value = Number((e.currentTarget as HTMLInputElement).value);
    game.setSettings({ ...$gameState.settings, [key]: value });
  }
</script>

<section class="panel" class:break={timer.phase === 'break'} use:movable={'timer'}>
  <header>
    <span class="phase">{label}</span>
    <span
      class="set"
      title="Pomodoro set: every {setSize}th session earns a long break and a supply crate"
      aria-label="{setFilled} of {setSize} sessions in this set"
    >
      {#each { length: setSize }, i (i)}
        <i class:done={i < setFilled}></i>
      {/each}
    </span>
    <span class="sessions" title="Focus sessions completed">
      ◆ {$gameState.completedFocusSessions}
    </span>
  </header>

  <div class="clock" class:paused={timer.status === 'paused'}>{clock}</div>
  <div class="bar"><div class="fill" style:width="{progress * 100}%"></div></div>

  <div class="buttons">
    {#if timer.status === 'running'}
      <button onclick={() => game.command('pause')}>Pause</button>
    {:else}
      <button class="primary" onclick={() => game.command('start')}>
        {timer.status === 'paused' ? 'Resume' : 'Start'}
      </button>
    {/if}
    <button onclick={() => game.command('skip')}>Skip</button>
    {#if timer.status !== 'idle'}
      <button onclick={() => game.command('reset')}>Reset</button>
    {/if}
    <button class="icon" aria-label="Settings" onclick={() => (showSettings = !showSettings)}>
      ⚙
    </button>
  </div>

  {#if showSettings}
    <div class="settings">
      {#each FIELDS as f (f.key)}
        <label>
          {f.label}
          <input
            type="number"
            min={LIMITS[f.key].min}
            max={LIMITS[f.key].max}
            value={$gameState.settings[f.key]}
            onchange={(e) => onSetting(f.key, e)}
          />
        </label>
      {/each}
      <p class="hint">Changes apply from the next phase if one is running.</p>
      <label>
        Sound
        <input
          type="checkbox"
          checked={$gameState.prefs.sound}
          onchange={(e) => game.setPrefs({ ...$gameState.prefs, sound: e.currentTarget.checked })}
        />
      </label>
      <label>
        Volume
        <input
          type="range"
          min="0"
          max="1"
          step="0.1"
          disabled={!$gameState.prefs.sound}
          value={$gameState.prefs.volume}
          onchange={(e) =>
            game.setPrefs({ ...$gameState.prefs, volume: Number(e.currentTarget.value) })}
        />
      </label>
      <button onclick={resetPanelPositions}>Reset panel positions</button>
      <button
        class="reset"
        onclick={() => {
          if (confirm('Erase all progress and start a new factory?')) game.resetWorld();
        }}
      >
        Reset progress…
      </button>
    </div>
  {/if}
</section>

<style>
  .panel {
    --accent: #e8794a;
    position: absolute;
    top: 12px;
    left: 12px;
    width: 240px;
    padding: 12px 14px;
    background: rgba(20, 22, 28, 0.92);
    border: 2px solid #3a4050;
    border-radius: 6px;
    color: #e6e8ee;
    font-family: ui-monospace, 'Cascadia Mono', Menlo, monospace;
  }
  .panel.break {
    --accent: #5fbf8a;
  }
  header {
    display: flex;
    justify-content: space-between;
    font-size: 13px;
  }
  .phase {
    color: var(--accent);
    text-transform: uppercase;
    letter-spacing: 0.1em;
  }
  .set {
    display: flex;
    gap: 4px;
    align-items: center;
  }
  .set i {
    width: 7px;
    height: 7px;
    border: 1px solid #9aa3b5;
    transform: rotate(45deg);
  }
  .set i.done {
    background: var(--accent);
    border-color: var(--accent);
  }
  .sessions {
    color: #9aa3b5;
  }
  .clock {
    font-size: 48px;
    text-align: center;
    margin: 4px 0 6px;
    font-variant-numeric: tabular-nums;
  }
  .clock.paused {
    opacity: 0.5;
  }
  .bar {
    height: 6px;
    background: #2b303a;
    border-radius: 3px;
    overflow: hidden;
  }
  .fill {
    height: 100%;
    background: var(--accent);
  }
  .buttons {
    display: flex;
    gap: 6px;
    margin-top: 10px;
  }
  button {
    flex: 1;
    padding: 6px 0;
    font: inherit;
    font-size: 13px;
    color: inherit;
    background: #2b303a;
    border: 1px solid #3a4050;
    border-radius: 4px;
    cursor: pointer;
  }
  button:hover {
    background: #343a46;
  }
  button.primary {
    background: var(--accent);
    border-color: var(--accent);
    color: #14161c;
  }
  button.icon {
    flex: 0 0 32px;
  }
  .settings {
    margin-top: 10px;
    display: grid;
    gap: 6px;
    font-size: 13px;
  }
  label {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  input {
    width: 64px;
    font: inherit;
    color: inherit;
    background: #2b303a;
    border: 1px solid #3a4050;
    border-radius: 4px;
    padding: 2px 4px;
  }
  .reset {
    margin-top: 4px;
    border-color: #e05555;
  }
  .hint {
    margin: 0;
    color: #9aa3b5;
    font-size: 11px;
  }
  @media (max-width: 899px) and (orientation: portrait) {
    .panel {
      top: calc(50px + env(safe-area-inset-top));
      left: 8px;
      right: 8px;
      width: auto;
      padding: 8px 12px;
    }
    .clock {
      font-size: 34px;
      margin: 0 0 4px;
    }
  }
  @media (max-width: 899px) and (orientation: landscape) {
    .panel {
      top: 8px;
      left: calc(8px + env(safe-area-inset-left));
      width: 198px;
      padding: 8px 10px;
    }
    .clock {
      font-size: 30px;
      margin: 0 0 4px;
    }
  }
  @media (pointer: coarse) {
    button {
      min-height: 40px;
    }
    input {
      font-size: 16px;
    }
  }
</style>
