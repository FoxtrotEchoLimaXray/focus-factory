import type { MachineKind } from '../sim/machines';
import type { MachineStatus } from '../sim/production';
import type { Resource } from '../sim/resources';

export const COLORS = {
  background: 0x1b1d23,
  floor: 0x262a33,
  floorAlt: 0x2b303a,
  line: 0x3a4050,
  hub: 0x4a5468,
  accent: 0xe8794a,
  glyph: 0xe6e8ee,
  valid: 0x5fbf8a,
  invalid: 0xe05555,
  hubLink: 0x9aa3b5,
};

export const RESOURCE_COLORS: Record<Resource, number> = {
  spark: 0xf2c94c,
  coil: 0x56ccf2,
  core: 0xbb6bd9,
};

export const MACHINE_COLORS: Record<MachineKind, number> = {
  drill: 0x7d8494,
  coiler: 0x3f7fa8,
  twister: 0x2b8fa3,
  fuser: 0x7b5ea8,
  crucible: 0x9a4f7a,
  kiln: 0xb0643a,
};

export const STATUS_COLORS: Record<MachineStatus, number> = {
  working: 0x5fbf8a,
  starved: 0xf2c94c,
  blocked: 0xe05555,
  unlinked: 0x9aa3b5,
  'waiting-focus': 0x56ccf2,
  'no-power': 0x5a6070,
};
