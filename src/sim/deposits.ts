import { inRect, isInside, type Cell, type GridSize, type Rect } from './grid';
import { mulberry32, randInt } from './random';
import type { Resource } from './resources';

/** A tile a Drill can mine. Deposits never run out. */
export interface Deposit {
  cell: Cell;
  resource: Resource;
}

export const DEFAULT_SEED = 20261204;

export interface PatchPlan {
  resource: Resource;
  patches: number;
  size: number;
  /** Keep these patches entirely inside the starting land. */
  inStart?: boolean;
}

/** How many patches of each resource, and how many tiles per patch. */
export const DEPOSIT_PLAN: PatchPlan[] = [
  // One small Spark patch is always on the starting land, so Drills work from day one.
  { resource: 'spark', patches: 1, size: 3, inStart: true },
  { resource: 'spark', patches: 4, size: 4 },
  { resource: 'coil', patches: 3, size: 3 },
];

const DIRS = [
  { col: 1, row: 0 },
  { col: -1, row: 0 },
  { col: 0, row: 1 },
  { col: 0, row: -1 },
];

const key = (c: Cell) => `${c.col},${c.row}`;

/**
 * Scatter deposit patches with a seeded random walk. The 3x3 area around the
 * hub stays clear so there is always room to build next to it. Patches marked
 * `inStart` stay inside `start` (the starting land).
 */
export function generateDeposits(
  grid: GridSize,
  hubCell: Cell,
  seed: number,
  start: Rect = { col: 0, row: 0, cols: grid.cols, rows: grid.rows },
): Deposit[] {
  const rand = mulberry32(seed);
  const taken = new Set<string>();
  for (let dc = -1; dc <= 1; dc++) {
    for (let dr = -1; dr <= 1; dr++)
      taken.add(key({ col: hubCell.col + dc, row: hubCell.row + dr }));
  }

  const deposits: Deposit[] = [];
  for (const { resource, patches, size, inStart } of DEPOSIT_PLAN) {
    const area: Rect = inStart ? start : { col: 0, row: 0, cols: grid.cols, rows: grid.rows };
    const allowed = (c: Cell) => isInside(grid, c) && inRect(area, c) && !taken.has(key(c));
    for (let p = 0; p < patches; p++) {
      let first: Cell | null = null;
      for (let tries = 0; tries < 200 && !first; tries++) {
        const c = {
          col: area.col + randInt(rand, area.cols),
          row: area.row + randInt(rand, area.rows),
        };
        if (allowed(c)) first = c;
      }
      if (!first) continue;

      const patch = [first];
      taken.add(key(first));
      for (let tries = 0; tries < 50 && patch.length < size; tries++) {
        const from = patch[randInt(rand, patch.length)];
        const d = DIRS[randInt(rand, DIRS.length)];
        const c = { col: from.col + d.col, row: from.row + d.row };
        if (allowed(c)) {
          patch.push(c);
          taken.add(key(c));
        }
      }
      for (const cell of patch) deposits.push({ cell, resource });
    }
  }
  return deposits;
}

export function depositAt(deposits: Deposit[], cell: Cell): Deposit | undefined {
  return deposits.find((d) => d.cell.col === cell.col && d.cell.row === cell.row);
}
