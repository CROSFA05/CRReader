import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type RefObject,
  type SetStateAction,
} from 'react';
import { BrowserFsAdapter } from '../sync/BrowserFsAdapter';
import {
  loadLastSyncAtFromStorage,
  saveLastSyncAtToStorage,
} from '../storage';
import {
  hasNativeSyncBridge,
  isSyncLinkLostError,
  isSyncPermissionError,
  NativeBridgeAdapter,
} from '../sync/NativeBridgeAdapter';
import type { SyncFileAdapter } from '../sync/SyncFileAdapter';
import {
  applyMergedState,
  buildLocalSyncPayload,
  stableStringify,
  syncFromFile,
  writeSyncFile,
  type SyncLocalState,
} from '../sync/syncOps';
import type { AnnotationRecord, BookRecord, ShelfRecord } from '../types';
import type { useToasts } from './useToasts';

export interface ActiveReaderLocation {
  bookId: string;
  chapterIndex: number;
  progress: number;
  cfi: string;
}

interface UseSyncControllerOptions {
  deviceId: string;
  books: BookRecord[];
  annotations: AnnotationRecord[];
  shelves: ShelfRecord[];
  setBooks: Dispatch<SetStateAction<BookRecord[]>>;
  setAnnotations: Dispatch<SetStateAction<AnnotationRecord[]>>;
  setShelfRecords: Dispatch<SetStateAction<ShelfRecord[]>>;
  activeBookId: string | null;
  activeLocationRef: MutableRefObject<ActiveReaderLocation | null>;
  readerStageRef: RefObject<{ getCurrentCfi?: () => string } | null>;
  pushToast: ReturnType<typeof useToasts>['pushToast'];
}

function createSyncAdapter(): SyncFileAdapter {
  return hasNativeSyncBridge() ? new NativeBridgeAdapter() : new BrowserFsAdapter();
}

function syncPayloadHash(state: SyncLocalState): string {
  const p = buildLocalSyncPayload(state);
  return stableStringify({
    shelves: p.shelves ?? [],
    customShelves: p.customShelves ?? [],
    books: p.books ?? [],
    annotations: p.annotations ?? [],
  });
}

export function useSyncController({
  deviceId,
  books,
  annotations,
  shelves,
  setBooks,
  setAnnotations,
  setShelfRecords,
  activeBookId,
  activeLocationRef,
  readerStageRef,
  pushToast,
}: UseSyncControllerOptions) {
  const [syncing, setSyncing] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(() =>
    loadLastSyncAtFromStorage()
  );
  const [syncAdapter] = useState<SyncFileAdapter>(() => createSyncAdapter());
  const [syncLinked, setSyncLinked] = useState(false);
  const syncQueueRef = useRef<Promise<void>>(Promise.resolve());
  const bgSyncTimerRef = useRef<number | null>(null);
  const syncBlockedRef = useRef(false);
  const syncErrorNotifiedAtRef = useRef(0);
  const syncStateRef = useRef({ deviceId, books, annotations, shelves });
  const lastSyncedHashRef = useRef<string | null>(null);
  const lastPullAtRef = useRef(0);
  const initialSyncReadyRef = useRef(false);
  const flushSyncToFileRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    syncStateRef.current = { deviceId, books, annotations, shelves };
  }, [deviceId, books, annotations, shelves]);

  useEffect(() => {
    saveLastSyncAtToStorage(lastSyncAt);
  }, [lastSyncAt]);

  const reportSyncFailure = useCallback(
    (message: string, showToast = true) => {
      console.warn(message);
      if (!showToast) return;
      const now = Date.now();
      if (now - syncErrorNotifiedAtRef.current < 20000) return;
      syncErrorNotifiedAtRef.current = now;
      pushToast(message, 'error', {
        label: 'Reintentar',
        onClick: () => {
          syncBlockedRef.current = false;
          window.dispatchEvent(new Event('crreader:retry-sync'));
        },
      });
    },
    [pushToast]
  );

  const queueSyncTask = useCallback(
    (task: () => Promise<void>) => {
      syncQueueRef.current = syncQueueRef.current.then(task, task).catch((err) => {
        if (isSyncLinkLostError(err)) {
          setSyncLinked(false);
          syncBlockedRef.current = true;
        } else if (isSyncPermissionError(err)) {
          syncBlockedRef.current = true;
        }
        reportSyncFailure(
          `No se pudo sincronizar en segundo plano: ${
            err instanceof Error ? err.message : 'error desconocido'
          }`
        );
      });
      return syncQueueRef.current;
    },
    [reportSyncFailure]
  );

  const applySyncResult = useCallback(
    (result: {
      mergedState: SyncLocalState;
      changed: boolean;
      error?: 'invalid-remote';
    }) => {
      if (result.error === 'invalid-remote') {
        syncBlockedRef.current = true;
        reportSyncFailure(
          'El archivo de sincronización está dañado o incompleto. No se sobrescribió para proteger tus datos. Corrígelo o vuelve a crear el archivo.'
        );
        return false;
      }
      if (result.changed) {
        applyMergedState(result.mergedState, {
          setBooks,
          setAnnotations,
          setShelfRecords,
        });
      }
      lastSyncedHashRef.current = syncPayloadHash(result.mergedState);
      syncBlockedRef.current = false;
      return true;
    },
    [reportSyncFailure, setAnnotations, setBooks, setShelfRecords]
  );

  const buildSyncLocalState = useCallback((): SyncLocalState => {
    const latest = syncStateRef.current;
    let booksToSend = latest.books;
    const loc = activeLocationRef.current;
    if (loc && activeBookId && loc.bookId === activeBookId) {
      const liveCfi = readerStageRef.current?.getCurrentCfi?.() ?? '';
      const cfi = liveCfi || loc.cfi || '';
      const now = new Date().toISOString();
      booksToSend = latest.books.map((b) =>
        b.id === activeBookId
          ? {
              ...b,
              locatorCfi: cfi || b.locatorCfi,
              chapterIndex: loc.chapterIndex,
              progress: loc.progress,
              completed: loc.progress >= 100 ? true : b.completed,
              lastOpenedAt: now,
              updatedAt: now,
            }
          : b
      );
    }
    return {
      deviceId: latest.deviceId,
      books: booksToSend,
      annotations: latest.annotations,
      shelves: latest.shelves,
    };
  }, [activeBookId, activeLocationRef, readerStageRef]);

  const buildSyncLocalStateRef = useRef(buildSyncLocalState);
  useEffect(() => {
    buildSyncLocalStateRef.current = buildSyncLocalState;
  }, [buildSyncLocalState]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const linked = await syncAdapter.isLinked();
        if (cancelled) return;
        setSyncLinked(linked);
        if (!linked) return;
        const result = await syncFromFile(syncAdapter, buildSyncLocalStateRef.current());
        if (cancelled) return;
        if (applySyncResult(result)) {
          setLastSyncAt(new Date().toISOString());
        }
      } catch (err) {
        if (cancelled) return;
        if (isSyncLinkLostError(err)) {
          setSyncLinked(false);
          syncBlockedRef.current = true;
        }
        pushToast(
          `No se pudo leer el archivo de sincronización al iniciar: ${
            err instanceof Error ? err.message : 'error desconocido'
          }`,
          'error'
        );
      } finally {
        if (!cancelled) {
          initialSyncReadyRef.current = true;
          void flushSyncToFileRef.current();
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applySyncResult, pushToast, syncAdapter]);

  const handleSyncLink = useCallback(
    async (create = false) => {
      try {
        await syncAdapter.link({ create });
        const linked = await syncAdapter.isLinked();
        setSyncLinked(linked);
        if (!linked) return;
        setSyncing(true);
        try {
          await queueSyncTask(async () => {
            const local = buildSyncLocalStateRef.current();
            const readResult = await syncFromFile(syncAdapter, local);
            if (!applySyncResult(readResult)) return;
            const writeResult = await writeSyncFile(syncAdapter, readResult.mergedState);
            if (!applySyncResult(writeResult)) return;
            setLastSyncAt(new Date().toISOString());
            pushToast(
              create
                ? 'Archivo de sincronización creado y vinculado.'
                : 'Archivo de sincronización vinculado.',
              'success'
            );
          });
        } finally {
          setSyncing(false);
        }
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return;
        pushToast(
          `No se pudo vincular el archivo de sincronización: ${
            err instanceof Error ? err.message : 'error desconocido'
          }`,
          'error'
        );
      }
    },
    [applySyncResult, pushToast, queueSyncTask, syncAdapter]
  );

  const handleSyncUnlink = useCallback(async () => {
    try {
      await syncAdapter.unlink();
      setSyncLinked(false);
      syncBlockedRef.current = false;
      lastSyncedHashRef.current = null;
      pushToast('Archivo de sincronización desvinculado.', 'info');
    } catch (err) {
      pushToast(
        `No se pudo desvincular el archivo de sincronización: ${
          err instanceof Error ? err.message : 'error desconocido'
        }`,
        'error'
      );
    }
  }, [pushToast, syncAdapter]);

  const handleSyncNow = useCallback(async () => {
    if (!syncLinked) return;
    setSyncing(true);
    syncBlockedRef.current = false;
    syncErrorNotifiedAtRef.current = 0;
    try {
      await queueSyncTask(async () => {
        const local = buildSyncLocalStateRef.current();
        const readResult = await syncFromFile(syncAdapter, local);
        if (!applySyncResult(readResult)) return;
        const writeResult = await writeSyncFile(syncAdapter, readResult.mergedState);
        if (!applySyncResult(writeResult)) return;
        setLastSyncAt(new Date().toISOString());
        pushToast('Sincronización completada.', 'success');
      });
    } finally {
      setSyncing(false);
    }
  }, [applySyncResult, pushToast, queueSyncTask, syncAdapter, syncLinked]);

  useEffect(() => {
    const onRetry = () => {
      syncBlockedRef.current = false;
      void handleSyncNow();
    };
    window.addEventListener('crreader:retry-sync', onRetry);
    return () => window.removeEventListener('crreader:retry-sync', onRetry);
  }, [handleSyncNow]);

  const flushSyncToFile = useCallback(() => {
    if (!syncLinked || syncBlockedRef.current) return Promise.resolve();
    const local = buildSyncLocalStateRef.current();
    const nextHash = syncPayloadHash(local);
    if (initialSyncReadyRef.current && lastSyncedHashRef.current === nextHash) {
      return Promise.resolve();
    }
    return queueSyncTask(async () => {
      const current = buildSyncLocalStateRef.current();
      const currentHash = syncPayloadHash(current);
      if (initialSyncReadyRef.current && lastSyncedHashRef.current === currentHash) return;
      const written = await writeSyncFile(syncAdapter, current);
      if (applySyncResult(written)) setLastSyncAt(new Date().toISOString());
    });
  }, [applySyncResult, queueSyncTask, syncAdapter, syncLinked]);
  flushSyncToFileRef.current = flushSyncToFile;

  const pullSyncFromFile = useCallback(() => {
    if (!syncLinked) return Promise.resolve();
    const now = Date.now();
    if (now - lastPullAtRef.current < 10000) return Promise.resolve();
    lastPullAtRef.current = now;
    return queueSyncTask(async () => {
      const latest = syncStateRef.current;
      const result = await syncFromFile(syncAdapter, {
        deviceId: latest.deviceId,
        books: latest.books,
        annotations: latest.annotations,
        shelves: latest.shelves,
      });
      if (applySyncResult(result)) setLastSyncAt(new Date().toISOString());
    });
  }, [applySyncResult, queueSyncTask, syncAdapter, syncLinked]);

  useEffect(() => {
    if (!syncLinked) return;
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void flushSyncToFile();
      } else {
        void pullSyncFromFile();
      }
    };
    const handleAppHidden = () => {
      void flushSyncToFile();
    };
    const handleOnline = () => {
      void pullSyncFromFile();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handleAppHidden);
    window.addEventListener('beforeunload', handleAppHidden);
    window.addEventListener('online', handleOnline);
    const pullTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void pullSyncFromFile();
    }, 120000);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handleAppHidden);
      window.removeEventListener('beforeunload', handleAppHidden);
      window.removeEventListener('online', handleOnline);
      window.clearInterval(pullTimer);
    };
  }, [flushSyncToFile, pullSyncFromFile, syncLinked]);

  useEffect(() => {
    if (!syncLinked || !initialSyncReadyRef.current) return;
    const nextHash = syncPayloadHash({ deviceId, books, annotations, shelves });
    if (lastSyncedHashRef.current === nextHash) return;
    if (bgSyncTimerRef.current !== null) {
      window.clearTimeout(bgSyncTimerRef.current);
    }
    bgSyncTimerRef.current = window.setTimeout(() => {
      bgSyncTimerRef.current = null;
      void flushSyncToFile();
    }, 1500);
    return () => {
      if (bgSyncTimerRef.current !== null) {
        window.clearTimeout(bgSyncTimerRef.current);
        bgSyncTimerRef.current = null;
      }
    };
  }, [annotations, books, deviceId, flushSyncToFile, shelves, syncLinked]);

  const syncAfterClose = useCallback(
    (updatedBooks: BookRecord[]) => {
      if (!syncLinked) return;
      void queueSyncTask(async () => {
        const base = buildSyncLocalStateRef.current();
        const written = await writeSyncFile(syncAdapter, {
          ...base,
          books: updatedBooks,
        });
        if (applySyncResult(written)) setLastSyncAt(new Date().toISOString());
      });
    },
    [applySyncResult, queueSyncTask, syncAdapter, syncLinked]
  );

  return {
    syncing,
    lastSyncAt,
    syncLinked,
    syncAdapter,
    handleSyncLink,
    handleSyncUnlink,
    handleSyncNow,
    flushSyncToFile,
    pullSyncFromFile,
    syncAfterClose,
  };
}
