import { describe, expect, it } from 'vitest';
import { createWorld } from '../sim/world';
import { serialize } from './format';
import { loadWorld } from './load';
import { memorySaveStorage } from './storage';

const T0 = 1_700_000_000_000;

describe('loadWorld', () => {
  it('starts fresh with no save', () => {
    expect(loadWorld(memorySaveStorage(), T0)).toEqual({});
  });

  it('loads a valid save', () => {
    const w = createWorld(T0);
    expect(loadWorld(memorySaveStorage(serialize(w, T0)), T0).world).toEqual(w);
  });

  it('backs up an unreadable save before starting fresh', () => {
    const storage = memorySaveStorage('garbage');
    const r = loadWorld(storage, T0);
    expect(r.world).toBeUndefined();
    expect(r.message).toMatch(/backup/);
    expect(storage.backups).toEqual(['garbage']);
  });

  it('survives storage that throws', () => {
    const storage = {
      ...memorySaveStorage(),
      read: () => {
        throw new Error('denied');
      },
    };
    expect(loadWorld(storage, T0).message).toBeTruthy();
  });
});
