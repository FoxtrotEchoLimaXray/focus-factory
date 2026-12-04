import type { Inventory, Resource } from './resources';

export const MACHINE_KINDS = ['drill', 'coiler', 'twister', 'fuser', 'crucible', 'kiln'] as const;
export type MachineKind = (typeof MACHINE_KINDS)[number];

/** 'deposit' = whatever resource lies under the machine (Drills). */
export type RecipeOutput = Resource | 'deposit';

export interface Recipe {
  inputs: Partial<Inventory>;
  output: RecipeOutput;
  outputAmount: number;
  /** Seconds (= sim ticks) per craft. */
  seconds: number;
}

export interface MachineDef {
  kind: MachineKind;
  name: string;
  description: string;
  recipe: Recipe;
  cost: Partial<Inventory>;
}

/** All balance numbers live here. */
export const MACHINES: Record<MachineKind, MachineDef> = {
  drill: {
    kind: 'drill',
    name: 'Drill',
    description: 'Mines the deposit under it, but only while a focus session is running.',
    recipe: { inputs: {}, output: 'deposit', outputAmount: 1, seconds: 10 },
    cost: { spark: 40 },
  },
  coiler: {
    kind: 'coiler',
    name: 'Coiler',
    description: 'Winds Sparks into Coils. Slow but cheap.',
    recipe: { inputs: { spark: 2 }, output: 'coil', outputAmount: 1, seconds: 10 },
    cost: { spark: 20 },
  },
  twister: {
    kind: 'twister',
    name: 'Twister',
    description: 'A more efficient Coil maker.',
    recipe: { inputs: { spark: 3 }, output: 'coil', outputAmount: 2, seconds: 10 },
    cost: { spark: 60, core: 4 },
  },
  fuser: {
    kind: 'fuser',
    name: 'Fuser',
    description: 'Fuses Coils and Sparks into a Core.',
    recipe: { inputs: { coil: 2, spark: 2 }, output: 'core', outputAmount: 1, seconds: 15 },
    cost: { spark: 40, coil: 8 },
  },
  crucible: {
    kind: 'crucible',
    name: 'Crucible',
    description: 'Melts Coils down into Cores.',
    recipe: { inputs: { coil: 3 }, output: 'core', outputAmount: 2, seconds: 15 },
    cost: { coil: 30, core: 8 },
  },
  kiln: {
    kind: 'kiln',
    name: 'Kiln',
    description: 'Uses a Core as a seed to grow another from Sparks.',
    recipe: { inputs: { spark: 2, core: 1 }, output: 'core', outputAmount: 2, seconds: 12 },
    cost: { coil: 50, core: 15 },
  },
};

export function isDrill(kind: MachineKind): boolean {
  return MACHINES[kind].recipe.output === 'deposit';
}

/** Sparks granted per minute of completed focus (25 min -> 100 Sparks). */
export const SPARKS_PER_FOCUS_MINUTE = 4;

export function sparksForFocus(durationMs: number): number {
  return Math.floor((durationMs / 60_000) * SPARKS_PER_FOCUS_MINUTE);
}

/** Items per minute a machine produces / consumes when running non-stop. */
export function ratesPerMinute(
  kind: MachineKind,
  seconds = MACHINES[kind].recipe.seconds,
): {
  output: number;
  inputs: Partial<Inventory>;
} {
  const { recipe } = MACHINES[kind];
  const perMin = 60 / seconds;
  const inputs: Partial<Inventory> = {};
  for (const [r, n] of Object.entries(recipe.inputs) as [Resource, number][]) {
    inputs[r] = n * perMin;
  }
  return { output: recipe.outputAmount * perMin, inputs };
}

/** Max items of each input a machine buffers: enough for two crafts. */
export function bufferCapacity(kind: MachineKind, r: Resource): number {
  return (MACHINES[kind].recipe.inputs[r] ?? 0) * 2;
}
