import { Application, Container, Graphics } from 'pixi.js';
import type { Factory } from '../sim/factory';
import { fitTileSize, type GridSize } from '../sim/grid';
import type { Resource } from '../sim/resources';

const COLORS = {
  background: 0x1b1d23,
  floor: 0x262a33,
  floorAlt: 0x2b303a,
  line: 0x3a4050,
  hub: 0x4a5468,
  hubTrim: 0xe8794a,
};

/** Placeholder deposit art: pebbles in the resource's colour. */
const DEPOSIT_COLORS: Record<Resource, number> = {
  spark: 0xf2c94c,
  coil: 0x56ccf2,
  core: 0xbb6bd9,
};

/** Pebble positions within a tile, as fractions of the tile size. */
const PEBBLES = [
  [0.2, 0.25, 0.18],
  [0.55, 0.15, 0.14],
  [0.65, 0.55, 0.2],
  [0.25, 0.62, 0.14],
] as const;

/** Draws the factory. Reads sim data only; never mutates it. */
export class FactoryView {
  private readonly world = new Container();
  private readonly floor = new Graphics();
  private factory: Factory;
  /** Identifies what the static floor layer was last drawn for. */
  private floorKey = '';

  private constructor(
    private readonly app: Application,
    factory: Factory,
  ) {
    this.factory = factory;
    this.world.addChild(this.floor);
    app.stage.addChild(this.world);
  }

  static async create(host: HTMLElement, factory: Factory): Promise<FactoryView> {
    const app = new Application();
    await app.init({
      resizeTo: host,
      background: COLORS.background,
      antialias: false,
      autoDensity: true,
      resolution: window.devicePixelRatio || 1,
    });
    host.appendChild(app.canvas);

    const view = new FactoryView(app, factory);
    view.layout();
    app.renderer.on('resize', () => view.layout());
    return view;
  }

  /** Called whenever the sim state changes. Static layers redraw only if needed. */
  setFactory(factory: Factory): void {
    this.factory = factory;
    const key = JSON.stringify([factory.grid, factory.hubCell, factory.deposits]);
    if (key !== this.floorKey) this.layout();
  }

  private get grid(): GridSize {
    return this.factory.grid;
  }

  /** Recompute tile size, redraw static layers and center the grid. */
  private layout(): void {
    const { width, height } = this.app.screen;
    const tile = fitTileSize(this.grid, width, height);
    this.drawFloor(tile);
    this.floorKey = JSON.stringify([this.grid, this.factory.hubCell, this.factory.deposits]);
    this.world.position.set(
      Math.floor((width - tile * this.grid.cols) / 2),
      Math.floor((height - tile * this.grid.rows) / 2),
    );
  }

  private drawFloor(tile: number): void {
    const g = this.floor.clear();
    const { cols, rows } = this.grid;

    // Checkerboard tiles
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        g.rect(c * tile, r * tile, tile, tile).fill((r + c) % 2 ? COLORS.floorAlt : COLORS.floor);
      }
    }

    // Deposits
    for (const d of this.factory.deposits) {
      const x = d.cell.col * tile;
      const y = d.cell.row * tile;
      g.rect(x, y, tile, tile).fill({ color: DEPOSIT_COLORS[d.resource], alpha: 0.12 });
      for (const [px, py, size] of PEBBLES) {
        const s = Math.max(2, Math.round(size * tile));
        g.rect(x + Math.round(px * tile), y + Math.round(py * tile), s, s).fill(
          DEPOSIT_COLORS[d.resource],
        );
      }
    }

    // Grid lines
    for (let c = 0; c <= cols; c++) g.moveTo(c * tile, 0).lineTo(c * tile, rows * tile);
    for (let r = 0; r <= rows; r++) g.moveTo(0, r * tile).lineTo(cols * tile, r * tile);
    g.stroke({ width: 1, color: COLORS.line, pixelLine: true });

    // Hub: a framed block with a diamond on top
    const { col, row } = this.factory.hubCell;
    const pad = Math.round(tile * 0.08);
    const hx = col * tile + pad;
    const hy = row * tile + pad;
    const hs = tile - pad * 2;
    g.rect(hx, hy, hs, hs).fill(COLORS.hub).stroke({ width: 2, color: COLORS.hubTrim });
    const cx = col * tile + tile / 2;
    const cy = row * tile + tile / 2;
    const r = tile * 0.18;
    g.poly([cx, cy - r, cx + r, cy, cx, cy + r, cx - r, cy]).fill(COLORS.hubTrim);
  }
}
