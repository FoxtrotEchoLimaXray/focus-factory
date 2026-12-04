/**
 * One-time research projects bought with resources during a build window.
 * They unlock machines and improve the factory. All numbers live here.
 */
import type { MachineKind } from './machines';
import type { Inventory } from './resources';

export const RESEARCH_IDS = [
  'twisting',
  'smelting',
  'kilns',
  'longBelts1',
  'longBelts2',
  'precision1',
  'precision2',
  'deepDrills',
  'capacitors',
  'surveying',
  'supplyContracts',
  'focusLens',
] as const;
export type ResearchId = (typeof RESEARCH_IDS)[number];

export type ResearchGroup = 'Machines' | 'Logistics' | 'Production' | 'Land' | 'Focus';

export interface ResearchDef {
  id: ResearchId;
  name: string;
  description: string;
  group: ResearchGroup;
  cost: Partial<Inventory>;
  requires: ResearchId[];
}

export const RESEARCH: Record<ResearchId, ResearchDef> = {
  twisting: {
    id: 'twisting',
    name: 'Twisting',
    description: 'Unlocks the Twister, a more efficient Coil maker.',
    group: 'Machines',
    cost: { coil: 20 },
    requires: [],
  },
  smelting: {
    id: 'smelting',
    name: 'Smelting',
    description: 'Unlocks the Crucible: Coils into Cores without Sparks.',
    group: 'Machines',
    cost: { coil: 30, core: 5 },
    requires: [],
  },
  kilns: {
    id: 'kilns',
    name: 'Kilns',
    description: 'Unlocks the Kiln: grows Cores from Sparks.',
    group: 'Machines',
    cost: { core: 25 },
    requires: ['smelting'],
  },
  longBelts1: {
    id: 'longBelts1',
    name: 'Long belts',
    description: 'Belts reach 1 tile further.',
    group: 'Logistics',
    cost: { coil: 25 },
    requires: [],
  },
  longBelts2: {
    id: 'longBelts2',
    name: 'Longer belts',
    description: 'Belts reach 1 more tile.',
    group: 'Logistics',
    cost: { core: 20 },
    requires: ['longBelts1'],
  },
  precision1: {
    id: 'precision1',
    name: 'Precision tools',
    description: 'Converters craft 20% faster.',
    group: 'Production',
    cost: { core: 15 },
    requires: [],
  },
  precision2: {
    id: 'precision2',
    name: 'Fine tuning',
    description: 'Converters craft 40% faster in total.',
    group: 'Production',
    cost: { core: 50 },
    requires: ['precision1'],
  },
  deepDrills: {
    id: 'deepDrills',
    name: 'Deep drills',
    description: 'Drills mine 25% faster.',
    group: 'Production',
    cost: { coil: 40, core: 10 },
    requires: [],
  },
  capacitors: {
    id: 'capacitors',
    name: 'Capacitors',
    description: 'The battery holds 4 more hours of factory power.',
    group: 'Production',
    cost: { coil: 60, core: 25 },
    requires: [],
  },
  surveying: {
    id: 'surveying',
    name: 'Surveying',
    description: 'Allows land expansions beyond the third.',
    group: 'Land',
    cost: { core: 12 },
    requires: [],
  },
  supplyContracts: {
    id: 'supplyContracts',
    name: 'Supply contracts',
    description: 'The supply crate for a completed set is twice as big.',
    group: 'Focus',
    cost: { core: 20 },
    requires: [],
  },
  focusLens: {
    id: 'focusLens',
    name: 'Focus lens',
    description: 'Completed focus sessions pay 20% more Sparks.',
    group: 'Focus',
    cost: { core: 30 },
    requires: [],
  },
};

/** Machines that need research before they can be built. */
export const MACHINE_UNLOCKS: Partial<Record<MachineKind, ResearchId>> = {
  twister: 'twisting',
  crucible: 'smelting',
  kiln: 'kilns',
};

/** Land expansions allowed before Surveying. */
export const LAND_LEVELS_BEFORE_SURVEYING = 3;

export interface ResearchEffects {
  rangeBonus: number;
  /** Multiplier on converter craft times (smaller = faster). */
  craftTimeFactor: number;
  drillBonus: number;
  crateMultiplier: number;
  rewardBonus: number;
  surveying: boolean;
  /** Extra battery capacity in seconds. */
  batteryBonus: number;
}

export function researchEffects(done: readonly ResearchId[]): ResearchEffects {
  const has = (id: ResearchId) => done.includes(id);
  return {
    rangeBonus: (has('longBelts1') ? 1 : 0) + (has('longBelts2') ? 1 : 0),
    craftTimeFactor: has('precision2') ? 0.6 : has('precision1') ? 0.8 : 1,
    drillBonus: has('deepDrills') ? 0.25 : 0,
    crateMultiplier: has('supplyContracts') ? 2 : 1,
    rewardBonus: has('focusLens') ? 0.2 : 0,
    surveying: has('surveying'),
    batteryBonus: has('capacitors') ? 4 * 3600 : 0,
  };
}

export function isUnlocked(done: readonly ResearchId[], kind: MachineKind): boolean {
  const needed = MACHINE_UNLOCKS[kind];
  return needed === undefined || done.includes(needed);
}

/** Craft time in whole seconds after research (never below 1). */
export function scaledSeconds(seconds: number, effects: ResearchEffects): number {
  return Math.max(1, Math.round(seconds * effects.craftTimeFactor));
}
