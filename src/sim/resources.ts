export const RESOURCES = ['spark', 'coil', 'core'] as const;
export type Resource = (typeof RESOURCES)[number];
export type Inventory = Record<Resource, number>;

export const RESOURCE_NAMES: Record<Resource, string> = {
  spark: 'Sparks',
  coil: 'Coils',
  core: 'Cores',
};

export function emptyInventory(): Inventory {
  return { spark: 0, coil: 0, core: 0 };
}

/** Iterate the defined entries of a partial inventory in a stable order. */
export function entries(inv: Partial<Inventory>): [Resource, number][] {
  return RESOURCES.filter((r) => inv[r] !== undefined).map((r) => [r, inv[r] as number]);
}

export function hasAtLeast(inv: Inventory, need: Partial<Inventory>): boolean {
  return entries(need).every(([r, n]) => inv[r] >= n);
}

export function subtract(inv: Inventory, cost: Partial<Inventory>): Inventory {
  const out = { ...inv };
  for (const [r, n] of entries(cost)) out[r] -= n;
  return out;
}
