<script lang="ts">
  import type { Inventory } from '../sim/resources';
  import { RESOURCES, RESOURCE_NAMES } from '../sim/resources';
  import { movable } from './movable';
  import { batteryCapacity, type Factory } from '../sim/factory';

  let {
    inventory,
    factory,
    onstats,
    onresearch,
  }: {
    inventory: Inventory;
    factory: Factory;
    onstats: () => void;
    onresearch: () => void;
  } = $props();

  const capacity = $derived(batteryCapacity(factory));
  const charge = $derived(factory.battery);
  const fmt = (s: number) => {
    const min = Math.floor(s / 60);
    return min >= 60 ? `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}` : `${min}m`;
  };
</script>

<div class="bar" use:movable={'resources'}>
  {#each RESOURCES as r (r)}
    <span class="res" title={RESOURCE_NAMES[r]}>
      <i class="icon {r}"></i>{inventory[r]}
    </span>
  {/each}
  <span
    class="res battery"
    class:low={charge < 1800}
    title="Battery: factory power, charged by focus (10 min per focus minute). {fmt(
      charge,
    )} of {fmt(capacity)}."
  >
    <span class="cell" aria-hidden="true">
      <span style:width="{Math.min(100, (charge / capacity) * 100)}%"></span>
    </span>⚡{fmt(charge)}
  </span>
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
  .battery .cell {
    display: inline-block;
    width: 22px;
    height: 10px;
    border: 1px solid #9aa3b5;
    border-radius: 2px;
    overflow: hidden;
  }
  .battery .cell > span {
    display: block;
    height: 100%;
    background: #5fbf8a;
  }
  .battery.low {
    color: #e05555;
  }
  .battery.low .cell > span {
    background: #e05555;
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
