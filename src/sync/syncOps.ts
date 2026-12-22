import { parseBackupPayload } from '../storage';
import {
  mergeBookRecords,
  mergeEntityRecords,
  mergeThemePrefs,
  normalizeShelfId,
  normalizeShelfRecords,
} from './syncEngine';
import type {
  AnnotationRecord,
  BookRecord,
  ShelfRecord,
  SyncedThemePrefs,
} from '../types';
import type { SyncFileAdapter } from './SyncFileAdapter';

export interface SyncPayload {
  version: number;
  deviceId: string;
  exportedAt: string;
  themePrefs?: SyncedThemePrefs;
  shelves?: ShelfRecord[];
  customShelves?: string[];
  books?: BookRecord[];
  annotations?: AnnotationRecord[];
}

export interface SyncLocalState {
  deviceId: string;
  books: BookRecord[];
  annotations: AnnotationRecord[];
  shelves: ShelfRecord[];
  themePrefs: SyncedThemePrefs;
}

export interface SyncResult {
  mergedState: SyncLocalState;
  changed: boolean;
}

/**
 * Construye el payload de sync a partir del estado local.
 * Shape A1 (completo) menos customThemes (que no viaja).
 * No incluye settings, coverSize, sortBy, selectedShelf, railExpanded (preferencias por dispositivo).
 * No incluye libraryTheme/readerTheme/readerFollowLibrary top-level (van dentro de themePrefs).
 */
export function buildLocalSyncPayload(state: SyncLocalState): SyncPayload {
  return {
    version: 3,
    deviceId: state.deviceId,
    exportedAt: new Date().toISOString(),
    themePrefs: state.themePrefs,
    shelves: state.shelves,
    customShelves: state.shelves.filter((s) => !s.deletedAt).map((s) => s.name),
    books: state.books,
    annotations: state.annotations,
  };
}

/**
 * Parsea el archivo de sync. Usa parseBackupPayload (que acepta el shape completo)
 * y filtra a los campos que el sync aplica.
 */
export function parseSyncPayload(rawText: string): SyncPayload | null {
  const parsed = parseBackupPayload(rawText);
  if (!parsed) return null;
  return {
    version: parsed.version,
    deviceId: '',
    exportedAt: parsed.exportedAt,
    themePrefs: parsed.themePrefs,
    shelves: parsed.shelves,
    customShelves: parsed.customShelves,
    books: parsed.books,
    annotations: parsed.annotations,
  };
}

/**
 * Fusiona el estado local con el payload de sync.
 * Solo aplica books, annotations, shelves, themePrefs.
 * Ignora customThemes, settings, coverSize, etc. (preferencias por dispositivo).
 */
export function mergeSyncPayload(
  local: SyncLocalState,
  incoming: SyncPayload
): SyncLocalState {
  const incomingShelves = normalizeShelfRecords(
    incoming.shelves && incoming.shelves.length > 0
      ? incoming.shelves
      : incoming.customShelves
  );
  return {
    deviceId: local.deviceId,
    books: mergeBookRecords(local.books, incoming.books ?? []),
    annotations: mergeEntityRecords(local.annotations, incoming.annotations ?? [], (a) => a.id),
    shelves: mergeEntityRecords(
      local.shelves,
      incomingShelves,
      (s) => normalizeShelfId(s.id || s.name)
    ),
    themePrefs: mergeThemePrefs(local.themePrefs, incoming.themePrefs),
  };
}

/**
 * Lee el archivo de sync, lo parsea, lo fusiona con el estado local,
 * y devuelve el estado fusionado. No escribe en el archivo.
 * Si el archivo no existe o está corrupto, devuelve el estado local sin cambios.
 */
export async function syncFromFile(
  adapter: SyncFileAdapter,
  local: SyncLocalState
): Promise<SyncResult> {
  const raw = await adapter.read();
  if (!raw) {
    return { mergedState: local, changed: false };
  }
  const incoming = parseSyncPayload(raw);
  if (!incoming) {
    return { mergedState: local, changed: false };
  }
  const merged = mergeSyncPayload(local, incoming);
  const changed =
    merged.books !== local.books ||
    merged.annotations !== local.annotations ||
    merged.shelves !== local.shelves ||
    merged.themePrefs !== local.themePrefs;
  return { mergedState: merged, changed };
}

/**
 * Lee el archivo actual (si existe), lo fusiona con el estado local,
 * y escribe el resultado. Así no pisa cambios de otro dispositivo.
 */
export async function writeSyncFile(
  adapter: SyncFileAdapter,
  local: SyncLocalState
): Promise<SyncResult> {
  const raw = await adapter.read();
  let merged = local;
  if (raw) {
    const incoming = parseSyncPayload(raw);
    if (incoming) {
      merged = mergeSyncPayload(local, incoming);
    }
  }
  const payload = buildLocalSyncPayload(merged);
  await adapter.write(JSON.stringify(payload, null, 2));
  const changed =
    merged.books !== local.books ||
    merged.annotations !== local.annotations ||
    merged.shelves !== local.shelves ||
    merged.themePrefs !== local.themePrefs;
  return { mergedState: merged, changed };
}

/**
 * Aplica el estado fusionado al estado de React.
 * Función pura: recibe el estado fusionado y los setters, y llama a los setters.
 * No toca customThemes, settings, coverSize, etc.
 */
export function applyMergedState(
  merged: SyncLocalState,
  setters: {
    setBooks: (books: BookRecord[]) => void;
    setAnnotations: (annotations: AnnotationRecord[]) => void;
    setShelfRecords: (shelves: ShelfRecord[]) => void;
    setLibraryTheme: (id: string) => void;
    setReaderTheme: (id: string) => void;
    setReaderFollowLibrary: (follow: boolean) => void;
    setThemePrefsUpdatedAt: (iso: string) => void;
  }
): void {
  setters.setBooks(merged.books);
  setters.setAnnotations(merged.annotations);
  setters.setShelfRecords(merged.shelves);
  setters.setLibraryTheme(merged.themePrefs.libraryTheme);
  setters.setReaderTheme(merged.themePrefs.readerTheme);
  setters.setReaderFollowLibrary(merged.themePrefs.readerFollowLibrary);
  setters.setThemePrefsUpdatedAt(merged.themePrefs.updatedAt);
}