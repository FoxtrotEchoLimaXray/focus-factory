<script lang="ts">
  import { canAfford, type Factory } from '../sim/factory';
  import { MACHINE_KINDS, MACHINES, ratesPerMinute } from '../sim/machines';
  import { entries, RESOURCE_NAMES, type Inventory } from '../sim/resources';

  let { factory }: { factory: Factory } = $props();
  let open = $state(false);

  function list(inv: Partial<Inventory>): string {
    return entries(inv)
      .map(([r, n]) => `${+n.toFixed(1)} ${RESOURCE_NAMES[r]}`)
      .join(' + ');
  }
</script>

<section class="panel">
  <button class="toggle" onclick={() => (open = !open)}>
    Machines {open ? '▾' : '▸'}
  </button>
  {#if open}
    <ul>
      {#each MACHINE_KINDS as kind (kind)}
        {@const def = MACHINES[kind]}
        {@const rates = ratesPerMinute(kind)}
        <li class:locked={!canAfford(factory, kind)}>
          <div class="name">{def.name}</div>
          <div class="desc">{def.description}</div>
          <div class="row">
            {#if def.recipe.output === 'deposit'}
              → {rates.output} of its deposit / min, during focus only
            {:else}
              {list(rates.inputs)} → {rates.output}
              {RESOURCE_NAMES[def.recipe.output]} / min
            {/if}
          </div>
          <div class="row cost">Cost: {list(def.cost)}</div>
        </li>
      {/each}
    </ul>
    <p class="hint">Placing machines arrives in the next milestone.</p>
  {/if}
</section>

<style>
  .panel {
    position: absolute;
    top: 12px;
    right: 12px;
    width: 260px;
    max-height: calc(100% - 24px);
    overflow-y: auto;
    padding: 8px 12px;
    background: rgba(20, 22, 28, 0.92);
    border: 2px solid #3a4050;
    border-radius: 6px;
    color: #e6e8ee;
    font-family: ui-monospace, 'Cascadia Mono', Menlo, monospace;
    font-size: 12px;
    box-sizing: border-box;
  }
  .toggle {
    width: 100%;
    text-align: left;
    font: inherit;
    font-size: 13px;
    color: inherit;
    background: none;
    border: none;
    padding: 2px 0;
    cursor: pointer;
  }
  ul {
    list-style: none;
    margin: 6px 0 0;
    padding: 0;
    display: grid;
    gap: 8px;
  }
  li {
    padding: 6px 8px;
    background: #2b303a;
    border-radius: 4px;
  }
  li.locked {
    opacity: 0.55;
  }
  .name {
    font-size: 13px;
    color: #e8794a;
  }
  .desc,
  .hint {
    color: #9aa3b5;
  }
  .row {
    margin-top: 2px;
  }
  .cost {
    color: #f2c94c;
  }
  .hint {
    margin: 8px 0 0;
    font-size: 11px;
  }
</style>
