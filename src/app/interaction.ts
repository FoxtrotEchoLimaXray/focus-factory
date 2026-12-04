/**
 * What a tap on the factory grid means, given the current tool. Pure logic,
 * so it can be tested without PixiJS or the DOM.
 */
import { HUB, nodeAt, type Factory, type NodeId } from '../sim/factory';
import type { Cell } from '../sim/grid';
import type { MachineKind } from '../sim/machines';

export type Mode =
  | { type: 'select' }
  | { type: 'place'; kind: MachineKind }
  | { type: 'move'; id: number }
  | { type: 'link'; from: NodeId };

export interface UiState {
  mode: Mode;
  selected: NodeId | null;
}

export type Action =
  | { type: 'build'; kind: MachineKind; cell: Cell }
  | { type: 'move'; id: number; cell: Cell }
  | { type: 'connect'; from: NodeId; to: NodeId };

export interface TapResult {
  ui: UiState;
  action: Action | null;
  /** Shown to the player when the tap needs explaining. */
  message?: string;
}

export const INITIAL_UI: UiState = { mode: { type: 'select' }, selected: null };

export function tap(ui: UiState, f: Factory, cell: Cell): TapResult {
  const mode = ui.mode;
  switch (mode.type) {
    case 'place':
      // Stay in place mode so several machines can be placed in a row.
      return { ui: { ...ui, selected: null }, action: { type: 'build', kind: mode.kind, cell } };

    case 'move':
      return {
        ui: { mode: { type: 'select' }, selected: mode.id },
        action: { type: 'move', id: mode.id, cell },
      };

    case 'link': {
      const to = nodeAt(f, cell);
      if (to === null) {
        return { ui, action: null, message: 'Tap a machine or the Hub to link to.' };
      }
      return {
        ui: { mode: { type: 'select' }, selected: mode.from },
        action: { type: 'connect', from: mode.from, to },
      };
    }

    case 'select':
      return { ui: { ...ui, selected: nodeAt(f, cell) }, action: null };
  }
}

/** Keep UI state valid after the factory changed (e.g. the selected machine was removed). */
export function reconcile(ui: UiState, f: Factory): UiState {
  const exists = (id: NodeId) => id === HUB || f.machines.some((m) => m.id === id);
  const m = ui.mode;
  const modeOk = (m.type !== 'move' || exists(m.id)) && (m.type !== 'link' || exists(m.from));
  const selected = ui.selected !== null && exists(ui.selected) ? ui.selected : null;
  if (modeOk && selected === ui.selected) return ui;
  return { mode: modeOk ? m : { type: 'select' }, selected };
}
