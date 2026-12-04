import {
  DEFAULT_GRID,
  growRect,
  inRect,
  isInside,
  sameRect,
  type Cell,
  type GridSize,
  type Rect,
} from './grid';
import { DEFAULT_SEED, depositAt, generateDeposits, type Deposit } from './deposits';
import { isDrill, MACHINES, type MachineKind } from './machines';
import {
  isUnlocked,
  LAND_LEVELS_BEFORE_SURVEYING,
  MACHINE_UNLOCKS,
  RESEARCH,
  researchEffects,
  scaledSeconds,
  type ResearchEffects,
  type ResearchId,
} from './research';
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
  /** The tiles the player owns and can build on. */
  land: Rect;
  /** Expansions bought so far (indexes LAND_COSTS). */
  landLevel: number;
  /** Completed research projects. */
  research: ResearchId[];
  /** Seconds of factory runtime stored; focus charges it, working converters drain it. */
  battery: number;
  deposits: Deposit[];
  inventory: Inventory;
  machines: Machine[];
  /** Machine ids the hub feeds from its inventory. */
  hubOutputs: number[];
  nextId: number;
}

export type Result<T> = { ok: true; value: T } | { ok: false; reason: string };

/** Battery: base capacity, and what a new factory starts with (seconds). */
export const BATTERY_CAPACITY = 8 * 3600;
export const STARTING_CHARGE = 3600;
/** Factory seconds of power per focus minute (after the daily cap and streak). */
export const CHARGE_PER_FOCUS_MINUTE = 600;

export function batteryCapacity(f: Factory): number {
  return BATTERY_CAPACITY + effects(f).batteryBonus;
}

/** Add charge, up to capacity. Returns the new factory and how much was stored. */
export function chargeBattery(f: Factory, seconds: number): { factory: Factory; stored: number } {
  const room = Math.max(0, batteryCapacity(f) - f.battery);
  const stored = Math.min(room, Math.max(0, Math.round(seconds)));
  return { factory: { ...f, battery: f.battery + stored }, stored };
}

/** Starting land: an 8x6 plot around the hub. */
export const START_LAND = { cols: 8, rows: 6 };

/** Cost of each land expansion, in order. Each adds a ring of tiles. */
export const LAND_COSTS: Partial<Inventory>[] = [
  { spark: 50 },
  { spark: 80, coil: 15 },
  { coil: 30, core: 5 },
  { coil: 50, core: 15 },
  { core: 40 },
  { core: 70 },
];

export function startLand(grid: GridSize, hubCell: Cell): Rect {
  const cols = Math.min(grid.cols, START_LAND.cols);
  const rows = Math.min(grid.rows, START_LAND.rows);
  const col = Math.min(grid.cols - cols, Math.max(0, hubCell.col - Math.floor((cols - 1) / 2)));
  const row = Math.min(grid.rows - rows, Math.max(0, hubCell.row - Math.floor((rows - 1) / 2)));
  return { col, row, cols, rows };
}

export function createFactory(grid: GridSize = DEFAULT_GRID, seed = DEFAULT_SEED): Factory {
  const hubCell = { col: Math.floor((grid.cols - 1) / 2), row: Math.floor((grid.rows - 1) / 2) };
  const land = startLand(grid, hubCell);
  return {
    grid,
    hubCell,
    land,
    landLevel: 0,
    research: [],
    battery: STARTING_CHARGE,
    deposits: generateDeposits(grid, hubCell, seed, land),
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
    inRect(f.land, cell) &&
    !sameCell(cell, f.hubCell) &&
    !f.machines.some((m) => sameCell(m.cell, cell))
  );
}

/** How far belts reach, in tiles (diagonal steps count as 1). */
export const LINK_RANGE = 4;
/** Belts to or from the hub reach a little further. */
export const HUB_LINK_RANGE = 5;

/** Chebyshev distance: the number of king moves between two tiles. */
export function tileDistance(a: Cell, b: Cell): number {
  return Math.max(Math.abs(a.col - b.col), Math.abs(a.row - b.row));
}

export function nodeCell(f: Factory, id: NodeId): Cell | null {
  return id === HUB ? f.hubCell : (getMachine(f, id)?.cell ?? null);
}

export function effects(f: Factory): ResearchEffects {
  return researchEffects(f.research);
}

/** Reach of a belt between two nodes, including research bonuses. */
export function linkRange(f: Factory, from: NodeId, to: NodeId): number {
  const base = from === HUB || to === HUB ? HUB_LINK_RANGE : LINK_RANGE;
  return base + effects(f).rangeBonus;
}

/** Could a belt from `from` reach a node standing on `cell`? */
export function inLinkRange(f: Factory, from: NodeId, to: NodeId, cell: Cell): boolean {
  const a = nodeCell(f, from);
  return a !== null && tileDistance(a, cell) <= linkRange(f, from, to);
}

function tooFar(f: Factory, from: NodeId, to: NodeId): string {
  const hub = from === HUB || to === HUB;
  return `Too far: belts reach ${linkRange(f, from, to)} tiles${hub ? ' from the Hub' : ''}.`;
}

/** Craft time of a machine in seconds, after research. */
export function craftSeconds(f: Factory, kind: MachineKind): number {
  const base = MACHINES[kind].recipe.seconds;
  return isDrill(kind) ? base : scaledSeconds(base, effects(f));
}

export function canAfford(f: Factory, kind: MachineKind): boolean {
  return hasAtLeast(f.inventory, MACHINES[kind].cost);
}

export const NOT_YOUR_LAND = "That land isn't yours yet. Expand it from the Build panel.";

/** Why a machine can't go on `cell`, or null if it can. */
function placementProblem(f: Factory, cell: Cell): string | null {
  if (isInside(f.grid, cell) && !inRect(f.land, cell)) return NOT_YOUR_LAND;
  return isCellFree(f, cell) ? null : 'That tile is not free.';
}

export function build(f: Factory, kind: MachineKind, cell: Cell): Result<Factory> {
  const problem = placementProblem(f, cell);
  if (problem) return { ok: false, reason: problem };
  if (!isUnlocked(f.research, kind)) {
    return { ok: false, reason: `Research ${RESEARCH[MACHINE_UNLOCKS[kind]!].name} first.` };
  }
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
    const dst = to === HUB ? undefined : getMachine(f, to);
    if (to === HUB || !dst) return { ok: false, reason: 'Unknown target.' };
    if (f.hubOutputs.includes(to)) return { ok: true, value: f };
    if (!inLinkRange(f, HUB, to, dst.cell)) return { ok: false, reason: tooFar(f, HUB, to) };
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
  const target = nodeCell(f, to);
  if (!target || !inLinkRange(f, from, to, target))
    return { ok: false, reason: tooFar(f, from, to) };

  const next = cloneFactory(f);
  getMachine(next, from)!.output = to;
  return { ok: true, value: next };
}

/** Remove a link. Hub links and machine output links are both supported. */
export function disconnect(f: Factory, from: NodeId, to: NodeId): Result<Factory> {
  const next = cloneFactory(f);
  if (from === HUB) {
    if (typeof to !== 'number') return { ok: false, reason: 'Unknown target.' };
    next.hubOutputs = next.hubOutputs.filter((id) => id !== to);
    return { ok: true, value: next };
  }
  const m = getMachine(next, from);
  if (!m) return { ok: false, reason: 'Unknown source.' };
  if (m.output === to) m.output = null;
  return { ok: true, value: next };
}

/** Move finished-but-undelivered items back into the hub inventory. */
function flushHeld(f: Factory, m: Machine): void {
  const res = machineOutput(f, m);
  if (res && m.held > 0) f.inventory[res] += m.held;
  m.held = 0;
}

/** Drop an output link the machine can no longer use (e.g. a Drill on a new deposit). */
function dropInvalidOutput(f: Factory, m: Machine): void {
  if (typeof m.output !== 'number') return;
  const dst = getMachine(f, m.output);
  const res = machineOutput(f, m);
  if (!dst || !res || !MACHINES[dst.kind].recipe.inputs[res]) m.output = null;
}

/** Remove belts touching machine `id` that are now longer than their reach. */
function dropOutOfRange(f: Factory, id: number): void {
  const m = getMachine(f, id)!;
  const fits = (from: NodeId, to: NodeId) => {
    const a = nodeCell(f, from);
    const b = nodeCell(f, to);
    return a !== null && b !== null && tileDistance(a, b) <= linkRange(f, from, to);
  };
  if (m.output !== null && !fits(id, m.output)) m.output = null;
  for (const other of f.machines) {
    if (other.output === id && !fits(other.id, id)) other.output = null;
  }
  if (f.hubOutputs.includes(id) && !fits(HUB, id)) {
    f.hubOutputs = f.hubOutputs.filter((x) => x !== id);
  }
}

/** Move a machine to a free tile. Links are kept where they still make sense and reach. */
export function moveMachine(f: Factory, id: number, cell: Cell): Result<Factory> {
  const m = getMachine(f, id);
  if (!m) return { ok: false, reason: 'Unknown machine.' };
  if (sameCell(m.cell, cell)) return { ok: true, value: f };
  const problem = placementProblem(f, cell);
  if (problem) return { ok: false, reason: problem };
  if (isDrill(m.kind) && !depositAt(f.deposits, cell)) {
    return { ok: false, reason: 'Drills must sit on a deposit.' };
  }
  const next = cloneFactory(f);
  const nm = getMachine(next, id)!;
  // A Drill's output type can change with the deposit; hand back what it holds.
  if (isDrill(nm.kind)) flushHeld(next, nm);
  nm.cell = { ...cell };
  dropInvalidOutput(next, nm);
  dropOutOfRange(next, id);
  return { ok: true, value: next };
}

/** Remove a machine: full refund, its buffered and held items return to the hub. */
export function removeMachine(f: Factory, id: number): Result<Factory> {
  const m = getMachine(f, id);
  if (!m) return { ok: false, reason: 'Unknown machine.' };
  const next = cloneFactory(f);
  const nm = getMachine(next, id)!;
  flushHeld(next, nm);
  for (const r of Object.keys(nm.buffer) as (keyof Inventory)[]) {
    next.inventory[r] += nm.buffer[r];
  }
  for (const [r, n] of Object.entries(MACHINES[nm.kind].cost) as [keyof Inventory, number][]) {
    next.inventory[r] += n;
  }
  next.machines = next.machines.filter((x) => x.id !== id);
  next.hubOutputs = next.hubOutputs.filter((x) => x !== id);
  for (const other of next.machines) if (other.output === id) other.output = null;
  return { ok: true, value: next };
}

/** The next expansion, or null when all land is owned. */
export function nextExpansion(
  f: Factory,
): { land: Rect; cost: Partial<Inventory>; needsSurveying: boolean } | null {
  const land = growRect(f.land, f.grid);
  if (sameRect(land, f.land)) return null;
  const cost = LAND_COSTS[Math.min(f.landLevel, LAND_COSTS.length - 1)];
  const needsSurveying = f.landLevel >= LAND_LEVELS_BEFORE_SURVEYING && !effects(f).surveying;
  return { land, cost, needsSurveying };
}

export function expandLand(f: Factory): Result<Factory> {
  const next = nextExpansion(f);
  if (!next) return { ok: false, reason: 'All land is already yours.' };
  if (next.needsSurveying) return { ok: false, reason: 'Research Surveying first.' };
  if (!hasAtLeast(f.inventory, next.cost)) return { ok: false, reason: 'Not enough resources.' };
  const out = cloneFactory(f);
  out.inventory = subtract(out.inventory, next.cost);
  out.land = next.land;
  out.landLevel += 1;
  return { ok: true, value: out };
}

export type ResearchState = 'done' | 'available' | 'locked';

export function researchState(f: Factory, id: ResearchId): ResearchState {
  if (f.research.includes(id)) return 'done';
  return RESEARCH[id].requires.every((r) => f.research.includes(r)) ? 'available' : 'locked';
}

export function research(f: Factory, id: ResearchId): Result<Factory> {
  const def = RESEARCH[id];
  if (!def) return { ok: false, reason: 'Unknown research.' };
  const state = researchState(f, id);
  if (state === 'done') return { ok: false, reason: `${def.name} is already researched.` };
  if (state === 'locked') {
    const missing = def.requires.filter((r) => !f.research.includes(r));
    return {
      ok: false,
      reason: `Research ${missing.map((r) => RESEARCH[r].name).join(', ')} first.`,
    };
  }
  if (!hasAtLeast(f.inventory, def.cost)) return { ok: false, reason: 'Not enough resources.' };
  const out = cloneFactory(f);
  out.inventory = subtract(out.inventory, def.cost);
  out.research.push(id);
  return { ok: true, value: out };
}

/** What occupies a tile: the hub, a machine id, or nothing. */
export function nodeAt(f: Factory, cell: Cell): NodeId | null {
  if (sameCell(f.hubCell, cell)) return HUB;
  return f.machines.find((m) => sameCell(m.cell, cell))?.id ?? null;
}

/** Grant the reward for a completed focus session. */
export function addResources(f: Factory, gain: Partial<Inventory>): Factory {
  const next = cloneFactory(f);
  for (const [r, n] of Object.entries(gain) as [keyof Inventory, number][]) {
    next.inventory[r] += n;
  }
  return next;
}
