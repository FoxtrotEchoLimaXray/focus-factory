import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID, inRect, isInside } from './grid';
import { DEFAULT_SEED, DEPOSIT_PLAN, depositAt, generateDeposits } from './deposits';
import { createFactory, HUB_LINK_RANGE, tileDistance } from './factory';

const hub = { col: 7, row: 5 };

describe('generateDeposits', () => {
  const deposits = generateDeposits(DEFAULT_GRID, hub, DEFAULT_SEED);

  it('is deterministic for a seed and varies across seeds', () => {
    expect(generateDeposits(DEFAULT_GRID, hub, DEFAULT_SEED)).toEqual(deposits);
    expect(generateDeposits(DEFAULT_GRID, hub, 1)).not.toEqual(deposits);
  });

  it('places the planned amount of each resource', () => {
    for (const resource of ['spark', 'coil'] as const) {
      const plans = DEPOSIT_PLAN.filter((p) => p.resource === resource);
      const n = deposits.filter((d) => d.resource === resource).length;
      expect(n).toBeGreaterThanOrEqual(plans.reduce((s, p) => s + p.patches, 0));
      expect(n).toBeLessThanOrEqual(plans.reduce((s, p) => s + p.patches * p.size, 0));
    }
  });

  it('always puts a Spark patch on the starting land, for any seed', () => {
    const start = { col: 4, row: 3, cols: 8, rows: 6 };
    for (let seed = 0; seed < 200; seed++) {
      const ds = generateDeposits(DEFAULT_GRID, hub, seed, start);
      const onStart = ds.filter((d) => d.resource === 'spark' && inRect(start, d.cell));
      expect(onStart.length).toBeGreaterThan(0);
    }
  });

  it('keeps tiles on the grid, unique, and clear of the area around the hub', () => {
    const keys = deposits.map((d) => `${d.cell.col},${d.cell.row}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const d of deposits) {
      expect(isInside(DEFAULT_GRID, d.cell)).toBe(true);
      const nearHub = Math.abs(d.cell.col - hub.col) <= 1 && Math.abs(d.cell.row - hub.row) <= 1;
      expect(nearHub).toBe(false);
    }
  });

  it('works on many seeds without crashing or overlapping', () => {
    for (let seed = 0; seed < 200; seed++) {
      const ds = generateDeposits(DEFAULT_GRID, hub, seed);
      const keys = new Set(ds.map((d) => `${d.cell.col},${d.cell.row}`));
      expect(keys.size).toBe(ds.length);
    }
  });
});

describe('depositAt', () => {
  it('finds a deposit by cell', () => {
    const ds = generateDeposits(DEFAULT_GRID, hub, DEFAULT_SEED);
    expect(depositAt(ds, ds[0].cell)).toBe(ds[0]);
    expect(depositAt(ds, hub)).toBeUndefined();
  });
});

describe('reachability', () => {
  it('a new map has a Spark deposit within belt reach of the hub', () => {
    const f = createFactory();
    const near = f.deposits.filter(
      (d) => d.resource === 'spark' && tileDistance(d.cell, f.hubCell) <= HUB_LINK_RANGE,
    );
    expect(near.length).toBeGreaterThan(0);
  });
});
