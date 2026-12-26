import { parseBackupPayload } from '../storage';
import {
  isDemoBookHash,
  isDemoBookRecord,
  mergeBookRecords,
  mergeEntityRecords,
  normalizeShelfId,
  normalizeShelfRecords,
} from './syncEngine';
import type { AnnotationRecord, BookRecord, ShelfRecord } from '../types';
import type { SyncFileAdapter } from './SyncFileAdapter';

export interface SyncPayload {
  version: number;
  deviceId: string;
  exportedAt: string;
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
}

export interface SyncResult {
  mergedState: SyncLocalState;
  changed: boolean;
  error?: 'invalid-remote';
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
}

function stateChanged(a: SyncLocalState, b: SyncLocalState): boolean {
  return (
    stableStringify(a.books) !== stableStringify(b.books) ||
    stableStringify(a.annotations) !== stableStringify(b.annotations) ||
    stableStringify(a.shelves) !== stableStringify(b.shelves)
  );
}

export function buildLocalSyncPayload(state: SyncLocalState): SyncPayload {
  return {
    version: 3,
    deviceId: state.deviceId,
    exportedAt: new Date().toISOString(),
    shelves: state.shelves,
    customShelves: state.shelves.filter((s) => !s.deletedAt).map((s) => s.name),
    books: state.books.filter((b) => b && !isDemoBookRecord(b)),
    annotations: state.annotations.filter((a) => a && !isDemoBookHash(a.bookHash)),
  };
}

export function parseSyncPayload(rawText: string): SyncPayload | null {
  const parsed = parseBackupPayload(rawText);
  if (!parsed) return null;
  return {
    version: parsed.version,
    deviceId: '',
    exportedAt: parsed.exportedAt,
    shelves: parsed.shelves,
    customShelves: parsed.customShelves,
    books: parsed.books,
    annotations: parsed.annotations,
  };
}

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
    books: mergeBookRecords(
      local.books.filter((b) => !isDemoBookRecord(b)),
      (incoming.books ?? []).filter((b) => b && !isDemoBookRecord(b))
    ),
    annotations: mergeEntityRecords(
      local.annotations.filter((a) => !isDemoBookHash(a.bookHash)),
      (incoming.annotations ?? []).filter((a) => a && !isDemoBookHash(a.bookHash)),
      (a) => a.id
    ),
    shelves: mergeEntityRecords(
      local.shelves,
      incomingShelves,
      (s) => normalizeShelfId(s.id || s.name)
    ),
  };
}

export async function syncFromFile(
  adapter: SyncFileAdapter,
  local: SyncLocalState
): Promise<SyncResult> {
  const raw = await adapter.read();
  if (raw === null) {
    return { mergedState: local, changed: false, error: 'invalid-remote' };
  }
  if (!raw.trim()) {
    return { mergedState: local, changed: false };
  }
  const incoming = parseSyncPayload(raw);
  if (!incoming) {
    return { mergedState: local, changed: false, error: 'invalid-remote' };
  }
  const merged = mergeSyncPayload(local, incoming);
  return { mergedState: merged, changed: stateChanged(merged, local) };
}

export async function writeSyncFile(
  adapter: SyncFileAdapter,
  local: SyncLocalState
): Promise<SyncResult> {
  const raw = await adapter.read();
  if (raw === null) {
    return { mergedState: local, changed: false, error: 'invalid-remote' };
  }
  let merged = local;
  let incoming: SyncPayload | null = null;
  if (raw.trim()) {
    incoming = parseSyncPayload(raw);
    if (!incoming) {
      return { mergedState: local, changed: false, error: 'invalid-remote' };
    }
    merged = mergeSyncPayload(local, incoming);
  }
  const payload = buildLocalSyncPayload(merged);
  const sameList = (a: unknown[] | undefined, b: unknown[] | undefined) =>
    stableStringify(a ?? []) === stableStringify(b ?? []);
  const alreadySynced =
    incoming !== null &&
    sameList(incoming.books, payload.books) &&
    sameList(incoming.annotations, payload.annotations) &&
    sameList(incoming.shelves, payload.shelves) &&
    sameList(incoming.customShelves, payload.customShelves);

  if (!alreadySynced) {
    if (incoming && raw) {
      try {
        await adapter.backup?.(raw);
      } catch {
      }
    }
    await adapter.write(JSON.stringify(payload, null, 2));
  }
  return { mergedState: merged, changed: stateChanged(merged, local) };
}

export function applyMergedState(
  merged: SyncLocalState,
  setters: {
    setBooks: (books: BookRecord[]) => void;
    setAnnotations: (annotations: AnnotationRecord[]) => void;
    setShelfRecords: (shelves: ShelfRecord[]) => void;
  }
): void {
  setters.setBooks(merged.books);
  setters.setAnnotations(merged.annotations);
  setters.setShelfRecords(merged.shelves);
}