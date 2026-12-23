import { describe, expect, it } from 'vitest';
import {
  buildLocalSyncPayload,
  mergeSyncPayload,
  parseSyncPayload,
  type SyncLocalState,
} from './syncOps';

const emptyState: SyncLocalState = {
  deviceId: 'dev-a',
  books: [],
  annotations: [],
  shelves: [],
};

describe('buildLocalSyncPayload', () => {
  it('omite customThemes, settings y themePrefs', () => {
    const payload = buildLocalSyncPayload(emptyState);
    expect(payload).not.toHaveProperty('customThemes');
    expect(payload).not.toHaveProperty('settings');
    expect(payload).not.toHaveProperty('themePrefs');
    expect(payload).toHaveProperty('books');
    expect(payload).toHaveProperty('annotations');
    expect(payload).toHaveProperty('shelves');
  });
});

describe('mergeSyncPayload', () => {
  it('añade un libro nuevo del incoming', () => {
    const incoming = {
      version: 3,
      deviceId: 'dev-b',
      exportedAt: '2025-01-02T00:00:00.000Z',
      books: [
        {
          id: 'b1',
          bookHash: 'hash1',
          title: 'Libro 1',
          author: 'Autor',
          shelves: [],
          favorite: false,
          progress: 0,
          chapterIndex: 0,
          locatorCfi: '',
          completed: false,
          updatedAt: '2025-01-02T00:00:00.000Z',
        },
      ],
    };
    const merged = mergeSyncPayload(emptyState, incoming);
    expect(merged.books).toHaveLength(1);
    expect(merged.books[0]!.bookHash).toBe('hash1');
  });

  it('gana el libro con updatedAt más reciente', () => {
    const local: SyncLocalState = {
      ...emptyState,
      books: [
        {
          id: 'b1',
          bookHash: 'hash1',
          title: 'Libro 1',
          author: 'Autor',
          shelves: [],
          favorite: false,
          progress: 10,
          chapterIndex: 0,
          locatorCfi: '',
          completed: false,
          updatedAt: '2025-01-01T00:00:00.000Z',
        },
      ],
    };
    const incoming = {
      version: 3,
      deviceId: 'dev-b',
      exportedAt: '2025-01-02T00:00:00.000Z',
      books: [
        {
          id: 'b1',
          bookHash: 'hash1',
          title: 'Libro 1',
          author: 'Autor',
          shelves: [],
          favorite: false,
          progress: 50,
          chapterIndex: 0,
          locatorCfi: '',
          completed: false,
          updatedAt: '2025-01-02T00:00:00.000Z',
        },
      ],
    };
    const merged = mergeSyncPayload(local, incoming);
    expect(merged.books[0]!.progress).toBe(50);
  });

  it('ignora customThemes y themePrefs del incoming', () => {
    const incoming = {
      version: 3,
      deviceId: 'dev-b',
      exportedAt: '2025-01-02T00:00:00.000Z',
      customThemes: [
        {
          id: 'custom-1',
          name: 'Tema',
          bg: '#000',
          surface: '#111',
          card: '#222',
          text: '#fff',
          muted: '#999',
          accent: '#f00',
          border: '#333',
        },
      ],
      themePrefs: {
        libraryTheme: 'aquila-paper',
        readerTheme: 'aquila-sepia',
        readerFollowLibrary: true,
        updatedAt: '2025-01-02T00:00:00.000Z',
      },
    };
    const merged = mergeSyncPayload(emptyState, incoming);
    expect(merged).not.toHaveProperty('customThemes');
    expect(merged).not.toHaveProperty('themePrefs');
  });
});

describe('parseSyncPayload', () => {
  it('devuelve null si el JSON es inválido', () => {
    expect(parseSyncPayload('not json')).toBeNull();
  });

  it('filtra customThemes, settings y themePrefs', () => {
    const raw = JSON.stringify({
      version: 3,
      exportedAt: '2025-01-02T00:00:00.000Z',
      customThemes: [{ id: 'custom-1', name: 'Tema' }],
      settings: { overrideMargins: true },
      themePrefs: {
        libraryTheme: 'aquila-paper',
        readerTheme: 'aquila-sepia',
        readerFollowLibrary: true,
        updatedAt: '2025-01-02T00:00:00.000Z',
      },
      books: [],
    });
    const parsed = parseSyncPayload(raw);
    expect(parsed).not.toBeNull();
    expect(parsed).not.toHaveProperty('customThemes');
    expect(parsed).not.toHaveProperty('settings');
    expect(parsed).not.toHaveProperty('themePrefs');
  });
});