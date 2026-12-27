import { describe, expect, it } from 'vitest';
import {
  STORAGE_SCHEMA_KEY,
  STORAGE_SCHEMA_VERSION,
  loadBooksFromStorage,
  loadLibraryViewModePreference,
  loadShelfRecordsFromStorage,
  mergeBackupState,
  parseBackupPayload,
  runStorageMigrations,
  saveLibraryViewModePreference,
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
      'crreader.crreader.books.v1',
      JSON.stringify([
        baseBook,
        { ...baseBook, id: 'real-1', bookHash: 'hash-real', cloudSyncDisabled: true },
      ])
    );
    storage.setItem(
      'crreader.crreader.annotations.v1',
      JSON.stringify([
        { id: 'a1', bookHash: 'demo-subsuelo' },
        { id: 'a2', bookHash: 'hash-real' },
      ])
    );
    storage.setItem(
      'crreader.crreader.settings.v1',
      JSON.stringify({ driveEnabled: true, driveFolderName: 'CRReaderSync', hyphenation: true })
    );

    const version = runStorageMigrations(storage);
    expect(version).toBe(STORAGE_SCHEMA_VERSION);
    expect(storage.getItem(STORAGE_SCHEMA_KEY)).toBe(String(STORAGE_SCHEMA_VERSION));

    const books = JSON.parse(storage.getItem('crreader.crreader.books.v1') ?? '[]') as BookRecord[];
    expect(books).toHaveLength(1);
    expect(books[0]!.bookHash).toBe('hash-real');
    expect(books[0]).not.toHaveProperty('cloudSyncDisabled');

    const annotations = JSON.parse(
      storage.getItem('crreader.crreader.annotations.v1') ?? '[]'
    ) as Array<{ id: string }>;
    expect(annotations.map((a) => a.id)).toEqual(['a2']);

    const settings = JSON.parse(storage.getItem('crreader.crreader.settings.v1') ?? '{}') as Record<
      string,
      unknown
    >;
    expect(settings).not.toHaveProperty('driveEnabled');
    expect(settings).not.toHaveProperty('driveFolderName');
    expect(settings.hyphenation).toBe(true);
  });

  it('es idempotente y no falla con datos corruptos', () => {
    const storage = new MemoryStorage();
    storage.setItem('crreader.crreader.books.v1', 'no-json');
    expect(runStorageMigrations(storage)).toBe(STORAGE_SCHEMA_VERSION);
    expect(runStorageMigrations(storage)).toBe(STORAGE_SCHEMA_VERSION);
  });

  it('loadBooksFromStorage filtra registros demo', () => {
    const storage = new MemoryStorage();
    storage.setItem(
      'crreader.crreader.books.v1',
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

  it('v3 quita la estantería automática Importados sin tocar una creada explícitamente', () => {
    const legacy = new MemoryStorage();
    legacy.setItem(STORAGE_SCHEMA_KEY, '2');
    legacy.setItem(
      'crreader.crreader.books.v1',
      JSON.stringify([
        { ...baseBook, id: 'r1', bookHash: 'hash-1', shelves: ['Importados', 'Real'] },
      ])
    );
    runStorageMigrations(legacy);
    const legacyBooks = JSON.parse(
      legacy.getItem('crreader.crreader.books.v1') ?? '[]'
    ) as BookRecord[];
    expect(legacyBooks[0]!.shelves).toEqual(['Real']);

    const explicit = new MemoryStorage();
    explicit.setItem(STORAGE_SCHEMA_KEY, '2');
    explicit.setItem(
      'crreader.crreader.books.v1',
      JSON.stringify([
        { ...baseBook, id: 'r2', bookHash: 'hash-2', shelves: ['Importados'] },
      ])
    );
    explicit.setItem(
      'crreader.crreader.shelves.v1',
      JSON.stringify([
        {
          id: 'importados',
          name: 'Importados',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ])
    );
    runStorageMigrations(explicit);
    const explicitBooks = JSON.parse(
      explicit.getItem('crreader.crreader.books.v1') ?? '[]'
    ) as BookRecord[];
    expect(explicitBooks[0]!.shelves).toEqual(['Importados']);
  });

  it('una instalación nueva arranca sin libros ni estanterías', () => {
    const storage = new MemoryStorage();
    const previous = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      value: storage,
      configurable: true,
      writable: true,
    });
    try {
      expect(loadBooksFromStorage()).toEqual([]);
      expect(loadShelfRecordsFromStorage()).toEqual([]);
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

  it('persiste la vista de biblioteca y valida el valor en respaldos', () => {
    const storage = new MemoryStorage();
    const previous = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      value: storage,
      configurable: true,
      writable: true,
    });
    try {
      expect(loadLibraryViewModePreference('grid')).toBe('grid');
      saveLibraryViewModePreference('list');
      expect(loadLibraryViewModePreference('grid')).toBe('list');
      storage.setItem('crreader.crreader.viewMode.v1', JSON.stringify('mosaic'));
      expect(loadLibraryViewModePreference('grid')).toBe('grid');
      expect(loadLibraryViewModePreference('list')).toBe('list');
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        value: previous,
        configurable: true,
        writable: true,
      });
    }

    expect(parseBackupPayload(JSON.stringify({ version: 3, viewMode: 'list' }))?.viewMode).toBe(
      'list'
    );
    expect(
      parseBackupPayload(JSON.stringify({ version: 3, viewMode: 'invalida' }))?.viewMode
    ).toBeUndefined();
  });
});
