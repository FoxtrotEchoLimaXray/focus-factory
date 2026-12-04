/** Where saves live. localStorage today; an IndexedDB adapter can replace it. */
export interface SaveStorage {
  read(): string | null;
  write(data: string): void;
  /** Keep a copy of a save we could not load, so it is never silently lost. */
  backup(data: string, now: number): void;
  clear(): void;
}

export const SAVE_KEY = 'focus-factory:save';

export function localSaveStorage(ls: Storage = localStorage): SaveStorage {
  return {
    read: () => ls.getItem(SAVE_KEY),
    write: (data) => ls.setItem(SAVE_KEY, data),
    backup: (data, now) => ls.setItem(`${SAVE_KEY}:backup:${now}`, data),
    clear: () => ls.removeItem(SAVE_KEY),
  };
}

/** In-memory storage for tests. */
export function memorySaveStorage(initial: string | null = null): SaveStorage & {
  data: string | null;
  backups: string[];
} {
  const s = {
    data: initial,
    backups: [] as string[],
    read: () => s.data,
    write: (d: string) => {
      s.data = d;
    },
    backup: (d: string) => {
      s.backups.push(d);
    },
    clear: () => {
      s.data = null;
    },
  };
  return s;
}
