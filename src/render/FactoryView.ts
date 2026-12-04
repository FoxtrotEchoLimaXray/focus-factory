import { Application, Container, Graphics, Rectangle, type FederatedPointerEvent } from 'pixi.js';
import type { Mode, UiState } from '../app/interaction';
import {
  HUB,
  craftSeconds,
  getMachine,
  inLinkRange,
  isCellFree,
  machineOutput,
  nodeAt,
  type Factory,
  type NodeId,
} from '../sim/factory';
import { depositAt } from '../sim/deposits';
import { fitTileSize, growRect, inRect, isInside, type Cell } from '../sim/grid';
import { canAfford } from '../sim/factory';
import { isDrill, type MachineKind } from '../sim/machines';
import { machineStatus } from '../sim/production';
import { COLORS, RESOURCE_COLORS, STATUS_COLORS } from './palette';
import { drawDeposit, drawHub, drawMachine } from './shapes';

/** Everything the view needs to draw a frame. It only reads this. */
export interface ViewState {
  factory: Factory;
  ui: UiState;
  focusRunning: boolean;
  canBuild: boolean;
}

export interface ViewCallbacks {
  onTap: (cell: Cell) => void;
}

/** Belt animation speed, in tiles per second. Decoration only. */
const BELT_SPEED = 0.6;

/** Draws the factory and turns pointer input into tile taps. */
export class FactoryView {
  private readonly world = new Container();
  private readonly floor = new Graphics();
  private readonly links = new Graphics();
  private readonly machines = new Graphics();
  private readonly overlay = new Graphics();

  private state: ViewState;
  private tile = 1;
  private hover: Cell | null = null;
  private floorKey = '';
  private beltPhase = 0;

  private constructor(
    private readonly app: Application,
    state: ViewState,
    callbacks: ViewCallbacks,
  ) {
    this.state = state;
    this.world.addChild(this.floor, this.links, this.machines, this.overlay);
    app.stage.addChild(this.world);

    this.world.eventMode = 'static';
    this.world.cursor = 'pointer';
    this.world.on('pointertap', (e: FederatedPointerEvent) => {
      const cell = this.cellAt(e);
      if (cell) callbacks.onTap(cell);
    });
    this.world.on('pointermove', (e: FederatedPointerEvent) => this.setHover(this.cellAt(e)));
    this.world.on('pointerleave', () => this.setHover(null));

    // Simulation is 1 Hz; belts animate at the display frame rate.
    app.ticker.add((t) => {
      this.beltPhase = (this.beltPhase + (t.deltaMS / 1000) * BELT_SPEED) % 1;
      this.drawLinks();
    });
  }

  static async create(
    host: HTMLElement,
    state: ViewState,
    callbacks: ViewCallbacks,
  ): Promise<FactoryView> {
    const app = new Application();
    await app.init({
      resizeTo: host,
      background: COLORS.background,
      antialias: true,
      autoDensity: true,
      resolution: window.devicePixelRatio || 1,
    });
    host.appendChild(app.canvas);

    const view = new FactoryView(app, state, callbacks);
    view.layout();
    app.renderer.on('resize', () => view.layout());
    return view;
  }

  setState(state: ViewState): void {
    this.state = state;
    const key = this.staticKey();
    if (key !== this.floorKey) this.layout();
    else this.redrawDynamic();
  }

  // ---- geometry ----

  private staticKey(): string {
    const f = this.state.factory;
    return JSON.stringify([f.grid, f.hubCell, f.deposits, f.land]);
  }

  private cellAt(e: FederatedPointerEvent): Cell | null {
    const p = e.getLocalPosition(this.world);
    const cell = { col: Math.floor(p.x / this.tile), row: Math.floor(p.y / this.tile) };
    return isInside(this.state.factory.grid, cell) ? cell : null;
  }

  private setHover(cell: Cell | null): void {
    if (cell?.col === this.hover?.col && cell?.row === this.hover?.row) return;
    this.hover = cell;
    this.drawOverlay();
  }

  private center(cell: Cell): [number, number] {
    return [(cell.col + 0.5) * this.tile, (cell.row + 0.5) * this.tile];
  }

  private nodeCell(id: NodeId): Cell | null {
    const f = this.state.factory;
    return id === HUB ? f.hubCell : (getMachine(f, id)?.cell ?? null);
  }

  /** Frame the owned land plus one ring of locked land, so early plots look big. */
  private layout(): void {
    const { grid, land } = this.state.factory;
    const view = growRect(land, grid, 1);
    const { width, height } = this.app.screen;
    this.tile = fitTileSize(view, width, height);
    this.world.position.set(
      Math.floor((width - this.tile * view.cols) / 2 - view.col * this.tile),
      Math.floor((height - this.tile * view.rows) / 2 - view.row * this.tile),
    );
    this.world.hitArea = new Rectangle(0, 0, this.tile * grid.cols, this.tile * grid.rows);
    this.drawFloor();
    this.floorKey = this.staticKey();
    this.redrawDynamic();
  }

  private redrawDynamic(): void {
    this.drawMachines();
    this.drawLinks();
    this.drawOverlay();
  }

  // ---- layers ----

  private drawFloor(): void {
    const g = this.floor.clear();
    const t = this.tile;
    const f = this.state.factory;
    const { cols, rows } = f.grid;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        g.rect(c * t, r * t, t, t).fill((r + c) % 2 ? COLORS.floorAlt : COLORS.floor);
      }
    }
    for (const d of f.deposits) drawDeposit(g, d.resource, d.cell.col * t, d.cell.row * t, t);

    for (let c = 0; c <= cols; c++) g.moveTo(c * t, 0).lineTo(c * t, rows * t);
    for (let r = 0; r <= rows; r++) g.moveTo(0, r * t).lineTo(cols * t, r * t);
    g.stroke({ width: 1, color: COLORS.line, pixelLine: true });

    // Land you don't own yet: darkened, deposits still visible as a teaser
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!inRect(f.land, { col: c, row: r })) {
          g.rect(c * t, r * t, t, t).fill({ color: 0x0b0c10, alpha: 0.6 });
        }
      }
    }
    if (f.land.cols < cols || f.land.rows < rows) {
      g.rect(f.land.col * t, f.land.row * t, f.land.cols * t, f.land.rows * t).stroke({
        width: 2,
        color: COLORS.accent,
        alpha: 0.5,
      });
    }

    drawHub(g, f.hubCell.col * t, f.hubCell.row * t, t);
  }

  private drawMachines(): void {
    const g = this.machines.clear();
    const t = this.tile;
    const { factory: f, focusRunning } = this.state;

    for (const m of f.machines) {
      const x = m.cell.col * t;
      const y = m.cell.row * t;
      drawMachine(g, m.kind, x, y, t);

      // Status light (top-right corner)
      const status = machineStatus(f, m, focusRunning);
      g.circle(x + t * 0.8, y + t * 0.2, Math.max(2, t * 0.07))
        .fill(STATUS_COLORS[status])
        .stroke({ width: 1, color: 0x14161c });

      // Craft progress (bottom edge)
      if (m.progress !== null) {
        const frac = Math.min(1, m.progress / craftSeconds(f, m.kind));
        const w = t * 0.76;
        g.rect(x + t * 0.12, y + t * 0.8, w, Math.max(2, t * 0.06)).fill(0x14161c);
        g.rect(x + t * 0.12, y + t * 0.8, w * frac, Math.max(2, t * 0.06)).fill(COLORS.valid);
      }
    }
  }

  /** One belt: dashes flowing from a to b, plus an arrowhead. */
  private drawBelt(g: Graphics, a: Cell, b: Cell, color: number, moving: boolean): void {
    const [ax, ay] = this.center(a);
    const [bx, by] = this.center(b);
    const len = Math.hypot(bx - ax, by - ay);
    if (len === 0) return;
    const ux = (bx - ax) / len;
    const uy = (by - ay) / len;
    const inset = this.tile * 0.4;
    const start = inset;
    const end = len - inset;
    if (end <= start) return;

    const dash = this.tile * 0.18;
    const period = dash * 2;
    const offset = moving ? this.beltPhase * this.tile : 0;
    const width = Math.max(2, this.tile * 0.08);

    g.moveTo(ax + ux * start, ay + uy * start)
      .lineTo(ax + ux * end, ay + uy * end)
      .stroke({ width: width * 2.2, color: 0x14161c, alpha: 0.6 });

    for (let d = start - period + (offset % period); d < end; d += period) {
      const s0 = Math.max(start, d);
      const s1 = Math.min(end, d + dash);
      if (s1 > s0) g.moveTo(ax + ux * s0, ay + uy * s0).lineTo(ax + ux * s1, ay + uy * s1);
    }
    g.stroke({ width, color, alpha: moving ? 1 : 0.45 });

    // Arrowhead at the target end
    const h = this.tile * 0.16;
    const tx = ax + ux * end;
    const ty = ay + uy * end;
    g.poly([
      tx,
      ty,
      tx - ux * h - uy * h * 0.7,
      ty - uy * h + ux * h * 0.7,
      tx - ux * h + uy * h * 0.7,
      ty - uy * h - ux * h * 0.7,
    ]).fill({ color, alpha: moving ? 1 : 0.45 });
  }

  private drawLinks(): void {
    const g = this.links.clear();
    const { factory: f, focusRunning } = this.state;

    for (const id of f.hubOutputs) {
      const m = getMachine(f, id);
      if (!m) continue;
      const moving = machineStatus(f, m, focusRunning) === 'working';
      this.drawBelt(g, f.hubCell, m.cell, COLORS.hubLink, moving);
    }
    for (const m of f.machines) {
      if (m.output === null) continue;
      const to = this.nodeCell(m.output);
      const res = machineOutput(f, m);
      if (!to || !res) continue;
      const moving = machineStatus(f, m, focusRunning) === 'working';
      this.drawBelt(g, m.cell, to, RESOURCE_COLORS[res], moving);
    }
  }

  private drawOverlay(): void {
    const g = this.overlay.clear();
    const t = this.tile;
    const { factory: f, ui, canBuild } = this.state;

    // Link mode: tint every tile a belt from the source could reach
    if (canBuild && ui.mode.type === 'link') {
      const from = ui.mode.from;
      for (let row = 0; row < f.grid.rows; row++) {
        for (let col = 0; col < f.grid.cols; col++) {
          const cell = { col, row };
          if (inLinkRange(f, from, nodeAt(f, cell) ?? 0, cell)) {
            g.rect(col * t, row * t, t, t).fill({ color: COLORS.accent, alpha: 0.08 });
          }
        }
      }
    }

    // Selection outline
    if (ui.selected !== null) {
      const cell = this.nodeCell(ui.selected);
      if (cell) {
        g.rect(cell.col * t + 1, cell.row * t + 1, t - 2, t - 2).stroke({
          width: 3,
          color: COLORS.accent,
        });
      }
    }

    const hover = this.hover;
    if (!hover) return;
    const mode: Mode = ui.mode;

    if (canBuild && (mode.type === 'place' || mode.type === 'move')) {
      const kind: MachineKind | undefined =
        mode.type === 'place' ? mode.kind : getMachine(f, mode.id)?.kind;
      if (!kind) return;
      const ok =
        isCellFree(f, hover) &&
        (!isDrill(kind) || depositAt(f.deposits, hover) !== undefined) &&
        (mode.type === 'move' || canAfford(f, kind));
      drawMachine(g, kind, hover.col * t, hover.row * t, t, 0.55);
      g.rect(hover.col * t + 1, hover.row * t + 1, t - 2, t - 2).stroke({
        width: 2,
        color: ok ? COLORS.valid : COLORS.invalid,
      });
      return;
    }

    if (canBuild && mode.type === 'link') {
      const from = this.nodeCell(mode.from);
      if (from) {
        const [ax, ay] = this.center(from);
        const [bx, by] = this.center(hover);
        const reach = inLinkRange(f, mode.from, nodeAt(f, hover) ?? 0, hover);
        g.moveTo(ax, ay)
          .lineTo(bx, by)
          .stroke({ width: 2, color: reach ? COLORS.accent : COLORS.invalid, alpha: 0.8 });
      }
    }

    g.rect(hover.col * t + 1, hover.row * t + 1, t - 2, t - 2).stroke({
      width: 1,
      color: COLORS.glyph,
      alpha: 0.5,
    });
  }
}
