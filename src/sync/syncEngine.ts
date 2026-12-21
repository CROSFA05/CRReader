import type {
  AnnotationRecord,
  BookRecord,
  CustomTheme,
  DriveSyncAdapter,
  DriveSyncManifest,
  ShelfRecord,
  SyncedThemePrefs,
} from '../types';

export interface SyncEntityState {
  books: BookRecord[];
  annotations: AnnotationRecord[];
  shelves: ShelfRecord[];
  customThemes: CustomTheme[];
  themePrefs: SyncedThemePrefs;
}

export interface SyncRunResult {
  state: SyncEntityState;
  manifestUpdatedAt: string;
  deletedBookHashes: string[];
  uploadedEpubs: number;
  downloadedCovers: Record<string, string>;
}

export function isDemoBookHash(bookHash: string): boolean {
  return bookHash.startsWith('demo-');
}

function toTimestamp(iso?: string): number {
  if (!iso) return 0;
  const ts = Date.parse(iso);
  return Number.isFinite(ts) ? ts : 0;
}

function pickMaxIso(a?: string, b?: string): string | undefined {
  const ta = toTimestamp(a);
  const tb = toTimestamp(b);
  if (ta === 0 && tb === 0) return undefined;
  return new Date(Math.max(ta, tb)).toISOString();
}

function pickMinIso(a?: string, b?: string): string | undefined {
  const ta = toTimestamp(a);
  const tb = toTimestamp(b);
  if (ta === 0) return b;
  if (tb === 0) return a;
  return new Date(Math.min(ta, tb)).toISOString();
}

export function normalizeShelfId(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export function createShelfRecord(name: string, now = new Date().toISOString()): ShelfRecord {
  const clean = name.trim();
  return {
    id: normalizeShelfId(clean),
    name: clean,
    createdAt: now,
    updatedAt: now,
  };
}

export function normalizeShelfRecords(
  input: Array<string | ShelfRecord> | undefined,
  fallbackIso = '1970-01-01T00:00:00.000Z'
): ShelfRecord[] {
  if (!Array.isArray(input)) return [];
  const map = new Map<string, ShelfRecord>();
  for (const raw of input) {
    if (typeof raw === 'string') {
      const clean = raw.trim();
      if (!clean) continue;
      const id = normalizeShelfId(clean);
      if (!map.has(id)) {
        map.set(id, {
          id,
          name: clean,
          createdAt: fallbackIso,
          updatedAt: fallbackIso,
        });
      }
      continue;
    }
    if (!raw || typeof raw !== 'object' || typeof raw.name !== 'string') continue;
    const clean = raw.name.trim();
    if (!clean) continue;
    const id = raw.id?.trim() ? normalizeShelfId(raw.id) : normalizeShelfId(clean);
    map.set(id, {
      id,
      name: clean,
      createdAt: raw.createdAt || raw.updatedAt || fallbackIso,
      updatedAt: raw.updatedAt || raw.createdAt || fallbackIso,
      ...(raw.deletedAt ? { deletedAt: raw.deletedAt } : {}),
    });
  }
  return Array.from(map.values());
}

export function extractActiveShelfNames(shelves: ShelfRecord[]): string[] {
  return shelves.filter((s) => !s.deletedAt && s.name.trim()).map((s) => s.name.trim());
}

export function mergeEntityRecords<
  T extends { id: string; updatedAt?: string; deletedAt?: string },
>(
  localList: T[],
  incomingList: T[],
  getKey: (item: T) => string = (item) => item.id,
  postMerge?: (merged: T, local: T, incoming: T) => T
): T[] {
  const map = new Map<string, T>();

  const upsert = (candidate: T) => {
    const key = getKey(candidate);
    const current = map.get(key);
    if (!current) {
      map.set(key, { ...candidate });
      return;
    }

    const currentMax = Math.max(toTimestamp(current.updatedAt), toTimestamp(current.deletedAt));
    const candidateMax = Math.max(
      toTimestamp(candidate.updatedAt),
      toTimestamp(candidate.deletedAt)
    );

    const winner = candidateMax >= currentMax ? candidate : current;
    const loser = candidateMax >= currentMax ? current : candidate;

    const maxDeleted = Math.max(toTimestamp(current.deletedAt), toTimestamp(candidate.deletedAt));
    const latestEdit = Math.max(toTimestamp(winner.updatedAt), toTimestamp(loser.updatedAt));

    let merged: T = {
      ...loser,
      ...winner,
      updatedAt: new Date(Math.max(latestEdit, maxDeleted)).toISOString(),
    };

    if (maxDeleted > 0 && maxDeleted >= latestEdit) {
      merged.deletedAt = new Date(maxDeleted).toISOString();
    } else {
      delete merged.deletedAt;
    }

    if (postMerge) {
      merged = postMerge(merged, current, candidate);
    }

    map.set(key, merged);
  };

  for (const item of localList) upsert(item);
  for (const item of incomingList) upsert(item);

  return Array.from(map.values());
}

export function mergeBookRecords(localBooks: BookRecord[], incomingBooks: BookRecord[]): BookRecord[] {
  return mergeEntityRecords(
    localBooks,
    incomingBooks,
    (b) => b.bookHash || b.id,
    (merged, current, candidate) => {
      const latestOpened = pickMaxIso(current.lastOpenedAt, candidate.lastOpenedAt);
      const earliestAdded = pickMinIso(current.addedAt, candidate.addedAt);
      return {
        ...merged,
        ...(latestOpened ? { lastOpenedAt: latestOpened } : {}),
        ...(earliestAdded ? { addedAt: earliestAdded } : {}),
      };
    }
  );
}

export function mergeThemePrefs(
  local: SyncedThemePrefs,
  incoming?: SyncedThemePrefs
): SyncedThemePrefs {
  if (!incoming) return local;
  return toTimestamp(incoming.updatedAt) >= toTimestamp(local.updatedAt) ? incoming : local;
}

export function mergeSyncState(
  local: SyncEntityState,
  remote?: Partial<{
    books: BookRecord[];
    annotations: AnnotationRecord[];
    shelves: ShelfRecord[];
    customShelves: string[];
    customThemes: CustomTheme[];
    themePrefs: SyncedThemePrefs;
  }> | null
): SyncEntityState {
  if (!remote) return local;

  const incomingShelves = normalizeShelfRecords(
    remote.shelves && remote.shelves.length > 0 ? remote.shelves : remote.customShelves
  );

  return {
    books: mergeBookRecords(local.books, remote.books ?? []),
    annotations: mergeEntityRecords(local.annotations, remote.annotations ?? [], (a) => a.id),
    shelves: mergeEntityRecords(local.shelves, incomingShelves, (s) => normalizeShelfId(s.id || s.name)),
    customThemes: mergeEntityRecords(local.customThemes, remote.customThemes ?? [], (t) => t.id),
    themePrefs: mergeThemePrefs(local.themePrefs, remote.themePrefs),
  };
}

export function buildSyncManifest(
  deviceId: string,
  folderName: string,
  state: SyncEntityState,
  now = new Date().toISOString()
): DriveSyncManifest {
  const syncableBooks = state.books.filter((b) => b.bookHash && !isDemoBookHash(b.bookHash));
  const activeShelfNames = extractActiveShelfNames(state.shelves);

  return {
    version: 2,
    deviceId,
    updatedAt: now,
    folderName,
    books: syncableBooks,
    annotations: state.annotations,
    shelves: state.shelves,
    // Compatibilidad con clientes v1 que lean customShelves: string[]
    customShelves: activeShelfNames,
    customThemes: state.customThemes,
    themePrefs: state.themePrefs,
  };
}

export interface ReconcileSyncParams {
  adapter: DriveSyncAdapter;
  folderName: string;
  deviceId: string;
  local: SyncEntityState;
  targetBook?: BookRecord;
  listLocalEpubHashes: () => Promise<string[]>;
  getLocalEpub: (bookHash: string) => Promise<ArrayBuffer | null>;
  deleteLocalEpub: (bookHash: string) => Promise<void>;
  getLocalCover: (bookHash: string) => Promise<string | null>;
  saveLocalCover: (bookHash: string, dataUrl: string) => Promise<void>;
  deleteLocalCover: (bookHash: string) => Promise<void>;
}

/**
 * Orquestador agnóstico de plataforma (Web, Windows .exe, Android .apk).
 * Reconcilia manifiesto (LWW + tombstones), limpia binarios borrados en remoto,
 * sube EPUBs/portadas faltantes y descarga portadas faltantes.
 */
export async function reconcileAndSync({
  adapter,
  folderName,
  deviceId,
  local,
  targetBook,
  listLocalEpubHashes,
  getLocalEpub,
  deleteLocalEpub,
  getLocalCover,
  saveLocalCover,
  deleteLocalCover,
}: ReconcileSyncParams): Promise<SyncRunResult> {
  if (!adapter.isConnected() && adapter.connect) {
    await adapter.connect();
  }

  const remote = await adapter.pullManifest(folderName);
  const merged = mergeSyncState(local, remote);
  const manifest = buildSyncManifest(deviceId, folderName, merged);

  // Limpiar localmente libros marcados como eliminados en la fusión
  const deletedBookHashes = merged.books
    .filter((b) => Boolean(b.deletedAt) && b.bookHash && !isDemoBookHash(b.bookHash))
    .map((b) => b.bookHash);

  for (const hash of deletedBookHashes) {
    await deleteLocalEpub(hash).catch(() => undefined);
    await deleteLocalCover(hash).catch(() => undefined);
    if (adapter.deleteEpub) {
      await adapter.deleteEpub(folderName, hash).catch(() => undefined);
    }
  }

  await adapter.pushManifest(folderName, manifest);

  let uploadedEpubs = 0;
  const downloadedCovers: Record<string, string> = {};

  const activeSyncableBooks = merged.books.filter(
    (b) => !b.deletedAt && b.bookHash && !isDemoBookHash(b.bookHash)
  );

  // Subir EPUBs faltantes (o solo targetBook si el adapter no implementa listEpubs)
  if (adapter.uploadEpub) {
    if (targetBook && !targetBook.deletedAt && !isDemoBookHash(targetBook.bookHash)) {
      const bin = await getLocalEpub(targetBook.bookHash).catch(() => null);
      if (bin) {
        await adapter.uploadEpub(folderName, targetBook.bookHash, bin);
        uploadedEpubs += 1;
      }
      if (adapter.uploadCover) {
        const cover = await getLocalCover(targetBook.bookHash).catch(() => null);
        if (cover) {
          await adapter.uploadCover(folderName, targetBook.bookHash, cover).catch(() => undefined);
        }
      }
    } else if (adapter.listEpubs) {
      const [remoteHashes, localHashes] = await Promise.all([
        adapter.listEpubs(folderName).catch(() => [] as string[]),
        listLocalEpubHashes().catch(() => [] as string[]),
      ]);
      const remoteSet = new Set(remoteHashes);
      const localSet = new Set(localHashes);

      for (const book of activeSyncableBooks) {
        const hash = book.bookHash;
        if (!remoteSet.has(hash) && localSet.has(hash)) {
          const bin = await getLocalEpub(hash).catch(() => null);
          if (bin) {
            await adapter.uploadEpub(folderName, hash, bin);
            uploadedEpubs += 1;
          }
          if (adapter.uploadCover) {
            const cover = await getLocalCover(hash).catch(() => null);
            if (cover) {
              await adapter.uploadCover(folderName, hash, cover).catch(() => undefined);
            }
          }
        }
      }
    }
  }

  // Descargar portadas faltantes para que otros dispositivos vean la biblioteca completa
  if (adapter.downloadCover) {
    for (const book of activeSyncableBooks) {
      const hash = book.bookHash;
      const existingCover = await getLocalCover(hash).catch(() => null);
      if (existingCover) continue;
      const remoteCover = await adapter.downloadCover(folderName, hash).catch(() => null);
      if (remoteCover) {
        await saveLocalCover(hash, remoteCover).catch(() => undefined);
        downloadedCovers[hash] = remoteCover;
      }
    }
  }

  return {
    state: merged,
    manifestUpdatedAt: manifest.updatedAt,
    deletedBookHashes,
    uploadedEpubs,
    downloadedCovers,
  };
}
