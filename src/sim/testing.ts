/** Shared helpers for sim tests. */
import { addResources, build, createFactory, type Factory, type Result } from './factory';
import type { Resource } from './resources';
import type { Cell } from './grid';

export function must<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.reason);
  return r.value;
}

/** Own the whole map (tests that don't care about land). */
export function unlockAll(f: Factory): Factory {
  return { ...f, land: { col: 0, row: 0, cols: f.grid.cols, rows: f.grid.rows } };
}

/** Put a deposit exactly where a test needs it. */
export function withDeposit(f: Factory, resource: Resource, cell: Cell): Factory {
  const others = f.deposits.filter((d) => d.cell.col !== cell.col || d.cell.row !== cell.row);
  return { ...f, deposits: [...others, { cell, resource }] };
}

/**
 * Plenty of resources, the whole map, and every machine unlocked (plus
 * Surveying) but no upgrades, so ranges and craft times stay at base values.
 */
export function richFactory(): Factory {
  const f = unlockAll(addResources(createFactory(), { spark: 1000, coil: 1000, core: 1000 }));
  return { ...f, research: ['twisting', 'smelting', 'kilns', 'surveying'] };
}

/** The hub of a default new factory; tests place machines relative to it. */
export const HUB_CELL = createFactory().hubCell;

/** A tile `dc` columns and `dr` rows away from the default hub. */
export function at(dc: number, dr: number): Cell {
  return { col: HUB_CELL.col + dc, row: HUB_CELL.row + dr };
}

const hubDistance = (f: Factory, c: Cell) =>
  Math.max(Math.abs(c.col - f.hubCell.col), Math.abs(c.row - f.hubCell.row));

/** The free deposit tile of a resource nearest to the hub. */
export function depositCell(f: Factory, resource: Resource): Cell {
  const free = f.deposits
    .filter((d) => d.resource === resource)
    .filter((d) => !f.machines.some((m) => m.cell.col === d.cell.col && m.cell.row === d.cell.row))
    .sort((a, b) => hubDistance(f, a.cell) - hubDistance(f, b.cell));
  if (!free.length) throw new Error(`no free ${resource} deposit`);
  return free[0].cell;
}

/** The tile nearest the hub with no deposit and nothing built on it. */
export function plainCell(f: Factory): Cell {
  const cells: Cell[] = [];
  for (let row = 0; row < f.grid.rows; row++) {
    for (let col = 0; col < f.grid.cols; col++) cells.push({ col, row });
  }
  cells.sort((a, b) => hubDistance(f, a) - hubDistance(f, b));
  const free = cells.find(
    (c) =>
      hubDistance(f, c) > 0 &&
      !f.deposits.some((d) => d.cell.col === c.col && d.cell.row === c.row) &&
      !f.machines.some((m) => m.cell.col === c.col && m.cell.row === c.row),
  );
  if (!free) throw new Error('no plain cell');
  return free;
}

export function buildAt(f: Factory, kind: Parameters<typeof build>[1], cell: Cell): Factory {
  return must(build(f, kind, cell));
}

/** The free tile (not hub, no machine) nearest to `cell`; deposits are allowed. */
export function freeCellNear(f: Factory, cell: Cell): Cell {
  let best: Cell | null = null;
  let bestDist = Infinity;
  for (let row = 0; row < f.grid.rows; row++) {
    for (let col = 0; col < f.grid.cols; col++) {
      const c = { col, row };
      const d = Math.max(Math.abs(col - cell.col), Math.abs(row - cell.row));
      const taken =
        d === 0 ||
        (f.hubCell.col === col && f.hubCell.row === row) ||
        f.machines.some((m) => m.cell.col === col && m.cell.row === row);
      if (!taken && d < bestDist) {
        best = c;
        bestDist = d;
      }
    }
  }
  if (!best) throw new Error('no free cell');
  return best;
}
