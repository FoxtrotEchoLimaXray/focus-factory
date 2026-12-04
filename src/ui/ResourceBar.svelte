<script lang="ts">
  import type { Inventory } from '../sim/resources';
  import { RESOURCES, RESOURCE_NAMES } from '../sim/resources';
  import { movable } from './movable';

  let {
    inventory,
    onstats,
    onresearch,
  }: { inventory: Inventory; onstats: () => void; onresearch: () => void } = $props();
</script>

<div class="bar" use:movable={'resources'}>
  {#each RESOURCES as r (r)}
    <span class="res" title={RESOURCE_NAMES[r]}>
      <i class="icon {r}"></i>{inventory[r]}
    </span>
  {/each}
  <button class="stats" onclick={onresearch}>Research</button>
  <button class="stats" onclick={onstats}>Stats</button>
</div>

<style>
  .bar {
    position: absolute;
    top: 12px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    gap: 16px;
    padding: 6px 14px;
    background: rgba(20, 22, 28, 0.92);
    border: 2px solid #3a4050;
    border-radius: 6px;
    color: #e6e8ee;
    font-family: ui-monospace, 'Cascadia Mono', Menlo, monospace;
    font-size: 15px;
    font-variant-numeric: tabular-nums;
  }
  .stats {
    font: inherit;
    font-size: 12px;
    color: inherit;
    background: #2b303a;
    border: 1px solid #3a4050;
    border-radius: 4px;
    padding: 2px 8px;
    cursor: pointer;
  }
  .res {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  /* Placeholder icons: simple shapes, replace with pixel art later. */
  .icon {
    display: inline-block;
    width: 10px;
    height: 10px;
  }
  .spark {
    background: #f2c94c;
    transform: rotate(45deg);
  }
  .coil {
    border: 3px solid #56ccf2;
    border-radius: 50%;
    width: 4px;
    height: 4px;
  }
  .core {
    background: #bb6bd9;
    border-radius: 2px;
  }
  @media (max-width: 899px) and (orientation: portrait) {
    .bar {
      top: calc(8px + env(safe-area-inset-top));
      left: 8px;
      right: 8px;
      transform: none;
      justify-content: space-between;
      gap: 8px;
    }
  }
  @media (max-width: 899px) and (orientation: landscape) {
    .bar {
      top: 6px;
      padding: 4px 10px;
      gap: 10px;
      font-size: 13px;
    }
  }
  @media (pointer: coarse) {
    .stats {
      min-height: 32px;
    }
  }
</style>
