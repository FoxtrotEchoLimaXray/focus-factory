<script lang="ts">
  import type { Game } from '../app/game';
  import { researchState } from '../sim/factory';
  import { RESEARCH, RESEARCH_IDS, type ResearchGroup } from '../sim/research';
  import { entries, hasAtLeast, RESOURCE_NAMES, type Inventory } from '../sim/resources';
  import { buildWindowRemainingMs } from '../sim/world';

  let { game, onclose }: { game: Game; onclose: () => void } = $props();
  // svelte-ignore state_referenced_locally
  const world = game.state;
  // svelte-ignore state_referenced_locally
  const now = game.now;

  const f = $derived($world.factory);
  const canBuild = $derived(buildWindowRemainingMs($world, $now) > 0);
  const GROUPS: ResearchGroup[] = ['Machines', 'Logistics', 'Production', 'Land', 'Focus'];
  const doneCount = $derived(f.research.length);

  const list = (inv: Partial<Inventory>) =>
    entries(inv)
      .map(([r, n]) => `${n} ${RESOURCE_NAMES[r]}`)
      .join(' + ');
</script>

<div
  class="backdrop"
  role="presentation"
  onclick={(e) => e.target === e.currentTarget && onclose()}
>
  <div class="ff-panel card" role="dialog" aria-modal="true" aria-label="Research">
    <header>
      <h2>Research</h2>
      <span class="muted">{doneCount}/{RESEARCH_IDS.length} done</span>
      <button aria-label="Close" onclick={onclose}>×</button>
    </header>
    {#if !canBuild}
      <p class="muted">Research happens during a build window (the break after a focus session).</p>
    {/if}

    {#each GROUPS as group (group)}
      <h3>{group}</h3>
      <ul>
        {#each RESEARCH_IDS.filter((id) => RESEARCH[id].group === group) as id (id)}
          {@const def = RESEARCH[id]}
          {@const state = researchState(f, id)}
          {@const affordable = hasAtLeast(f.inventory, def.cost)}
          <li class={state}>
            <div class="text">
              <span class="name">{def.name}{state === 'done' ? ' ✓' : ''}</span>
              <span class="muted">{def.description}</span>
              {#if state === 'locked'}
                <span class="muted">
                  Requires {def.requires.map((r) => RESEARCH[r].name).join(', ')}
                </span>
              {:else if state === 'available'}
                <span class="cost">{list(def.cost)}</span>
              {/if}
            </div>
            {#if state === 'available'}
              <button
                disabled={!canBuild || !affordable}
                title={!canBuild
                  ? 'Build window is closed'
                  : affordable
                    ? ''
                    : 'Not enough resources'}
                onclick={() => game.research(id)}
              >
                Research
              </button>
            {/if}
          </li>
        {/each}
      </ul>
    {/each}
  </div>
</div>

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
    width: min(420px, calc(100% - 24px));
    max-height: calc(100% - 24px);
    overflow-y: auto;
    font-size: 13px;
  }
  header {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  header .muted {
    flex: 1;
  }
  h2 {
    margin: 0;
    font-size: 16px;
    color: #e8794a;
  }
  h3 {
    margin: 14px 0 6px;
    font-size: 12px;
    font-weight: normal;
    color: #9aa3b5;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }
  p {
    margin: 6px 0 0;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 6px;
  }
  li {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    background: #2b303a;
    border-radius: 4px;
  }
  li.locked {
    opacity: 0.5;
  }
  li.done .name {
    color: #5fbf8a;
  }
  .text {
    flex: 1;
    display: grid;
    gap: 2px;
  }
  .name {
    color: #e8794a;
  }
  .cost {
    color: #f2c94c;
  }
</style>
