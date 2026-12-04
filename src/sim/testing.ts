/** Shared helpers for sim tests. */
import { addResources, build, createFactory, type Factory, type Result } from './factory';
import type { Resource } from './resources';
import type { Cell } from './grid';

export function must<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.reason);
  return r.value;
}

export function richFactory(): Factory {
  return addResources(createFactory(), { spark: 1000, coil: 1000, core: 1000 });
}

/** A free tile with a deposit of the given resource. */
export function depositCell(f: Factory, resource: Resource): Cell {
  const d = f.deposits.find((d) => d.resource === resource);
  if (!d) throw new Error(`no ${resource} deposit`);
  return d.cell;
}

/** A tile with no deposit, not the hub, nothing built on it. */
export function plainCell(f: Factory): Cell {
  for (let row = 0; row < f.grid.rows; row++) {
    for (let col = 0; col < f.grid.cols; col++) {
      const c = { col, row };
      const blocked =
        f.deposits.some((d) => d.cell.col === col && d.cell.row === row) ||
        (f.hubCell.col === col && f.hubCell.row === row) ||
        f.machines.some((m) => m.cell.col === col && m.cell.row === row);
      if (!blocked) return c;
    }
  }
  throw new Error('no plain cell');
}

export function buildAt(f: Factory, kind: Parameters<typeof build>[1], cell: Cell): Factory {
  return must(build(f, kind, cell));
}
