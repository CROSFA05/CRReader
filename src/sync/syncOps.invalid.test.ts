import { describe, expect, it } from 'vitest';
import type { BookRecord } from '../types';
import type { SyncFileAdapter } from './SyncFileAdapter';
import { syncFromFile, writeSyncFile, type SyncLocalState } from './syncOps';

function makeAdapter(initial: string | null) {
  let content = initial;
  let writes = 0;
  const backups: string[] = [];
  const adapter: SyncFileAdapter = {
    isLinked: async () => true,
    link: async () => undefined,
    unlink: async () => undefined,
    read: async () => content,
    write: async (next) => {
      writes += 1;
      content = next;
    },
    backup: async (previous) => {
      backups.push(previous);
    },
    describe: async () => ({ name: 'crreader-sync.json' }),
  };
  return {
    adapter,
    get content() {
      return content;
    },
    get writes() {
      return writes;
    },
    backups,
  };
}

const local: SyncLocalState = {
  deviceId: 'dev-local',
  books: [
    {
      id: 'b1',
      bookHash: 'hash-1',
      title: 'Libro local',
      author: 'Autor',
      shelves: [],
      favorite: false,
      progress: 12,
      chapterIndex: 0,
      locatorCfi: '',
      completed: false,
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  annotations: [],
  shelves: [],
};

describe('protección del archivo de sincronización', () => {
  it('syncFromFile marca error invalid-remote si el archivo está dañado', async () => {
    const fake = makeAdapter('{esto no es json');
    const result = await syncFromFile(fake.adapter, local);
    expect(result.error).toBe('invalid-remote');
    expect(result.changed).toBe(false);
  });

  it('writeSyncFile no sobrescribe un archivo dañado', async () => {
    const fake = makeAdapter('{"books": [');
    const result = await writeSyncFile(fake.adapter, local);
    expect(result.error).toBe('invalid-remote');
    expect(fake.writes).toBe(0);
    expect(fake.content).toBe('{"books": [');
    expect(fake.backups).toHaveLength(0);
  });

  it('writeSyncFile respalda el contenido válido antes de escribir y fusiona', async () => {
    const remote = {
      version: 3,
      deviceId: 'dev-remote',
      exportedAt: '2026-01-02T00:00:00.000Z',
      books: [
        {
          ...local.books[0]!,
          id: 'b2',
          bookHash: 'hash-2',
          title: 'Libro remoto',
          updatedAt: '2026-01-02T00:00:00.000Z',
        },
      ],
    };
    const initialRaw = JSON.stringify(remote);
    const fake = makeAdapter(initialRaw);
    const result = await writeSyncFile(fake.adapter, local);
    expect(result.error).toBeUndefined();
    expect(result.changed).toBe(true);
    expect(result.mergedState.books).toHaveLength(2);
    expect(fake.backups).toEqual([initialRaw]);
    expect(fake.writes).toBe(1);
    const written = JSON.parse(fake.content ?? '{}') as { books: BookRecord[] };
    expect(written.books.map((b) => b.bookHash).sort()).toEqual(['hash-1', 'hash-2']);

    const second = await writeSyncFile(fake.adapter, result.mergedState);
    expect(second.error).toBeUndefined();
    expect(second.changed).toBe(false);
    expect(fake.writes).toBe(1);
    expect(fake.backups).toHaveLength(1);
  });

  it('descarta registros demo al fusionar y al construir el payload', async () => {
    const fake = makeAdapter(
      JSON.stringify({
        version: 3,
        books: [
          {
            ...local.books[0]!,
            id: 'demo-1',
            bookHash: 'demo-subsuelo',
            title: 'Demo',
          },
        ],
      })
    );
    const result = await writeSyncFile(fake.adapter, local);
    expect(result.mergedState.books).toHaveLength(1);
    expect(result.mergedState.books[0]!.bookHash).toBe('hash-1');
    expect(fake.content).not.toContain('demo-subsuelo');
  });
});
