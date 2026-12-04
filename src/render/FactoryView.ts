import { Application, Container, Graphics } from 'pixi.js';
import { fitTileSize, type GridSize } from '../sim/grid';

const COLORS = {
  background: 0x1b1d23,
  floor: 0x262a33,
  floorAlt: 0x2b303a,
  line: 0x3a4050,
};

/** Draws the factory floor. Reads sim data only; never mutates it. */
export class FactoryView {
  private readonly world = new Container();
  private readonly floor = new Graphics();

  private constructor(
    private readonly app: Application,
    private readonly grid: GridSize,
  ) {
    this.world.addChild(this.floor);
    app.stage.addChild(this.world);
  }

  static async create(host: HTMLElement, grid: GridSize): Promise<FactoryView> {
    const app = new Application();
    await app.init({
      resizeTo: host,
      background: COLORS.background,
      antialias: false,
      autoDensity: true,
      resolution: window.devicePixelRatio || 1,
    });
    host.appendChild(app.canvas);

    const view = new FactoryView(app, grid);
    view.layout();
    app.renderer.on('resize', () => view.layout());
    return view;
  }

  /** Recompute tile size and center the grid in the viewport. */
  private layout(): void {
    const { width, height } = this.app.screen;
    const tile = fitTileSize(this.grid, width, height);
    this.drawFloor(tile);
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

    // Grid lines
    for (let c = 0; c <= cols; c++) g.moveTo(c * tile, 0).lineTo(c * tile, rows * tile);
    for (let r = 0; r <= rows; r++) g.moveTo(0, r * tile).lineTo(cols * tile, r * tile);
    g.stroke({ width: 1, color: COLORS.line, pixelLine: true });
  }
}
