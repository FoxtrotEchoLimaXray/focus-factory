import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID, fitTileSize, isInside } from './grid';

describe('isInside', () => {
  it('accepts corners and rejects out-of-bounds cells', () => {
    expect(isInside(DEFAULT_GRID, { col: 0, row: 0 })).toBe(true);
    expect(isInside(DEFAULT_GRID, { col: 15, row: 11 })).toBe(true);
    expect(isInside(DEFAULT_GRID, { col: 16, row: 0 })).toBe(false);
    expect(isInside(DEFAULT_GRID, { col: 0, row: -1 })).toBe(false);
  });
});

describe('fitTileSize', () => {
  it('is limited by the tighter dimension', () => {
    // width allows (832-32)/16 = 50, height allows (632-32)/12 = 50
    expect(fitTileSize(DEFAULT_GRID, 832, 632)).toBe(50);
    // a narrow phone screen is width-limited
    expect(fitTileSize(DEFAULT_GRID, 360, 800)).toBe(20);
  });

  it('never returns less than 1', () => {
    expect(fitTileSize(DEFAULT_GRID, 0, 0)).toBe(1);
  });
});
