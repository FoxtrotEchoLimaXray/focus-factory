import { describe, expect, it } from 'vitest';
import { clampPosition, parsePositions } from './movable';

const viewport = { w: 1200, h: 800 };
const size = { w: 240, h: 200 };

describe('clampPosition', () => {
  it('leaves positions inside the window alone', () => {
    expect(clampPosition({ x: 300, y: 100 }, size, viewport)).toEqual({ x: 300, y: 100 });
  });

  it('pulls panels dragged off any edge back on screen', () => {
    expect(clampPosition({ x: -50, y: -10 }, size, viewport)).toEqual({ x: 8, y: 8 });
    expect(clampPosition({ x: 5000, y: 5000 }, size, viewport)).toEqual({ x: 952, y: 592 });
  });

  it('pins a panel bigger than the window to the top-left', () => {
    expect(clampPosition({ x: 100, y: 100 }, { w: 2000, h: 2000 }, viewport)).toEqual({
      x: 8,
      y: 8,
    });
  });
});

describe('parsePositions', () => {
  it('reads valid entries and drops broken ones', () => {
    const raw = JSON.stringify({ timer: { x: 10, y: 20 }, build: { x: 'a' }, sel: null });
    expect(parsePositions(raw)).toEqual({ timer: { x: 10, y: 20 } });
  });

  it('copes with missing or invalid data', () => {
    expect(parsePositions(null)).toEqual({});
    expect(parsePositions('nope')).toEqual({});
    expect(parsePositions('42')).toEqual({});
  });
});
