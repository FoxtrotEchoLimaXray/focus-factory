import { describe, expect, it } from 'vitest';
import { HUB } from '../sim/factory';
import { buildAt, richFactory } from '../sim/testing';
import { INITIAL_UI, reconcile, tap, type UiState } from './interaction';

const f = buildAt(richFactory(), 'coiler', { col: 0, row: 0 }); // machine 1

describe('tap', () => {
  it('select mode selects what is under the tap, or clears the selection', () => {
    expect(tap(INITIAL_UI, f, { col: 0, row: 0 }).ui.selected).toBe(1);
    expect(tap(INITIAL_UI, f, f.hubCell).ui.selected).toBe(HUB);
    expect(tap({ ...INITIAL_UI, selected: 1 }, f, { col: 5, row: 0 }).ui.selected).toBeNull();
    expect(tap(INITIAL_UI, f, { col: 0, row: 0 }).action).toBeNull();
  });

  it('place mode builds and stays in place mode', () => {
    const ui: UiState = { mode: { type: 'place', kind: 'fuser' }, selected: null };
    const r = tap(ui, f, { col: 2, row: 2 });
    expect(r.action).toEqual({ type: 'build', kind: 'fuser', cell: { col: 2, row: 2 } });
    expect(r.ui.mode).toEqual(ui.mode);
  });

  it('move mode moves once and returns to select with the machine selected', () => {
    const r = tap({ mode: { type: 'move', id: 1 }, selected: 1 }, f, { col: 3, row: 3 });
    expect(r.action).toEqual({ type: 'move', id: 1, cell: { col: 3, row: 3 } });
    expect(r.ui).toEqual({ mode: { type: 'select' }, selected: 1 });
  });

  it('link mode links to the tapped node, or explains an empty tap', () => {
    const ui: UiState = { mode: { type: 'link', from: 1 }, selected: 1 };
    expect(tap(ui, f, f.hubCell).action).toEqual({ type: 'connect', from: 1, to: HUB });
    const empty = tap(ui, f, { col: 9, row: 0 });
    expect(empty.action).toBeNull();
    expect(empty.ui).toBe(ui);
    expect(empty.message).toBeTruthy();
  });
});

describe('reconcile', () => {
  it('drops selections and tools that point at removed machines', () => {
    const ui: UiState = { mode: { type: 'move', id: 7 }, selected: 7 };
    expect(reconcile(ui, f)).toEqual(INITIAL_UI);
    const fine: UiState = { mode: { type: 'link', from: HUB }, selected: 1 };
    expect(reconcile(fine, f)).toBe(fine);
  });
});
