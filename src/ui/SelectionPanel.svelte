<script lang="ts">
  import { movable } from './movable';
  import type { Game } from '../app/game';
  import { HUB, getMachine, machineOutput, type NodeId } from '../sim/factory';
  import { MACHINES, isDrill } from '../sim/machines';
  import { machineStatus, STATUS_TEXT } from '../sim/production';
  import { entries, RESOURCE_NAMES, type Inventory } from '../sim/resources';
  import { buildWindowRemainingMs, isFocusRunning } from '../sim/world';

  let { game }: { game: Game } = $props();
  // svelte-ignore state_referenced_locally
  const world = game.state;
  // svelte-ignore state_referenced_locally
  const ui = game.ui;
  // svelte-ignore state_referenced_locally
  const now = game.now;

  const f = $derived($world.factory);
  const selected = $derived($ui.selected);
  const machine = $derived(typeof selected === 'number' ? getMachine(f, selected) : undefined);
  const canBuild = $derived(buildWindowRemainingMs($world, $now) > 0);
  const lockedHint = $derived(canBuild ? '' : 'Only during a build window');

  function nodeName(id: NodeId | null): string {
    if (id === null) return 'nothing';
    if (id === HUB) return 'Hub';
    const m = getMachine(f, id);
    return m ? `${MACHINES[m.kind].name} #${m.id}` : 'nothing';
  }

  function list(inv: Partial<Inventory>): string {
    const parts = entries(inv)
      .filter(([, n]) => n > 0)
      .map(([r, n]) => `${n} ${RESOURCE_NAMES[r]}`);
    return parts.length ? parts.join(', ') : 'empty';
  }
</script>

{#if selected === HUB}
  <section class="ff-panel sel" use:movable={'selection'}>
    <header>
      <span class="title">Hub</span>
      <button class="close" aria-label="Close" onclick={() => game.select(null)}>×</button>
    </header>
    <p class="muted">Stores everything. Focus rewards and finished goods land here.</p>
    <p>Feeds {f.hubOutputs.length} machine{f.hubOutputs.length === 1 ? '' : 's'}.</p>
    <div class="buttons">
      <button
        disabled={!canBuild}
        title={lockedHint}
        onclick={() => game.setMode({ type: 'link', from: HUB })}
      >
        Feed a machine…
      </button>
    </div>
  </section>
{:else if machine}
  {@const def = MACHINES[machine.kind]}
  {@const status = machineStatus(f, machine, isFocusRunning($world.timer))}
  {@const res = machineOutput(f, machine)}
  {@const fed = f.hubOutputs.includes(machine.id)}
  <section class="ff-panel sel" use:movable={'selection'}>
    <header>
      <span class="title">{def.name} #{machine.id}</span>
      <button class="close" aria-label="Close" onclick={() => game.select(null)}>×</button>
    </header>
    <p class="status {status}">● {STATUS_TEXT[status]}</p>
    {#if isDrill(machine.kind)}
      <p>Mining: {res ? RESOURCE_NAMES[res] : '—'}</p>
    {:else}
      <p>Inputs: {list(machine.buffer)}{fed ? ' · fed by Hub' : ''}</p>
    {/if}
    <p>Output → {nodeName(machine.output)}</p>

    <div class="buttons">
      <button
        disabled={!canBuild}
        title={lockedHint}
        onclick={() => game.setMode({ type: 'move', id: machine.id })}
      >
        Move
      </button>
      <button
        disabled={!canBuild}
        title={lockedHint}
        onclick={() => game.setMode({ type: 'link', from: machine.id })}
      >
        Link output
      </button>
      {#if machine.output !== null}
        <button
          disabled={!canBuild}
          title={lockedHint}
          onclick={() => game.disconnect(machine.id, machine.output!)}
        >
          Unlink
        </button>
      {/if}
      {#if !isDrill(machine.kind)}
        <button
          disabled={!canBuild}
          title={lockedHint}
          onclick={() => (fed ? game.disconnect(HUB, machine.id) : game.connect(HUB, machine.id))}
        >
          {fed ? 'Stop Hub feed' : 'Feed from Hub'}
        </button>
      {/if}
      <button
        class="danger"
        disabled={!canBuild}
        title={canBuild ? 'Full refund' : lockedHint}
        onclick={() => game.remove(machine.id)}
      >
        Remove
      </button>
    </div>
    {#if !canBuild}<p class="muted">Changes are possible during a build window.</p>{/if}
  </section>
{/if}

<style>
  .sel {
    left: 12px;
    bottom: 12px;
    width: 260px;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .title {
    font-size: 13px;
    color: #e8794a;
  }
  .close {
    padding: 0 6px !important;
  }
  p {
    margin: 6px 0 0;
  }
  .status.working {
    color: #5fbf8a;
  }
  .status.starved {
    color: #f2c94c;
  }
  .status.blocked {
    color: #e05555;
  }
  .status.unlinked {
    color: #9aa3b5;
  }
  .status.no-power {
    color: #9aa3b5;
  }
  .status.waiting-focus {
    color: #56ccf2;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 10px;
  }
  .danger:not(:disabled) {
    border-color: #e05555;
  }
  @media (max-width: 899px) and (orientation: portrait) {
    .sel {
      left: 8px;
      right: 8px;
      width: auto;
      bottom: calc(60px + env(safe-area-inset-bottom));
    }
  }
  @media (max-width: 899px) and (orientation: landscape) {
    .sel {
      left: calc(8px + env(safe-area-inset-left));
      bottom: 8px;
      width: 198px;
    }
  }
</style>
