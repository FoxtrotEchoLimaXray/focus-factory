import { describe, expect, it } from 'vitest';
import { MACHINE_KINDS, MACHINES, ratesPerMinute, sparksForFocus } from './machines';

describe('machine catalog', () => {
  it('has five machines, none of which creates Sparks', () => {
    // Sparks come only from focus sessions, so total output stays bounded by studying.
    expect(MACHINE_KINDS).toHaveLength(5);
    for (const kind of MACHINE_KINDS) expect(MACHINES[kind].recipe.output).not.toBe('spark');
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
