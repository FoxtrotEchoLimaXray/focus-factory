<script lang="ts">
  import type { Game } from '../app/game';
  import AwayReport from './AwayReport.svelte';
  import BuildPanel from './BuildPanel.svelte';
  import ResourceBar from './ResourceBar.svelte';
  import SelectionPanel from './SelectionPanel.svelte';
  import StatsPanel from './StatsPanel.svelte';
  import TimerPanel from './TimerPanel.svelte';
  import Toast from './Toast.svelte';
  import './panel.css';

  let { game }: { game: Game } = $props();
  // `game` is created once in main.ts and never replaced.
  // svelte-ignore state_referenced_locally
  const gameState = game.state;

  let showStats = $state(false);

  function onKey(e: KeyboardEvent) {
    if (e.key !== 'Escape') return;
    if (showStats) showStats = false;
    else game.select(null);
  }
</script>

<svelte:window onkeydown={onKey} />

<TimerPanel {game} />
<ResourceBar inventory={$gameState.factory.inventory} onstats={() => (showStats = true)} />
<BuildPanel {game} />
<SelectionPanel {game} />
<Toast {game} />
<AwayReport {game} />
{#if showStats}<StatsPanel {game} onclose={() => (showStats = false)} />{/if}
