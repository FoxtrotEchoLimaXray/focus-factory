<script lang="ts">
  import type { Game } from '../app/game';
  import MachineCatalog from './MachineCatalog.svelte';
  import ResourceBar from './ResourceBar.svelte';
  import TimerPanel from './TimerPanel.svelte';

  let { game }: { game: Game } = $props();
  // `game` is created once in main.ts and never replaced.
  // svelte-ignore state_referenced_locally
  const gameState = game.state;
</script>

<TimerPanel {game} />
<ResourceBar inventory={$gameState.factory.inventory} />
<MachineCatalog factory={$gameState.factory} />
