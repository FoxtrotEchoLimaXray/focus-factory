import { describe, expect, it } from 'vitest';
import { fitTileSize, growRect, inRect, isInside } from './grid';

const GRID = { cols: 16, rows: 12 };

describe('isInside', () => {
  it('accepts corners and rejects out-of-bounds cells', () => {
    expect(isInside(GRID, { col: 0, row: 0 })).toBe(true);
    expect(isInside(GRID, { col: 15, row: 11 })).toBe(true);
    expect(isInside(GRID, { col: 16, row: 0 })).toBe(false);
    expect(isInside(GRID, { col: 0, row: -1 })).toBe(false);
  });
});

describe('fitTileSize', () => {
  it('is limited by the tighter dimension', () => {
    // width allows (832-32)/16 = 50, height allows (632-32)/12 = 50
    expect(fitTileSize(GRID, 832, 632)).toBe(50);
    // a narrow phone screen is width-limited
    expect(fitTileSize(GRID, 360, 800)).toBe(20);
  });

  it('never returns less than 1', () => {
    expect(fitTileSize(GRID, 0, 0)).toBe(1);
  });
});

describe('rects', () => {
  const r = { col: 4, row: 3, cols: 8, rows: 6 };

  it('inRect covers exactly the rectangle', () => {
    expect(inRect(r, { col: 4, row: 3 })).toBe(true);
    expect(inRect(r, { col: 11, row: 8 })).toBe(true);
    expect(inRect(r, { col: 12, row: 8 })).toBe(false);
    expect(inRect(r, { col: 3, row: 3 })).toBe(false);
  });

  it('growRect adds a ring and stops at the grid edge', () => {
    expect(growRect(r, GRID)).toEqual({ col: 3, row: 2, cols: 10, rows: 8 });
    expect(growRect(r, GRID, 10)).toEqual({ col: 0, row: 0, cols: 16, rows: 12 });
  });
});
