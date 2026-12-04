<script lang="ts">
  import type { Game } from '../app/game';
  import { RESOURCES, RESOURCE_NAMES } from '../sim/resources';
  import { OFFLINE_CAP_MS } from '../sim/world';
  import { formatDuration } from './format';

  let { game }: { game: Game } = $props();
  // svelte-ignore state_referenced_locally
  const away = game.away;

  const changes = $derived(
    $away
      ? RESOURCES.map((r) => ({ r, delta: $away.after[r] - $away.before[r] })).filter(
          (c) => c.delta !== 0,
        )
      : [],
  );
</script>

{#if $away}
  <div class="backdrop">
    <div class="ff-panel card" role="dialog" aria-modal="true" aria-label="While you were away">
      <h2>Welcome back</h2>
      <p class="muted">You were away for {formatDuration($away.awayMs)}.</p>
      {#if $away.focusCompleted > 0}
        <p>
          {$away.focusCompleted} focus session{$away.focusCompleted === 1 ? '' : 's'} completed.
        </p>
      {/if}
      {#if changes.length}
        <ul>
          {#each changes as { r, delta } (r)}
            <li class={delta > 0 ? 'up' : 'down'}>
              {delta > 0 ? '+' : '−'}{Math.abs(delta)}
              {RESOURCE_NAMES[r]}
            </li>
          {/each}
        </ul>
      {:else}
        <p class="muted">The factory was quiet.</p>
      {/if}
      {#if $away.batteryRanOut}
        <p class="muted">The battery ran empty: focus to recharge it.</p>
      {/if}
      {#if $away.capped}
        <p class="muted">
          Only the first {formatDuration(OFFLINE_CAP_MS)} of your absence were simulated.
        </p>
      {/if}
      <button onclick={() => game.dismissAway()}>Continue</button>
    </div>
  </div>
{/if}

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
    width: min(320px, calc(100% - 32px));
    font-size: 13px;
  }
  h2 {
    margin: 0 0 6px;
    font-size: 16px;
    color: #e8794a;
  }
  p {
    margin: 6px 0;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 8px 0;
    display: grid;
    gap: 4px;
  }
  .up {
    color: #5fbf8a;
  }
  .down {
    color: #e05555;
  }
  button {
    margin-top: 8px;
    width: 100%;
  }
</style>
