import { get, readable, writable, type Readable } from 'svelte/store';
import {
  connect,
  disconnect,
  build,
  moveMachine,
  removeMachine,
  type Factory,
  type NodeId,
  type Result,
} from '../sim/factory';
import type { Cell } from '../sim/grid';
import type { MachineKind } from '../sim/machines';
import type { TimerCommand, TimerSettings } from '../sim/timer';
import {
  buildWindowRemainingMs,
  catchUp,
  commandWorld,
  createWorld,
  factoryAction,
  setWorldSettings,
  TICK_MS,
  type CatchUpReport,
  type World,
} from '../sim/world';
import { INITIAL_UI, reconcile, tap, type Action, type Mode, type UiState } from './interaction';

/** Gaps at least this long show a "while you were away" summary. */
export const AWAY_REPORT_MS = 5 * 60_000;

export interface Toast {
  text: string;
  id: number;
}

/**
 * Owns the world state and runs the fixed 1 Hz tick. The interval only
 * *triggers* a catch-up to the current clock; it never counts anything.
 * Also owns the UI tool state shared by the Svelte panels and the renderer.
 */
export class Game {
  private readonly store;
  readonly state: Readable<World>;
  private readonly uiStore = writable<UiState>(INITIAL_UI);
  readonly ui: Readable<UiState> = { subscribe: this.uiStore.subscribe };
  private readonly toastStore = writable<Toast | null>(null);
  readonly toast: Readable<Toast | null> = { subscribe: this.toastStore.subscribe };
  private readonly awayStore = writable<CatchUpReport | null>(null);
  readonly away: Readable<CatchUpReport | null> = { subscribe: this.awayStore.subscribe };

  private intervalId: ReturnType<typeof setInterval> | undefined;
  private toastId = 0;

  /** Game clock for display, refreshed 4x per second (the sim tick is separate). */
  readonly now: Readable<number>;

  constructor(
    readonly clock: () => number = Date.now,
    initial?: World,
  ) {
    this.store = writable<World>(initial ?? createWorld(clock()));
    this.state = { subscribe: this.store.subscribe };
    this.now = readable(clock(), (set) => {
      const id = setInterval(() => set(clock()), 250);
      return () => clearInterval(id);
    });
  }

  /** Current state snapshot (handy outside Svelte, e.g. the renderer or the console). */
  get world(): World {
    return get(this.store);
  }

  startLoop(): void {
    this.tick();
    this.intervalId = setInterval(() => this.tick(), TICK_MS);
    // Browsers throttle timers in hidden tabs; catch up as soon as we're visible.
    document.addEventListener('visibilitychange', this.onVisible);
  }

  stopLoop(): void {
    clearInterval(this.intervalId);
    document.removeEventListener('visibilitychange', this.onVisible);
  }

  private readonly onVisible = () => {
    if (document.visibilityState === 'visible') this.tick();
  };

  tick(): void {
    const r = catchUp(this.world, this.clock());
    this.store.set(r.world);
    if (r.report.awayMs >= AWAY_REPORT_MS) this.awayStore.set(r.report);
    // Leaving the build window drops any half-finished build tool.
    if (!this.canBuild() && get(this.uiStore).mode.type !== 'select') {
      this.uiStore.update((ui) => ({ ...ui, mode: { type: 'select' } }));
    }
  }

  command(cmd: TimerCommand): void {
    this.tick(); // capped catch-up first
    this.store.update((w) => commandWorld(w, cmd, this.clock()).world);
    this.tick();
  }

  setSettings(settings: TimerSettings): void {
    this.store.update((w) => setWorldSettings(w, settings));
  }

  canBuild(): boolean {
    return buildWindowRemainingMs(this.world, this.clock()) > 0;
  }

  // ---- Factory actions (only succeed inside the build window) ----

  build(kind: MachineKind, cell: Cell): Result<World> {
    return this.changeFactory((f) => build(f, kind, cell));
  }

  move(id: number, cell: Cell): Result<World> {
    return this.changeFactory((f) => moveMachine(f, id, cell));
  }

  remove(id: number): Result<World> {
    return this.changeFactory((f) => removeMachine(f, id));
  }

  connect(from: NodeId, to: NodeId): Result<World> {
    return this.changeFactory((f) => connect(f, from, to));
  }

  disconnect(from: NodeId, to: NodeId): Result<World> {
    return this.changeFactory((f) => disconnect(f, from, to));
  }

  private changeFactory(action: (f: Factory) => Result<Factory>): Result<World> {
    this.tick(); // act on an up-to-date world
    const r = factoryAction(this.world, this.clock(), action);
    if (r.ok) {
      this.store.set(r.value);
      this.uiStore.update((ui) => reconcile(ui, r.value.factory));
    } else {
      this.showToast(r.reason);
    }
    return r;
  }

  // ---- UI tools ----

  setMode(mode: Mode): void {
    if (mode.type !== 'select' && !this.canBuild()) return;
    this.uiStore.update((ui) => ({ ...ui, mode }));
  }

  select(node: NodeId | null): void {
    this.uiStore.set({ mode: { type: 'select' }, selected: node });
  }

  /** A tap on a grid tile, from the renderer. */
  tapCell(cell: Cell): void {
    const r = tap(get(this.uiStore), this.world.factory, cell);
    this.uiStore.set(r.ui);
    if (r.message) this.showToast(r.message);
    if (r.action) this.run(r.action);
  }

  private run(a: Action): void {
    if (a.type === 'build') this.build(a.kind, a.cell);
    else if (a.type === 'move') this.move(a.id, a.cell);
    else this.connect(a.from, a.to);
  }

  dismissAway(): void {
    this.awayStore.set(null);
  }

  /** Start over with a fresh world (the caller handles confirmation). */
  resetWorld(): void {
    this.store.set(createWorld(this.clock()));
    this.uiStore.set(INITIAL_UI);
    this.awayStore.set(null);
  }

  showToast(text: string): void {
    this.toastStore.set({ text, id: ++this.toastId });
  }
}
