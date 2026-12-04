import { describe, expect, it } from 'vitest';
import {
  HUB,
  addResources,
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
import { buildAt, depositCell, plainCell, richFactory } from './testing';

function ok<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.reason);
  return r.value;
}

function rich(): Factory {
  return addResources(createFactory(), { spark: 1000, coil: 1000, core: 1000 });
}

describe('build', () => {
  it('pays the cost and places the machine', () => {
    const f = addResources(createFactory(), { spark: 25 });
    const next = ok(build(f, 'coiler', { col: 0, row: 0 }));
    expect(next.inventory.spark).toBe(5);
    expect(next.machines).toHaveLength(1);
    expect(next.machines[0]).toMatchObject({ id: 1, kind: 'coiler', output: null });
    // original untouched
    expect(f.machines).toHaveLength(0);
    expect(f.inventory.spark).toBe(25);
  });

  it('refuses when resources are short', () => {
    const f = addResources(createFactory(), { spark: 19 });
    expect(build(f, 'coiler', { col: 0, row: 0 })).toEqual({
      ok: false,
      reason: 'Not enough resources.',
    });
  });

  it('refuses occupied, hub and off-grid tiles', () => {
    const f = ok(build(rich(), 'coiler', { col: 0, row: 0 }));
    expect(build(f, 'coiler', { col: 0, row: 0 }).ok).toBe(false);
    expect(build(f, 'coiler', f.hubCell).ok).toBe(false);
    expect(build(f, 'coiler', { col: -1, row: 0 }).ok).toBe(false);
    expect(build(f, 'coiler', { col: 0, row: 99 }).ok).toBe(false);
  });
});

describe('connect', () => {
  function threeMachines(): Factory {
    let f = rich();
    f = ok(build(f, 'coiler', { col: 0, row: 0 })); // 1: spark -> coil
    f = ok(build(f, 'fuser', { col: 1, row: 0 })); // 2: coil + spark -> core
    f = ok(build(f, 'crucible', { col: 2, row: 0 })); // 3: coil -> core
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
    f = ok(build(f, 'kiln', { col: 0, row: 0 })); // uses core, makes core
    f = ok(build(f, 'kiln', { col: 1, row: 0 }));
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
    f = buildAt(f, 'crucible', plainCell(f)); // 3: uses coils
    expect(connect(f, 1, 3).ok).toBe(true);
    expect(connect(f, 2, 3).ok).toBe(false);
  });
});

describe('move, remove, disconnect', () => {
  /** Hub -> Coiler(1) -> Fuser(2) -> Hub, Hub also feeds the Fuser. */
  function chain(): Factory {
    let f = rich();
    f = buildAt(f, 'coiler', { col: 0, row: 0 });
    f = buildAt(f, 'fuser', { col: 1, row: 0 });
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
    const f = ok(moveMachine(chain(), 1, { col: 0, row: 3 }));
    expect(f.machines[0].cell).toEqual({ col: 0, row: 3 });
    expect(f.machines[0].output).toBe(2);
    expect(f.hubOutputs).toEqual([1, 2]);
    expect(nodeAt(f, { col: 0, row: 0 })).toBeNull();
    expect(nodeAt(f, { col: 0, row: 3 })).toBe(1);
  });

  it('moving onto a taken tile, or a drill off a deposit, fails', () => {
    const f = chain();
    expect(moveMachine(f, 1, { col: 1, row: 0 }).ok).toBe(false);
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
    f = buildAt(f, 'crucible', plainCell(f)); // 2 (uses coils)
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
    const g = ok(removeMachine(buildAt(f, 'kiln', { col: 0, row: 0 }), 1));
    expect(g.inventory).toEqual(f.inventory);
  });

  it('disconnect removes machine and hub links', () => {
    let f = ok(disconnect(chain(), 1, 2));
    expect(f.machines[0].output).toBeNull();
    f = ok(disconnect(f, HUB, 2));
    expect(f.hubOutputs).toEqual([1]);
  });
});
