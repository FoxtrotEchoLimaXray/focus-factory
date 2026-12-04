/** Placeholder pixel art made of simple shapes. Replace with sprites later. */
import type { Graphics } from 'pixi.js';
import type { MachineKind } from '../sim/machines';
import type { Resource } from '../sim/resources';
import { COLORS, MACHINE_COLORS, RESOURCE_COLORS } from './palette';

/** Pebble positions within a tile, as fractions of the tile size. */
const PEBBLES = [
  [0.2, 0.25, 0.18],
  [0.55, 0.15, 0.14],
  [0.65, 0.55, 0.2],
  [0.25, 0.62, 0.14],
] as const;

export function drawDeposit(g: Graphics, resource: Resource, x: number, y: number, s: number) {
  const color = RESOURCE_COLORS[resource];
  g.rect(x, y, s, s).fill({ color, alpha: 0.12 });
  for (const [px, py, size] of PEBBLES) {
    const p = Math.max(2, Math.round(size * s));
    g.rect(x + Math.round(px * s), y + Math.round(py * s), p, p).fill(color);
  }
}

export function drawHub(g: Graphics, x: number, y: number, s: number) {
  const pad = Math.round(s * 0.08);
  g.rect(x + pad, y + pad, s - pad * 2, s - pad * 2)
    .fill(COLORS.hub)
    .stroke({ width: 2, color: COLORS.accent });
  const cx = x + s / 2;
  const cy = y + s / 2;
  const r = s * 0.18;
  g.poly([cx, cy - r, cx + r, cy, cx, cy + r, cx - r, cy]).fill(COLORS.accent);
}

/** A machine body with a glyph for its kind. `alpha` < 1 for placement ghosts. */
export function drawMachine(
  g: Graphics,
  kind: MachineKind,
  x: number,
  y: number,
  s: number,
  alpha = 1,
) {
  const pad = Math.round(s * 0.12);
  const bx = x + pad;
  const by = y + pad;
  const bs = s - pad * 2;
  g.rect(bx, by, bs, bs).fill({ color: MACHINE_COLORS[kind], alpha });
  g.rect(bx, by, bs, bs).stroke({ width: 1, color: 0x14161c, alpha });

  const cx = x + s / 2;
  const cy = y + s / 2;
  const u = bs / 6; // glyph unit
  const glyph = { color: COLORS.glyph, alpha };
  const line = { width: Math.max(2, Math.round(u * 0.7)), color: COLORS.glyph, alpha };

  switch (kind) {
    case 'drill':
      g.poly([cx - 2 * u, cy - 1.5 * u, cx + 2 * u, cy - 1.5 * u, cx, cy + 2 * u]).fill(glyph);
      break;
    case 'coiler':
      g.circle(cx, cy, 1.6 * u).stroke(line);
      break;
    case 'twister':
      g.circle(cx - 0.8 * u, cy, 1.3 * u).stroke(line);
      g.circle(cx + 0.8 * u, cy, 1.3 * u).stroke(line);
      break;
    case 'fuser':
      g.rect(cx - 2 * u, cy - 0.4 * u, 4 * u, 0.8 * u).fill(glyph);
      g.rect(cx - 0.4 * u, cy - 2 * u, 0.8 * u, 4 * u).fill(glyph);
      break;
    case 'crucible':
      g.moveTo(cx - 2 * u, cy - 1.5 * u)
        .lineTo(cx - 1.5 * u, cy + 1.5 * u)
        .lineTo(cx + 1.5 * u, cy + 1.5 * u)
        .lineTo(cx + 2 * u, cy - 1.5 * u)
        .stroke(line);
      break;
    case 'kiln':
      g.poly([cx - 2 * u, cy - 0.3 * u, cx, cy - 2 * u, cx + 2 * u, cy - 0.3 * u]).fill(glyph);
      g.rect(cx - 1.5 * u, cy - 0.3 * u, 3 * u, 2.2 * u).fill(glyph);
      break;
  }
}
