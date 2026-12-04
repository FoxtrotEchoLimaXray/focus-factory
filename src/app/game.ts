import { get, writable, type Readable } from 'svelte/store';
import type { Cell } from '../sim/grid';
import { build, connect, type Factory, type NodeId, type Result } from '../sim/factory';
import type { MachineKind } from '../sim/machines';
import type { TimerCommand, TimerSettings } from '../sim/timer';
import {
  advanceWorld,
  commandWorld,
  createWorld,
  setWorldSettings,
  TICK_MS,
  updateFactory,
  type World,
} from '../sim/world';

/**
 * Owns the world state and runs the fixed 1 Hz tick. The interval only
 * *triggers* a catch-up to the current clock; it never counts anything.
 */
export class Game {
  private readonly store;
  readonly state: Readable<World>;

  private intervalId: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly clock: () => number = Date.now) {
    this.store = writable<World>(createWorld(clock()));
    this.state = { subscribe: this.store.subscribe };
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
    this.store.update((w) => advanceWorld(w, this.clock()).world);
  }

  command(cmd: TimerCommand): void {
    this.store.update((w) => commandWorld(w, cmd, this.clock()).world);
  }

  setSettings(settings: TimerSettings): void {
    this.store.update((w) => setWorldSettings(w, settings));
  }

  // Factory actions. Milestone 4 restricts these to breaks and adds the grid UI.

  build(kind: MachineKind, cell: Cell): Result<Factory> {
    return this.changeFactory((f) => build(f, kind, cell));
  }

  connect(from: NodeId, to: NodeId): Result<Factory> {
    return this.changeFactory((f) => connect(f, from, to));
  }

  private changeFactory(action: (f: Factory) => Result<Factory>): Result<Factory> {
    this.tick(); // act on an up-to-date factory
    const r = action(this.world.factory);
    if (r.ok) this.store.update((w) => updateFactory(w, r.value));
    return r;
  }
}
