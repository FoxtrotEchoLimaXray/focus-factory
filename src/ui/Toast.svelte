<script lang="ts">
  import type { Game } from '../app/game';

  let { game }: { game: Game } = $props();
  // svelte-ignore state_referenced_locally
  const toast = game.toast;

  let visible = $state(false);
  $effect(() => {
    if (!$toast) return;
    visible = true;
    const id = setTimeout(() => (visible = false), 2500);
    return () => clearTimeout(id);
  });
</script>

{#if visible && $toast}
  <div class="toast" role="status">{$toast.text}</div>
{/if}

<style>
  .toast {
    position: absolute;
    bottom: 16px;
    left: 50%;
    transform: translateX(-50%);
    padding: 8px 14px;
    background: rgba(20, 22, 28, 0.96);
    border: 2px solid #e8794a;
    border-radius: 6px;
    color: #e6e8ee;
    font-family: ui-monospace, 'Cascadia Mono', Menlo, monospace;
    font-size: 13px;
  }
  @media (max-width: 899px) and (orientation: portrait) {
    .toast {
      bottom: calc(120px + env(safe-area-inset-bottom));
      max-width: calc(100% - 32px);
      white-space: normal;
      text-align: center;
    }
  }
</style>
