import { describe, expect, it } from 'vitest';
import {
  STORAGE_SCHEMA_KEY,
  STORAGE_SCHEMA_VERSION,
  loadBooksFromStorage,
  mergeBackupState,
  runStorageMigrations,
  type StorageLike,
} from './storage';
import type { BookRecord } from './types';

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

const baseBook: BookRecord = {
  id: 'demo-1',
  bookHash: 'demo-subsuelo',
  title: 'Demo',
  author: 'Autor',
  shelves: [],
  favorite: false,
  progress: 0,
  chapterIndex: 0,
  locatorCfi: '',
  completed: false,
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('migraciones de almacenamiento', () => {
  it('limpia demo, anotaciones demo y campos heredados de Drive', () => {
    const storage = new MemoryStorage();
    storage.setItem(
      'crreader.aquila.books.v1',
      JSON.stringify([
        baseBook,
        { ...baseBook, id: 'real-1', bookHash: 'hash-real', cloudSyncDisabled: true },
      ])
    );
    storage.setItem(
      'crreader.aquila.annotations.v1',
      JSON.stringify([
        { id: 'a1', bookHash: 'demo-subsuelo' },
        { id: 'a2', bookHash: 'hash-real' },
      ])
    );
    storage.setItem(
      'crreader.aquila.settings.v1',
      JSON.stringify({ driveEnabled: true, driveFolderName: 'CRReaderSync', hyphenation: true })
    );

    const version = runStorageMigrations(storage);
    expect(version).toBe(STORAGE_SCHEMA_VERSION);
    expect(storage.getItem(STORAGE_SCHEMA_KEY)).toBe(String(STORAGE_SCHEMA_VERSION));

    const books = JSON.parse(storage.getItem('crreader.aquila.books.v1') ?? '[]') as BookRecord[];
    expect(books).toHaveLength(1);
    expect(books[0]!.bookHash).toBe('hash-real');
    expect(books[0]).not.toHaveProperty('cloudSyncDisabled');

    const annotations = JSON.parse(
      storage.getItem('crreader.aquila.annotations.v1') ?? '[]'
    ) as Array<{ id: string }>;
    expect(annotations.map((a) => a.id)).toEqual(['a2']);

    const settings = JSON.parse(storage.getItem('crreader.aquila.settings.v1') ?? '{}') as Record<
      string,
      unknown
    >;
    expect(settings).not.toHaveProperty('driveEnabled');
    expect(settings).not.toHaveProperty('driveFolderName');
    expect(settings.hyphenation).toBe(true);
  });

  it('es idempotente y no falla con datos corruptos', () => {
    const storage = new MemoryStorage();
    storage.setItem('crreader.aquila.books.v1', 'no-json');
    expect(runStorageMigrations(storage)).toBe(STORAGE_SCHEMA_VERSION);
    expect(runStorageMigrations(storage)).toBe(STORAGE_SCHEMA_VERSION);
  });

  it('loadBooksFromStorage filtra registros demo', () => {
    const storage = new MemoryStorage();
    storage.setItem(
      'crreader.aquila.books.v1',
      JSON.stringify([baseBook, { ...baseBook, id: 'real-1', bookHash: 'hash-real' }])
    );
    const previous = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      value: storage,
      configurable: true,
      writable: true,
    });
    try {
      const books = loadBooksFromStorage();
      expect(books).toHaveLength(1);
      expect(books[0]!.id).toBe('real-1');
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        value: previous,
        configurable: true,
        writable: true,
      });
    }
  });

  it('mergeBackupState descarta libros demo de un respaldo antiguo', () => {
    const merged = mergeBackupState(
      { books: [], annotations: [], customThemes: [] },
      {
        books: [
          baseBook,
          { ...baseBook, id: 'real-1', bookHash: 'hash-real', updatedAt: '2026-02-01T00:00:00.000Z' },
        ],
      }
    );
    expect(merged.books).toHaveLength(1);
    expect(merged.books[0]!.bookHash).toBe('hash-real');
  });
});
