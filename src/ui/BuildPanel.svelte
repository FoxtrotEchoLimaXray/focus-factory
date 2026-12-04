<script lang="ts">
  import type { Game } from '../app/game';
  import { canAfford, craftSeconds, LAND_COSTS, nextExpansion } from '../sim/factory';
  import { isUnlocked, MACHINE_UNLOCKS, RESEARCH } from '../sim/research';
  import { hasAtLeast } from '../sim/resources';
  import { MACHINE_KINDS, MACHINES, ratesPerMinute, type MachineKind } from '../sim/machines';
  import { entries, RESOURCE_NAMES, type Inventory } from '../sim/resources';
  import { buildWindowRemainingMs } from '../sim/world';
  import { formatClock } from './format';
  import { movable } from './movable';

  let { game }: { game: Game } = $props();
  // svelte-ignore state_referenced_locally
  const world = game.state;
  // svelte-ignore state_referenced_locally
  const ui = game.ui;
  // svelte-ignore state_referenced_locally
  const now = game.now;

  // Start collapsed on small screens, where the list would cover the grid.
  let open = $state(!matchMedia('(max-width: 899px)').matches);
  const remaining = $derived(buildWindowRemainingMs($world, $now));
  const canBuild = $derived(remaining > 0);
  const placing = $derived($ui.mode.type === 'place' ? $ui.mode.kind : null);
  const expansion = $derived(nextExpansion($world.factory));
  const canExpand = $derived(
    canBuild &&
      expansion !== null &&
      !expansion.needsSurveying &&
      hasAtLeast($world.factory.inventory, expansion.cost),
  );

  function list(inv: Partial<Inventory>): string {
    return entries(inv)
      .map(([r, n]) => `${+n.toFixed(1)} ${RESOURCE_NAMES[r]}`)
      .join(' + ');
  }

  function choose(kind: MachineKind) {
    if (placing === kind) game.setMode({ type: 'select' });
    else game.setMode({ type: 'place', kind });
  }
</script>

<section class="ff-panel build" use:movable={'build'}>
  <header>
    <button class="toggle" onclick={() => (open = !open)}>Build {open ? '▾' : '▸'}</button>
    {#if canBuild}
      <span class="window open">open · {formatClock(remaining)}</span>
    {:else}
      <span class="window">locked</span>
    {/if}
  </header>

  {#if open}
    {#if !canBuild}
      <p class="muted">Finish a focus session to open a build window for the break.</p>
    {:else if $ui.mode.type !== 'select'}
      <p class="mode">
        {#if $ui.mode.type === 'place'}Tap tiles to place.
        {/if}
        {#if $ui.mode.type === 'move'}Tap the destination tile.
        {/if}
        {#if $ui.mode.type === 'link'}Tap the machine or Hub to link to.
        {/if}
        <button onclick={() => game.setMode({ type: 'select' })}>Cancel (Esc)</button>
      </p>
    {/if}
    <div class="land">
      {#if expansion?.needsSurveying}
        <p class="muted">🔒 Research Surveying to expand further.</p>
      {:else if expansion}
        <button
          class="item"
          disabled={!canExpand}
          title={!canBuild ? 'Build window is closed' : canExpand ? '' : 'Not enough resources'}
          onclick={() => game.expandLand()}
        >
          <span class="name">
            Expand land ({$world.factory.landLevel + 1}/{LAND_COSTS.length})
          </span>
          <span class="muted">Adds a ring of tiles around your plot.</span>
          <span class="cost">Cost: {list(expansion.cost)}</span>
        </button>
      {:else}
        <p class="muted">All land is yours.</p>
      {/if}
    </div>
    <ul>
      {#each MACHINE_KINDS as kind (kind)}
        {@const def = MACHINES[kind]}
        {@const rates = ratesPerMinute(kind, craftSeconds($world.factory, kind))}
        {@const affordable = canAfford($world.factory, kind)}
        {@const unlocked = isUnlocked($world.factory.research, kind)}
        <li>
          <button
            class="item"
            class:active={placing === kind}
            disabled={!canBuild || !affordable || !unlocked}
            title={!unlocked
              ? 'Needs research'
              : !canBuild
                ? 'Build window is closed'
                : !affordable
                  ? 'Not enough resources'
                  : ''}
            onclick={() => choose(kind)}
          >
            <span class="name">{def.name}</span>
            <span class="muted">{def.description}</span>
            <span>
              {#if def.recipe.output === 'deposit'}
                → {rates.output} of its deposit / min, during focus
              {:else}
                {list(rates.inputs)} → {rates.output}
                {RESOURCE_NAMES[def.recipe.output]} / min
              {/if}
            </span>
            {#if unlocked}
              <span class="cost">Cost: {list(def.cost)}</span>
            {:else}
              <span class="muted">🔒 Research {RESEARCH[MACHINE_UNLOCKS[kind]!].name}</span>
            {/if}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .build {
    top: 12px;
    right: 12px;
    width: 270px;
    max-height: calc(100% - 24px);
    overflow-y: auto;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .toggle {
    background: none !important;
    border: none !important;
    padding: 2px 0 !important;
    font-size: 13px !important;
  }
  .window {
    color: #9aa3b5;
  }
  .window.open {
    color: #5fbf8a;
  }
  p {
    margin: 6px 0 0;
  }
  .mode {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    color: #e8794a;
  }
  ul {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
    display: grid;
    gap: 6px;
  }
  .item {
    width: 100%;
    display: grid;
    gap: 2px;
    text-align: left;
  }
  .land {
    margin-top: 8px;
  }
  .name {
    font-size: 13px;
    color: #e8794a;
  }
  .cost {
    color: #f2c94c;
  }
  @media (max-width: 899px) and (orientation: portrait) {
    /* bottom sheet: header always visible, list slides up */
    .build {
      top: auto;
      bottom: calc(8px + env(safe-area-inset-bottom));
      left: 8px;
      right: 8px;
      width: auto;
      max-height: 55vh;
    }
  }
  @media (max-width: 899px) and (orientation: landscape) {
    .build {
      top: 8px;
      right: calc(8px + env(safe-area-inset-right));
      width: 224px;
      max-height: calc(100% - 16px);
    }
  }
</style>
