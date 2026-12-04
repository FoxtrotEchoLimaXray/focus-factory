<script lang="ts">
  import type { Game } from '../app/game';
  import AwayReport from './AwayReport.svelte';
  import BuildPanel from './BuildPanel.svelte';
  import ResourceBar from './ResourceBar.svelte';
  import SelectionPanel from './SelectionPanel.svelte';
  import TimerPanel from './TimerPanel.svelte';
  import Toast from './Toast.svelte';
  import './panel.css';

  let { game }: { game: Game } = $props();
  // `game` is created once in main.ts and never replaced.
  // svelte-ignore state_referenced_locally
  const gameState = game.state;

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') game.select(null);
  }
</script>

<svelte:window onkeydown={onKey} />

<TimerPanel {game} />
<ResourceBar inventory={$gameState.factory.inventory} />
<BuildPanel {game} />
<SelectionPanel {game} />
<Toast {game} />
<AwayReport {game} />
