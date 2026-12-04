import { isInside, type Cell, type GridSize } from './grid';
import { mulberry32, randInt } from './random';
import type { Resource } from './resources';

/** A tile a Drill can mine. Deposits never run out. */
export interface Deposit {
  cell: Cell;
  resource: Resource;
}

export const DEFAULT_SEED = 20261204;

/** How many patches of each resource, and how many tiles per patch. */
export const DEPOSIT_PLAN: { resource: Resource; patches: number; size: number }[] = [
  { resource: 'spark', patches: 3, size: 4 },
  { resource: 'coil', patches: 2, size: 3 },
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
 * hub stays clear so there is always room to build next to it.
 */
export function generateDeposits(grid: GridSize, hubCell: Cell, seed: number): Deposit[] {
  const rand = mulberry32(seed);
  const taken = new Set<string>();
  for (let dc = -1; dc <= 1; dc++) {
    for (let dr = -1; dr <= 1; dr++)
      taken.add(key({ col: hubCell.col + dc, row: hubCell.row + dr }));
  }

  const deposits: Deposit[] = [];
  for (const { resource, patches, size } of DEPOSIT_PLAN) {
    for (let p = 0; p < patches; p++) {
      let start: Cell | null = null;
      for (let tries = 0; tries < 100 && !start; tries++) {
        const c = { col: randInt(rand, grid.cols), row: randInt(rand, grid.rows) };
        if (!taken.has(key(c))) start = c;
      }
      if (!start) continue;

      const patch = [start];
      taken.add(key(start));
      for (let tries = 0; tries < 50 && patch.length < size; tries++) {
        const from = patch[randInt(rand, patch.length)];
        const d = DIRS[randInt(rand, DIRS.length)];
        const c = { col: from.col + d.col, row: from.row + d.row };
        if (isInside(grid, c) && !taken.has(key(c))) {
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
