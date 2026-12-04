import { describe, expect, it } from 'vitest';
import { isDrill, MACHINE_KINDS, MACHINES, ratesPerMinute, sparksForFocus } from './machines';

describe('machine catalog', () => {
  it('has a Drill plus five converters, none of which creates Sparks', () => {
    // Sparks come only from focus rewards and Drills (which run only during focus),
    // so total output stays bounded by study time.
    expect(MACHINE_KINDS).toHaveLength(6);
    const converters = MACHINE_KINDS.filter((k) => !isDrill(k));
    expect(converters).toHaveLength(5);
    for (const kind of converters) expect(MACHINES[kind].recipe.output).not.toBe('spark');
  });

  it('Drills need no inputs', () => {
    expect(isDrill('drill')).toBe(true);
    expect(MACHINES.drill.recipe.inputs).toEqual({});
  });

  it('every machine has a positive cost and a sane recipe', () => {
    for (const kind of MACHINE_KINDS) {
      const { cost, recipe } = MACHINES[kind];
      expect(Object.values(cost).some((n) => n > 0)).toBe(true);
      expect(recipe.seconds).toBeGreaterThan(0);
      expect(Number.isInteger(recipe.seconds)).toBe(true);
      expect(recipe.outputAmount).toBeGreaterThan(0);
    }
  });
});

describe('rates', () => {
  it('converts recipes to per-minute rates', () => {
    expect(ratesPerMinute('coiler')).toEqual({ output: 6, inputs: { spark: 12 } });
    expect(ratesPerMinute('fuser')).toEqual({ output: 4, inputs: { coil: 8, spark: 8 } });
  });
});

describe('focus reward', () => {
  it('grants 4 Sparks per focus minute', () => {
    expect(sparksForFocus(25 * 60_000)).toBe(100);
    expect(sparksForFocus(50 * 60_000)).toBe(200);
    expect(sparksForFocus(60_000)).toBe(4);
  });
});
