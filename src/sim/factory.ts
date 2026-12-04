import { DEFAULT_GRID, isInside, type Cell, type GridSize } from './grid';
import { DEFAULT_SEED, depositAt, generateDeposits, type Deposit } from './deposits';
import { isDrill, MACHINES, type MachineKind } from './machines';
import { emptyInventory, hasAtLeast, subtract, type Inventory, type Resource } from './resources';

export const HUB = 'hub' as const;
export type NodeId = number | typeof HUB;

export interface Machine {
  id: number;
  kind: MachineKind;
  cell: Cell;
  /** Where finished items go. null = nowhere (machine blocks when full). */
  output: NodeId | null;
  /** Inputs waiting to be used. */
  buffer: Inventory;
  /** Seconds spent on the current craft; null when not crafting. */
  progress: number | null;
  /** Finished items that could not be delivered yet. */
  held: number;
}

export interface Factory {
  grid: GridSize;
  hubCell: Cell;
  deposits: Deposit[];
  inventory: Inventory;
  machines: Machine[];
  /** Machine ids the hub feeds from its inventory. */
  hubOutputs: number[];
  nextId: number;
}

export type Result<T> = { ok: true; value: T } | { ok: false; reason: string };

export function createFactory(grid: GridSize = DEFAULT_GRID, seed = DEFAULT_SEED): Factory {
  const hubCell = { col: Math.floor((grid.cols - 1) / 2), row: Math.floor((grid.rows - 1) / 2) };
  return {
    grid,
    hubCell,
    deposits: generateDeposits(grid, hubCell, seed),
    inventory: emptyInventory(),
    machines: [],
    hubOutputs: [],
    nextId: 1,
  };
}

export function cloneFactory(f: Factory): Factory {
  return structuredClone(f);
}

export function getMachine(f: Factory, id: number): Machine | undefined {
  return f.machines.find((m) => m.id === id);
}

function sameCell(a: Cell, b: Cell): boolean {
  return a.col === b.col && a.row === b.row;
}

/** The resource a machine produces; for a Drill, the deposit under it. */
export function machineOutput(f: Factory, m: Machine): Resource | null {
  const out = MACHINES[m.kind].recipe.output;
  return out === 'deposit' ? (depositAt(f.deposits, m.cell)?.resource ?? null) : out;
}

export function isCellFree(f: Factory, cell: Cell): boolean {
  return (
    isInside(f.grid, cell) &&
    !sameCell(cell, f.hubCell) &&
    !f.machines.some((m) => sameCell(m.cell, cell))
  );
}

export function canAfford(f: Factory, kind: MachineKind): boolean {
  return hasAtLeast(f.inventory, MACHINES[kind].cost);
}

export function build(f: Factory, kind: MachineKind, cell: Cell): Result<Factory> {
  if (!isCellFree(f, cell)) return { ok: false, reason: 'That tile is not free.' };
  if (isDrill(kind) && !depositAt(f.deposits, cell)) {
    return { ok: false, reason: 'Drills must sit on a deposit.' };
  }
  if (!canAfford(f, kind)) return { ok: false, reason: 'Not enough resources.' };
  const next = cloneFactory(f);
  next.inventory = subtract(next.inventory, MACHINES[kind].cost);
  next.machines.push({
    id: next.nextId++,
    kind,
    cell: { ...cell },
    output: null,
    buffer: emptyInventory(),
    progress: null,
    held: 0,
  });
  return { ok: true, value: next };
}

/** True if following output links from `start` eventually reaches `target`. */
function reaches(f: Factory, start: NodeId, target: number): boolean {
  let cur: NodeId | null = start;
  const seen = new Set<number>();
  while (typeof cur === 'number') {
    if (cur === target) return true;
    if (seen.has(cur)) return false;
    seen.add(cur);
    cur = getMachine(f, cur)?.output ?? null;
  }
  return false;
}

/**
 * Link `from` -> `to`. A machine has one output, so linking replaces it.
 * The hub can feed any number of machines and accept anything.
 */
export function connect(f: Factory, from: NodeId, to: NodeId): Result<Factory> {
  if (from === to) return { ok: false, reason: 'Cannot link a node to itself.' };

  if (from === HUB) {
    if (to === HUB || !getMachine(f, to)) return { ok: false, reason: 'Unknown target.' };
    if (f.hubOutputs.includes(to)) return { ok: true, value: f };
    const next = cloneFactory(f);
    next.hubOutputs.push(to);
    return { ok: true, value: next };
  }

  const src = getMachine(f, from);
  if (!src) return { ok: false, reason: 'Unknown source.' };

  if (to !== HUB) {
    const dst = getMachine(f, to);
    if (!dst) return { ok: false, reason: 'Unknown target.' };
    const res = machineOutput(f, src);
    if (!res || !MACHINES[dst.kind].recipe.inputs[res]) {
      return { ok: false, reason: `${MACHINES[dst.kind].name} does not use that resource.` };
    }
    if (reaches(f, to, from)) return { ok: false, reason: 'That link would make a loop.' };
  }

  const next = cloneFactory(f);
  getMachine(next, from)!.output = to;
  return { ok: true, value: next };
}

/** Grant the reward for a completed focus session. */
export function addResources(f: Factory, gain: Partial<Inventory>): Factory {
  const next = cloneFactory(f);
  for (const [r, n] of Object.entries(gain) as [keyof Inventory, number][]) {
    next.inventory[r] += n;
  }
  return next;
}
