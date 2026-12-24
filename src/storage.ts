import {
  extractActiveShelfNames,
  isDemoBookHash,
  isDemoBookRecord,
  mergeBookRecords,
  mergeEntityRecords,
  normalizeShelfId,
  normalizeShelfRecords,
} from './sync/syncEngine';
import type {
  AnnotationRecord,
  BookRecord,
  CustomTheme,
  ReaderTypography,
  ShelfRecord,
  SortDirection,
  SyncedThemePrefs,
  ThemeId,
} from './types';

export { isDemoBookHash, isDemoBookRecord, mergeEntityRecords };

export const STORAGE_SCHEMA_KEY = 'crreader.aquila.schema.v1';
export const STORAGE_SCHEMA_VERSION = 3;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const KEYS = {
  books: 'crreader.aquila.books.v1',
  shelves: 'crreader.aquila.shelves.v1',
  annotations: 'crreader.aquila.annotations.v1',
  customThemes: 'crreader.aquila.customThemes.v1',
  libraryTheme: 'crreader.aquila.libraryTheme.v1',
  readerTheme: 'crreader.aquila.readerTheme.v1',
  readerFollowLibrary: 'crreader.aquila.readerFollowLibrary.v1',
  themePrefsUpdatedAt: 'crreader.aquila.themePrefsUpdatedAt.v1',
  lastSyncAt: 'crreader.aquila.lastSyncAt.v1',
  typography: 'crreader.aquila.typography.v1',
  coverSize: 'crreader.aquila.coverSize.v1',
  sortBy: 'crreader.aquila.sortBy.v1',
  sortDir: 'crreader.aquila.sortDir.v1',
  selectedShelf: 'crreader.aquila.selectedShelf.v1',
  railExpanded: 'crreader.aquila.railExpanded.v1',
  deviceId: 'crreader.aquila.deviceId.v1',
} as const;

const DB_NAME = 'crreader_aquila_db';
const DB_VERSION = 1;
const STORE_EPUBS = 'epubs';
const STORE_COVERS = 'covers';

export interface BackupPayload {
  version: number;
  exportedAt: string;
  settings?: Record<string, unknown>;
  coverSize?: string;
  libraryTheme?: string;
  readerTheme?: string;
  readerFollowLibrary?: boolean;
  themePrefs?: SyncedThemePrefs;
  customThemes?: CustomTheme[];
  customShelves?: string[];
  shelves?: ShelfRecord[];
  books?: BookRecord[];
  annotations?: AnnotationRecord[];
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(KEYS.deviceId);
    if (existing) return existing;
    const generated =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(KEYS.deviceId, generated);
    return generated;
  } catch {
    return 'dev-local';
  }
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export function loadBooksFromStorage(): BookRecord[] {
  const list = readJson<BookRecord[]>(KEYS.books, []);
  return Array.isArray(list)
    ? list.filter((b) => b && typeof b === 'object' && !isDemoBookRecord(b))
    : [];
}

/**
 * Migraciones locales versionadas. Se ejecuta una vez al iniciar la app.
 * - v1: elimina el libro de demostración y anotaciones asociadas.
 * - v2: limpia campos heredados de la antigua integración con Drive y
 *       normaliza libros (quita cloudSyncDisabled, descarta datos demo).
 * - v3: quita la asignación automática heredada a la estantería "Importados"
 *       cuando esa estantería no fue creada explícitamente por el usuario.
 */
export function runStorageMigrations(storage?: StorageLike): number {
  const target: StorageLike | null =
    storage ??
    (typeof localStorage !== 'undefined'
      ? localStorage
      : null);
  if (!target) return STORAGE_SCHEMA_VERSION;

  let current = 0;
  try {
    const raw = target.getItem(STORAGE_SCHEMA_KEY);
    current = raw ? Number.parseInt(raw, 10) : 0;
    if (!Number.isFinite(current) || current < 0) current = 0;
  } catch {
    return 0;
  }
  if (current >= STORAGE_SCHEMA_VERSION) return current;

  const read = <T,>(key: string, fallback: T): T => {
    try {
      const raw = target.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  };
  const write = (key: string, value: unknown) => {
    try {
      target.setItem(key, JSON.stringify(value));
    } catch {}
  };

  if (current < 1) {
    const books = read<unknown>(KEYS.books, []);
    if (Array.isArray(books)) {
      write(
        KEYS.books,
        books.filter(
          (b): b is BookRecord =>
            Boolean(b) &&
            typeof b === 'object' &&
            !isDemoBookRecord(b as BookRecord)
        )
      );
    }
    const annotations = read<unknown>(KEYS.annotations, []);
    if (Array.isArray(annotations)) {
      write(
        KEYS.annotations,
        annotations.filter(
          (a) =>
            Boolean(a) &&
            typeof a === 'object' &&
            !isDemoBookHash(String((a as { bookHash?: unknown }).bookHash ?? ''))
        )
      );
    }
  }

  if (current < 2) {
    const settings = read<Record<string, unknown>>('crreader.aquila.settings.v1', {});
    if (settings && typeof settings === 'object') {
      delete settings.driveEnabled;
      delete settings.driveFolderName;
      write('crreader.aquila.settings.v1', settings);
    }
    const books = read<BookRecord[]>(KEYS.books, []);
    if (Array.isArray(books)) {
      write(
        KEYS.books,
        books
          .filter((b) => b && typeof b === 'object' && !isDemoBookRecord(b))
          .map((b) => {
            const { cloudSyncDisabled: _drop, ...rest } = b as BookRecord & {
              cloudSyncDisabled?: boolean;
            };
            void _drop;
            return rest;
          })
      );
    }
  }

  if (current < 3) {
    const shelves = read<Array<string | ShelfRecord>>(KEYS.shelves, []);
    const explicitShelfIds = new Set(
      Array.isArray(shelves)
        ? normalizeShelfRecords(shelves).map((s) => normalizeShelfId(s.id || s.name))
        : []
    );
    const legacyImportedShelfId = normalizeShelfId('Importados');
    if (!explicitShelfIds.has(legacyImportedShelfId)) {
      const books = read<BookRecord[]>(KEYS.books, []);
      if (Array.isArray(books)) {
        write(
          KEYS.books,
          books.map((book) => {
            if (!book || !Array.isArray(book.shelves)) return book;
            const nextShelves = book.shelves.filter(
              (name) =>
                typeof name !== 'string' || normalizeShelfId(name) !== legacyImportedShelfId
            );
            return nextShelves.length === book.shelves.length
              ? book
              : { ...book, shelves: nextShelves };
          })
        );
      }
    }
  }

  try {
    target.setItem(STORAGE_SCHEMA_KEY, String(STORAGE_SCHEMA_VERSION));
  } catch {}
  return STORAGE_SCHEMA_VERSION;
}

export function saveBooksToStorage(books: BookRecord[]): void {
  writeJson(KEYS.books, books);
}

export function loadShelfRecordsFromStorage(): ShelfRecord[] {
  const raw = readJson<Array<string | ShelfRecord>>(KEYS.shelves, []);
  return normalizeShelfRecords(Array.isArray(raw) ? raw : []);
}

export function saveShelfRecordsToStorage(shelves: ShelfRecord[]): void {
  writeJson(KEYS.shelves, shelves);
}

export function loadCustomShelvesFromStorage(): string[] {
  return extractActiveShelfNames(loadShelfRecordsFromStorage());
}

export function saveCustomShelvesToStorage(shelves: string[]): void {
  saveShelfRecordsToStorage(normalizeShelfRecords(shelves, new Date().toISOString()));
}

export function loadThemePrefsUpdatedAtFromStorage(): string {
  return readJson<string>(KEYS.themePrefsUpdatedAt, '1970-01-01T00:00:00.000Z');
}

export function saveThemePrefsUpdatedAtToStorage(iso: string): void {
  writeJson(KEYS.themePrefsUpdatedAt, iso);
}

export function loadLastSyncAtFromStorage(): string | null {
  const value = readJson<string | null>(KEYS.lastSyncAt, null);
  return typeof value === 'string' && value.trim() ? value : null;
}

export function saveLastSyncAtToStorage(iso: string | null): void {
  writeJson(KEYS.lastSyncAt, iso);
}

export function loadAnnotationsFromStorage(): AnnotationRecord[] {
  const list = readJson<AnnotationRecord[]>(KEYS.annotations, []);
  return Array.isArray(list) ? list : [];
}

export function saveAnnotationsToStorage(annotations: AnnotationRecord[]): void {
  writeJson(KEYS.annotations, annotations);
}

export function loadCustomThemesFromStorage(): CustomTheme[] {
  const list = readJson<CustomTheme[]>(KEYS.customThemes, []);
  return Array.isArray(list) ? list : [];
}

export function saveCustomThemesToStorage(themes: CustomTheme[]): void {
  writeJson(KEYS.customThemes, themes);
}

export function loadLibraryThemeFromStorage(): ThemeId {
  return readJson<ThemeId>(KEYS.libraryTheme, 'aquila-obsidian');
}

export function saveLibraryThemeToStorage(theme: ThemeId): void {
  writeJson(KEYS.libraryTheme, theme);
}

export function loadReaderThemeFromStorage(): ThemeId {
  return readJson<ThemeId>(KEYS.readerTheme, 'aquila-paper');
}

export function saveReaderThemeToStorage(theme: ThemeId): void {
  writeJson(KEYS.readerTheme, theme);
}

export function loadReaderFollowLibraryFromStorage(): boolean {
  return readJson<boolean>(KEYS.readerFollowLibrary, false);
}

export function saveReaderFollowLibraryToStorage(follow: boolean): void {
  writeJson(KEYS.readerFollowLibrary, follow);
}

export function loadReaderTypographyFromStorage(): Partial<ReaderTypography> {
  const value = readJson<Partial<ReaderTypography>>(KEYS.typography, {});
  return value && typeof value === 'object' ? value : {};
}

export function saveReaderTypographyToStorage(typography: ReaderTypography): void {
  writeJson(KEYS.typography, typography);
}

export function loadCoverSizePreference<T extends string>(fallback: T): T {
  const value = readJson<T>(KEYS.coverSize, fallback);
  return value && typeof value === 'string' ? value : fallback;
}

export function saveCoverSizePreference<T extends string>(value: T): void {
  writeJson(KEYS.coverSize, value);
}

export function loadSortPreference<T extends string>(fallback: T): T {
  const value = readJson<T>(KEYS.sortBy, fallback);
  return value && typeof value === 'string' ? value : fallback;
}

export function saveSortPreference<T extends string>(value: T): void {
  writeJson(KEYS.sortBy, value);
}

export function loadSortDirectionPreference(
  fallback: SortDirection = 'desc'
): SortDirection {
  const value = readJson<unknown>(KEYS.sortDir, fallback);
  return value === 'asc' || value === 'desc' ? value : fallback;
}

export function saveSortDirectionPreference(value: SortDirection): void {
  writeJson(KEYS.sortDir, value);
}

export function loadSelectedShelfPreference(fallback = 'Todas'): string {
  const value = readJson<string>(KEYS.selectedShelf, fallback);
  return typeof value === 'string' && value.trim() ? value : fallback;
}

export function saveSelectedShelfPreference(value: string): void {
  writeJson(KEYS.selectedShelf, value);
}

export function loadRailExpandedPreference(fallback = true): boolean {
  return readJson<boolean>(KEYS.railExpanded, fallback);
}

export function saveRailExpandedPreference(value: boolean): void {
  writeJson(KEYS.railExpanded, value);
}

export function parseBackupPayload(rawText: string): BackupPayload | null {
  try {
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;

    const version = typeof parsed.version === 'number' ? parsed.version : 1;
if (version > 3) {
  console.warn(`Backup version ${version} no soportada; se intentará leer igualmente`);
}

    return {
      version,
      exportedAt:
        typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
      settings:
        parsed.settings && typeof parsed.settings === 'object'
          ? (parsed.settings as Record<string, unknown>)
          : undefined,
      coverSize: typeof parsed.coverSize === 'string' ? parsed.coverSize : undefined,
      libraryTheme: typeof parsed.libraryTheme === 'string' ? parsed.libraryTheme : undefined,
      readerTheme: typeof parsed.readerTheme === 'string' ? parsed.readerTheme : undefined,
      readerFollowLibrary:
        typeof parsed.readerFollowLibrary === 'boolean' ? parsed.readerFollowLibrary : undefined,
      themePrefs:
        parsed.themePrefs && typeof parsed.themePrefs === 'object'
          ? (parsed.themePrefs as SyncedThemePrefs)
          : undefined,
      customThemes: Array.isArray(parsed.customThemes)
        ? (parsed.customThemes as CustomTheme[])
        : undefined,
      customShelves: Array.isArray(parsed.customShelves)
        ? parsed.customShelves.filter((s): s is string => typeof s === 'string')
        : undefined,
      shelves: Array.isArray(parsed.shelves)
        ? normalizeShelfRecords(parsed.shelves as Array<string | ShelfRecord>)
        : undefined,
      books: Array.isArray(parsed.books) ? (parsed.books as BookRecord[]) : undefined,
      annotations: Array.isArray(parsed.annotations)
        ? (parsed.annotations as AnnotationRecord[])
        : undefined,
    };
  } catch {
    return null;
  }
}

export function mergeBackupState(
  current: {
    books: BookRecord[];
    annotations: AnnotationRecord[];
    customThemes: CustomTheme[];
    shelves?: ShelfRecord[];
  },
  backup: {
    books?: BookRecord[];
    annotations?: AnnotationRecord[];
    customThemes?: CustomTheme[];
    shelves?: ShelfRecord[];
    customShelves?: string[];
  }
) {
  const incomingShelves = normalizeShelfRecords(
    backup.shelves && backup.shelves.length > 0 ? backup.shelves : backup.customShelves
  );
  return {
    books: mergeBookRecords(
      current.books.filter((b) => !isDemoBookRecord(b)),
      (backup.books ?? []).filter((b) => b && !isDemoBookRecord(b))
    ),
    annotations: mergeEntityRecords(
      current.annotations.filter((a) => !isDemoBookHash(a.bookHash)),
      (backup.annotations ?? []).filter(
        (a) => a && !isDemoBookHash(a.bookHash)
      ),
      (a) => a.id
    ),
    customThemes: mergeEntityRecords(current.customThemes, backup.customThemes ?? [], (t) => t.id),
    shelves: mergeEntityRecords(
      current.shelves ?? [],
      incomingShelves,
      (s) => normalizeShelfId(s.id || s.name)
    ),
  };
}

export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function reqError(err: DOMException | null): Error {
  return err ?? new Error('IndexedDB error');
}

let dbPromise: Promise<IDBDatabase> | null = null;
function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_EPUBS)) db.createObjectStore(STORE_EPUBS);
        if (!db.objectStoreNames.contains(STORE_COVERS)) db.createObjectStore(STORE_COVERS);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { dbPromise = null; reject(req.error); };
    });
  }
  return dbPromise;
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
    req.onerror = () => reject(reqError(req.error));
  });
}

async function idbSet(storeName: string, key: string, value: unknown): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(reqError(tx.error));
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(reqError(tx.error));
  });
}

async function idbGetAllKeys(storeName: string): Promise<string[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAllKeys();
    req.onsuccess = () => resolve((req.result as IDBValidKey[]).map(String));
    req.onerror = () => reject(reqError(req.error));
  });
}

export async function listLocalEpubHashes(): Promise<string[]> {
  return idbGetAllKeys(STORE_EPUBS);
}

export async function listLocalCoverHashes(): Promise<string[]> {
  return idbGetAllKeys(STORE_COVERS);
}

export async function getEpubBinary(bookHash: string): Promise<ArrayBuffer | null> {
  if (!bookHash || isDemoBookHash(bookHash)) return null;
  return idbGet<ArrayBuffer>(STORE_EPUBS, bookHash);
}

export async function saveEpubBinary(bookHash: string, buffer: ArrayBuffer): Promise<void> {
  if (!bookHash || isDemoBookHash(bookHash)) return;
  await idbSet(STORE_EPUBS, bookHash, buffer);
}

export async function deleteEpubBinary(bookHash: string): Promise<void> {
  if (!bookHash || isDemoBookHash(bookHash)) return;
  await idbDelete(STORE_EPUBS, bookHash);
}

export async function getCoverImage(bookHash: string): Promise<string | null> {
  if (!bookHash || isDemoBookHash(bookHash)) return null;
  return idbGet<string>(STORE_COVERS, bookHash);
}

export async function saveCoverImage(bookHash: string, dataUrl: string): Promise<void> {
  if (!bookHash || isDemoBookHash(bookHash)) return;
  await idbSet(STORE_COVERS, bookHash, dataUrl);
}

export async function deleteCoverImage(bookHash: string): Promise<void> {
  if (!bookHash || isDemoBookHash(bookHash)) return;
  await idbDelete(STORE_COVERS, bookHash);
}