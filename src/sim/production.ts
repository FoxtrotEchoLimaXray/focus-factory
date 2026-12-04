import {
  HUB,
  cloneFactory,
  craftSeconds,
  getMachine,
  machineOutput,
  type Factory,
  type Machine,
} from './factory';
import { bufferCapacity, isDrill, MACHINES } from './machines';
import { emptyInventory, entries, type Inventory } from './resources';

/**
 * Machines ordered so every machine comes before the machine it feeds.
 * Items can then move through a whole chain within one tick.
 */
export function upstreamFirst(f: Factory): Machine[] {
  const indegree = new Map<number, number>(f.machines.map((m) => [m.id, 0]));
  for (const m of f.machines) {
    if (typeof m.output === 'number' && indegree.has(m.output)) {
      indegree.set(m.output, indegree.get(m.output)! + 1);
    }
  }
  const queue = f.machines.filter((m) => indegree.get(m.id) === 0);
  const order: Machine[] = [];
  while (queue.length) {
    const m = queue.shift()!;
    order.push(m);
    if (typeof m.output === 'number') {
      const d = indegree.get(m.output)! - 1;
      indegree.set(m.output, d);
      if (d === 0) queue.push(getMachine(f, m.output)!);
    }
  }
  // connect() forbids loops; if a save somehow has one, still run every machine.
  for (const m of f.machines) if (!order.includes(m)) order.push(m);
  return order;
}

/** Push held output to the machine's destination, as much as fits. */
function deliver(f: Factory, m: Machine, produced: Inventory): void {
  const res = machineOutput(f, m);
  if (m.held === 0 || m.output === null || res === null) return;
  if (m.output === HUB) {
    f.inventory[res] += m.held;
    produced[res] += m.held;
    m.held = 0;
    return;
  }
  const dst = getMachine(f, m.output);
  if (!dst) return;
  const room = bufferCapacity(dst.kind, res) - dst.buffer[res];
  const moved = Math.max(0, Math.min(room, m.held));
  dst.buffer[res] += moved;
  m.held -= moved;
}

/**
 * One tick for one machine. Drills run on focus, converters on battery power
 * (unpowered converters and their belts stand still). Returns true if a
 * converter spent the tick crafting, which costs one second of charge.
 */
function stepMachine(
  f: Factory,
  m: Machine,
  fedByHub: boolean,
  opts: SimOptions,
  produced: Inventory,
  powered: boolean,
): boolean {
  const { recipe } = MACHINES[m.kind];

  if (isDrill(m.kind)) {
    deliver(f, m, produced);
    stepDrill(f, m, opts, produced);
    return false;
  }
  if (!powered) return false;
  deliver(f, m, produced);

  if (fedByHub) {
    for (const [r] of entries(recipe.inputs)) {
      const take = Math.min(bufferCapacity(m.kind, r) - m.buffer[r], f.inventory[r]);
      if (take > 0) {
        m.buffer[r] += take;
        f.inventory[r] -= take;
      }
    }
  }

  if (m.progress === null && m.held === 0) {
    const ready = entries(recipe.inputs).every(([r, n]) => m.buffer[r] >= n);
    if (ready) {
      for (const [r, n] of entries(recipe.inputs)) m.buffer[r] -= n;
      m.progress = 0;
    }
  }

  if (m.progress === null) return false;
  m.progress += 1;
  if (m.progress >= craftSeconds(f, m.kind)) {
    m.progress = null;
    m.held += recipe.outputAmount;
    deliver(f, m, produced);
  }
  return true;
}

/**
 * Drills work only during a running focus session, at `drillRate` speed
 * (streak boost x daily cap). Fractional progress carries over between crafts.
 */
function stepDrill(f: Factory, m: Machine, opts: SimOptions, produced: Inventory): void {
  if (!opts.drillsActive || m.held > 0) return;
  const { recipe } = MACHINES[m.kind];
  // Rounding keeps rates like 1.1 from drifting through float error.
  let progress = Math.round(((m.progress ?? 0) + (opts.drillRate ?? 1)) * 1e6) / 1e6;
  while (progress >= recipe.seconds) {
    progress -= recipe.seconds;
    m.held += recipe.outputAmount;
  }
  m.progress = progress;
  deliver(f, m, produced);
}

export interface SimOptions {
  /** True while a focus session is running. */
  drillsActive: boolean;
  /** Drill speed multiplier (default 1). */
  drillRate?: number;
}

export interface SimResult {
  factory: Factory;
  /** Items delivered to the hub during the simulated time. */
  produced: Inventory;
}

/** Run `seconds` fixed 1-second ticks. Used for live play and offline catch-up. */
export function simulate(
  f: Factory,
  seconds: number,
  opts: SimOptions = { drillsActive: false },
): SimResult {
  const next = cloneFactory(f);
  const produced = emptyInventory();
  const ticks = Math.max(0, Math.floor(seconds));
  if (ticks === 0 || next.machines.length === 0) return { factory: next, produced };

  const order = upstreamFirst(next);
  const hubFed = new Set(next.hubOutputs);
  for (let t = 0; t < ticks; t++) {
    const powered = next.battery > 0;
    // Nothing can change without power or drills: skip the rest of the stretch.
    if (!powered && !opts.drillsActive) break;
    let worked = false;
    for (const m of order) {
      if (stepMachine(next, m, hubFed.has(m.id), opts, produced, powered)) worked = true;
    }
    if (worked) next.battery -= 1;
  }
  return { factory: next, produced };
}

export type MachineStatus =
  'working' | 'starved' | 'blocked' | 'unlinked' | 'waiting-focus' | 'no-power';

export const STATUS_TEXT: Record<MachineStatus, string> = {
  working: 'Working',
  starved: 'Waiting for inputs',
  blocked: 'Output is backed up',
  unlinked: 'No output link',
  'waiting-focus': 'Waits for a focus session',
  'no-power': 'No power: focus to recharge the battery',
};

/** A one-word summary for the UI and the renderer's status light. */
export function machineStatus(f: Factory, m: Machine, focusRunning: boolean): MachineStatus {
  if (m.output === null) return 'unlinked';
  if (m.held > 0 || machineOutput(f, m) === null) return 'blocked';
  if (isDrill(m.kind) && !focusRunning) return 'waiting-focus';
  if (!isDrill(m.kind) && f.battery <= 0) return 'no-power';
  return m.progress !== null ? 'working' : 'starved';
}
