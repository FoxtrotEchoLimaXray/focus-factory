<script lang="ts">
  import type { Game } from '../app/game';
  import TimerPanel from './TimerPanel.svelte';

  let { game }: { game: Game } = $props();
</script>

<TimerPanel {game} />
