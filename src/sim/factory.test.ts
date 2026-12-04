import { describe, expect, it } from 'vitest';
import {
  HUB,
  LAND_COSTS,
  NOT_YOUR_LAND,
  addResources,
  expandLand,
  nextExpansion,
  inLinkRange,
  tileDistance,
  build,
  connect,
  createFactory,
  disconnect,
  moveMachine,
  nodeAt,
  removeMachine,
  type Factory,
  type Result,
} from './factory';
import { inRect } from './grid';
import { at, buildAt, depositCell, freeCellNear, plainCell, richFactory } from './testing';

function ok<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.reason);
  return r.value;
}

function rich(): Factory {
  return richFactory();
}

describe('build', () => {
  it('pays the cost and places the machine', () => {
    const f = addResources(createFactory(), { spark: 25 });
    const next = ok(build(f, 'coiler', at(-1, -1)));
    expect(next.inventory.spark).toBe(5);
    expect(next.machines).toHaveLength(1);
    expect(next.machines[0]).toMatchObject({ id: 1, kind: 'coiler', output: null });
    // original untouched
    expect(f.machines).toHaveLength(0);
    expect(f.inventory.spark).toBe(25);
  });

  it('refuses when resources are short', () => {
    const f = addResources(createFactory(), { spark: 19 });
    expect(build(f, 'coiler', at(-1, -1))).toEqual({
      ok: false,
      reason: 'Not enough resources.',
    });
  });

  it('refuses occupied, hub and off-grid tiles', () => {
    const f = ok(build(rich(), 'coiler', at(-1, -1)));
    expect(build(f, 'coiler', at(-1, -1)).ok).toBe(false);
    expect(build(f, 'coiler', f.hubCell).ok).toBe(false);
    expect(build(f, 'coiler', { col: -1, row: 0 }).ok).toBe(false);
    expect(build(f, 'coiler', { col: 0, row: 99 }).ok).toBe(false);
  });
});

describe('connect', () => {
  function threeMachines(): Factory {
    let f = rich();
    f = ok(build(f, 'coiler', at(-1, -1))); // 1: spark -> coil
    f = ok(build(f, 'fuser', at(0, -1))); // 2: coil + spark -> core
    f = ok(build(f, 'crucible', at(1, -1))); // 3: coil -> core
    return f;
  }

  it('links hub -> machine and machine -> machine/hub', () => {
    let f = threeMachines();
    f = ok(connect(f, HUB, 1));
    f = ok(connect(f, 1, 2));
    f = ok(connect(f, 2, HUB));
    expect(f.hubOutputs).toEqual([1]);
    expect(f.machines.map((m) => m.output)).toEqual([2, HUB, null]);
  });

  it('linking again replaces the single output', () => {
    let f = ok(connect(threeMachines(), 1, 2));
    f = ok(connect(f, 1, 3));
    expect(f.machines[0].output).toBe(3);
  });

  it('rejects resources the target cannot use', () => {
    const r = connect(threeMachines(), 2, 3); // core into a crucible
    expect(r).toEqual({ ok: false, reason: 'Crucible does not use that resource.' });
  });

  it('rejects loops', () => {
    let f = rich();
    f = ok(build(f, 'kiln', at(-1, -1))); // uses core, makes core
    f = ok(build(f, 'kiln', at(0, -1)));
    f = ok(connect(f, 1, 2));
    expect(connect(f, 2, 1)).toEqual({ ok: false, reason: 'That link would make a loop.' });
  });

  it('rejects self links, unknown ids and hub -> hub', () => {
    const f = threeMachines();
    expect(connect(f, 1, 1).ok).toBe(false);
    expect(connect(f, 1, 42).ok).toBe(false);
    expect(connect(f, 42, 1).ok).toBe(false);
    expect(connect(f, HUB, HUB).ok).toBe(false);
  });
});

describe('drills and deposits', () => {
  it('a new factory has deposits', () => {
    const f = createFactory();
    expect(f.deposits.some((d) => d.resource === 'spark')).toBe(true);
    expect(f.deposits.some((d) => d.resource === 'coil')).toBe(true);
  });

  it('drills must sit on a deposit; other machines may go anywhere free', () => {
    const f = richFactory();
    expect(build(f, 'drill', plainCell(f))).toEqual({
      ok: false,
      reason: 'Drills must sit on a deposit.',
    });
    expect(build(f, 'drill', depositCell(f, 'spark')).ok).toBe(true);
    expect(build(f, 'coiler', depositCell(f, 'spark')).ok).toBe(true);
  });

  it('a drill outputs its deposit resource for linking purposes', () => {
    let f = richFactory();
    f = buildAt(f, 'drill', depositCell(f, 'coil')); // 1: mines coils
    f = buildAt(f, 'drill', depositCell(f, 'spark')); // 2: mines sparks
    f = buildAt(f, 'crucible', freeCellNear(f, f.machines[0].cell)); // 3: uses coils
    expect(connect(f, 1, 3).ok).toBe(true);
    expect(connect(f, 2, 3)).toEqual({
      ok: false,
      reason: 'Crucible does not use that resource.',
    });
  });
});

describe('move, remove, disconnect', () => {
  /** Hub -> Coiler(1) -> Fuser(2) -> Hub, Hub also feeds the Fuser. */
  function chain(): Factory {
    let f = rich();
    f = buildAt(f, 'coiler', at(-1, -1));
    f = buildAt(f, 'fuser', at(0, -1));
    for (const [a, b] of [
      [HUB, 1],
      [HUB, 2],
      [1, 2],
      [2, HUB],
    ] as const) {
      f = ok(connect(f, a, b));
    }
    return f;
  }

  it('moving keeps links and frees the old tile', () => {
    const f = ok(moveMachine(chain(), 1, at(-2, 0)));
    expect(f.machines[0].cell).toEqual(at(-2, 0));
    expect(f.machines[0].output).toBe(2);
    expect(f.hubOutputs).toEqual([1, 2]);
    expect(nodeAt(f, at(-1, -1))).toBeNull();
    expect(nodeAt(f, at(-2, 0))).toBe(1);
  });

  it('moving onto a taken tile, or a drill off a deposit, fails', () => {
    const f = chain();
    expect(moveMachine(f, 1, at(0, -1)).ok).toBe(false);
    expect(moveMachine(f, 1, f.hubCell).ok).toBe(false);
    const d = buildAt(f, 'drill', depositCell(f, 'spark'));
    expect(moveMachine(d, 3, plainCell(d))).toEqual({
      ok: false,
      reason: 'Drills must sit on a deposit.',
    });
  });

  it('a drill moved to a different deposit drops a link that no longer fits', () => {
    let f = rich();
    f = buildAt(f, 'drill', depositCell(f, 'coil')); // 1
    f = buildAt(f, 'crucible', freeCellNear(f, f.machines[0].cell)); // 2 (uses coils)
    f = ok(connect(f, 1, 2));
    f = ok(moveMachine(f, 1, depositCell(f, 'spark')));
    expect(f.machines[0].output).toBeNull();
  });

  it('removing refunds the cost and returns buffered items, and clears links to it', () => {
    let f = chain();
    f.machines[1].buffer.coil = 3; // pretend the fuser holds 3 coils
    const before = f.inventory;
    f = ok(removeMachine(f, 2));
    expect(f.machines.map((m) => m.id)).toEqual([1]);
    expect(f.machines[0].output).toBeNull(); // coiler pointed at the fuser
    expect(f.hubOutputs).toEqual([1]);
    expect(f.inventory).toEqual({ ...before, spark: before.spark + 40, coil: before.coil + 8 + 3 });
  });

  it('build then remove is free', () => {
    const f = rich();
    const g = ok(removeMachine(buildAt(f, 'kiln', at(-1, -1)), 1));
    expect(g.inventory).toEqual(f.inventory);
  });

  it('disconnect removes machine and hub links', () => {
    let f = ok(disconnect(chain(), 1, 2));
    expect(f.machines[0].output).toBeNull();
    f = ok(disconnect(f, HUB, 2));
    expect(f.hubOutputs).toEqual([1]);
  });
});

describe('belt range', () => {
  it('measures distance in king moves', () => {
    expect(tileDistance({ col: 0, row: 0 }, { col: 3, row: 3 })).toBe(3);
    expect(tileDistance({ col: 0, row: 0 }, { col: 4, row: 1 })).toBe(4);
  });

  it('machine belts reach 4 tiles, hub belts 5', () => {
    let f = rich();
    f = buildAt(f, 'coiler', at(-1, -1)); // 1
    f = buildAt(f, 'fuser', at(3, 3)); // 2: 4 away from 1 (diagonal)
    f = buildAt(f, 'fuser', at(4, 3)); // 3: 5 away from 1
    f = buildAt(f, 'coiler', at(5, 0)); // 4: 5 from the hub
    f = buildAt(f, 'coiler', at(-6, 0)); // 5: 6 from the hub
    expect(connect(f, 1, 2).ok).toBe(true);
    expect(connect(f, 1, 3)).toEqual({ ok: false, reason: 'Too far: belts reach 4 tiles.' });
    expect(connect(f, HUB, 4).ok).toBe(true);
    expect(connect(f, 4, HUB).ok).toBe(true);
    expect(connect(f, HUB, 5)).toEqual({
      ok: false,
      reason: 'Too far: belts reach 5 tiles from the Hub.',
    });
    expect(connect(f, 5, HUB).ok).toBe(false);
  });

  it('inLinkRange answers for a candidate tile', () => {
    let f = buildAt(rich(), 'coiler', at(0, -1));
    f = buildAt(f, 'fuser', at(0, 1));
    expect(inLinkRange(f, 1, 2, at(4, -1))).toBe(true);
    expect(inLinkRange(f, 1, 2, at(5, -1))).toBe(false);
    expect(inLinkRange(f, HUB, 1, at(5, 5))).toBe(true);
  });

  it('moving a machine out of reach drops those belts and keeps the rest', () => {
    let f = rich();
    f = buildAt(f, 'coiler', at(-1, 0)); // 1
    f = buildAt(f, 'fuser', at(-2, 0)); // 2
    for (const [a, b] of [
      [HUB, 1],
      [HUB, 2],
      [1, 2],
      [2, HUB],
    ] as const) {
      f = ok(connect(f, a, b));
    }
    // The fuser moves to 5 tiles from the coiler and 6 from the hub.
    f = ok(moveMachine(f, 2, at(-6, 0)));
    expect(f.machines[0].output).toBeNull(); // coiler -> fuser: 5 > 4
    expect(f.machines[1].output).toBeNull(); // fuser -> hub: 6 > 5
    expect(f.hubOutputs).toEqual([1]); // hub -> fuser dropped, hub -> coiler kept
  });
});

describe('land', () => {
  it('a new factory owns an 8x6 plot around the hub on a 20x14 map', () => {
    const f = createFactory();
    expect(f.grid).toEqual({ cols: 20, rows: 14 });
    expect(f.land).toMatchObject({ cols: 8, rows: 6 });
    expect(inRect(f.land, f.hubCell)).toBe(true);
    expect(f.landLevel).toBe(0);
  });

  it('building or moving outside your land is refused with an explanation', () => {
    const f = addResources(createFactory(), { spark: 100 });
    const outside = { col: 0, row: 0 };
    expect(build(f, 'coiler', outside)).toEqual({ ok: false, reason: NOT_YOUR_LAND });
    const g = buildAt(f, 'coiler', at(1, 1));
    expect(moveMachine(g, 1, outside)).toEqual({ ok: false, reason: NOT_YOUR_LAND });
  });

  it('expanding pays the cost and adds a ring of tiles', () => {
    const f = addResources(createFactory(), { spark: 60 });
    const before = f.land;
    const g = ok(expandLand(f));
    expect(g.inventory.spark).toBe(10);
    expect(g.land).toEqual({
      col: before.col - 1,
      row: before.row - 1,
      cols: before.cols + 2,
      rows: before.rows + 2,
    });
    expect(g.landLevel).toBe(1);
    expect(expandLand(g)).toEqual({ ok: false, reason: 'Not enough resources.' });
  });

  it('six expansions own the whole map, then there is nothing left to buy', () => {
    let f = richFactory();
    f = { ...f, land: createFactory().land, landLevel: 0 };
    for (let i = 0; i < LAND_COSTS.length; i++) f = ok(expandLand(f));
    expect(f.land).toEqual({ col: 0, row: 0, cols: 20, rows: 14 });
    expect(nextExpansion(f)).toBeNull();
    expect(expandLand(f)).toEqual({ ok: false, reason: 'All land is already yours.' });
  });

  it('costs escalate from Sparks to Coils to Cores', () => {
    expect(LAND_COSTS[0]).toEqual({ spark: 50 });
    expect(LAND_COSTS.at(-1)).toEqual({ core: 70 });
  });
});
