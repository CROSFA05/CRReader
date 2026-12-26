import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppHeader } from './components/AppHeader';
import { BookGrid } from './components/BookGrid';
import { BulkSelectionBar } from './components/BulkSelectionBar';
import { HomeView } from './components/HomeView';
import { LibraryContextMenu } from './components/LibraryContextMenu';
import {
  BookInfoModal,
  CustomThemeModal,
  EditBookModal,
} from './components/LibraryModals';
import { LibrarySidebar } from './components/LibrarySidebar';
import {
  ReaderContextMenu,
  ReaderDesignPopover,
  ReaderDrawer,
  ReaderSearchPopover,
} from './components/ReaderOverlays';
import { SettingsView } from './components/SettingsView';
import { SimpleIcon } from './components/Icons';
import { ToastViewport } from './components/Toast';
import {
  BUILT_IN_THEME_META,
  COVER_GRID_CLASS,
  DEFAULT_CUSTOM_THEME_DRAFT,
  DEFAULT_SETTINGS,
  DEFAULT_TYPOGRAPHY,
  LAST_BOOK_KEY,
  LEGACY_THEME_MAP,
  NON_CHAPTER_LABELS,
  SETTINGS_STORAGE_KEY,
  SETTINGS_VERSION,
  withTimeout,
  type CoverSize,
  type NavKey,
  type ReaderDrawerTab,
  type SettingsSection,
  type ThemeOption,
} from './constants/appConfig';
import type {
  FoliateReaderStageHandle,
  ReaderSearchHit,
  TocEntry,
} from './FoliateReaderStage';
import { useDismissOutside } from './hooks/useDismissOutside';
import { useToasts } from './hooks/useToasts';
import {
  computeSha256Hex,
  deleteCoverImage,
  deleteEpubBinary,
  getCoverImage,
  getEpubBinary,
  getOrCreateDeviceId,
  loadAnnotationsFromStorage,
  loadBooksFromStorage,
  loadCoverSizePreference,
  loadCustomThemesFromStorage,
  loadLastSyncAtFromStorage,
  loadLibraryThemeFromStorage,
  loadRailExpandedPreference,
  loadReaderFollowLibraryFromStorage,
  loadReaderThemeFromStorage,
  loadReaderTypographyFromStorage,
  loadSelectedShelfPreference,
  loadShelfRecordsFromStorage,
  loadSortDirectionPreference,
  loadSortPreference,
  listLocalCoverHashes,
  listLocalEpubHashes,
  loadThemePrefsUpdatedAtFromStorage,
  mergeBackupState,
  parseBackupPayload,
  saveAnnotationsToStorage,
  saveBooksToStorage,
  saveCoverImage,
  saveCoverSizePreference,
  saveCustomThemesToStorage,
  saveEpubBinary,
  saveLastSyncAtToStorage,
  saveLibraryThemeToStorage,
  saveRailExpandedPreference,
  saveReaderFollowLibraryToStorage,
  saveReaderThemeToStorage,
  saveReaderTypographyToStorage,
  saveSelectedShelfPreference,
  saveShelfRecordsToStorage,
  saveSortDirectionPreference,
  saveSortPreference,
  saveThemePrefsUpdatedAtToStorage,
} from './storage';
import {
  getDefaultSortDirection,
  normalizeSortDirection,
  normalizeSortField,
  sortBooks,
} from './librarySort';
import {
  createShelfRecord,
  extractActiveShelfNames,
  mergeThemePrefs,
  normalizeShelfId,
} from './sync/syncEngine';
import { BrowserFsAdapter } from './sync/BrowserFsAdapter';
import {
  hasNativeSyncBridge,
  isSyncLinkLostError,
  isSyncPermissionError,
  NativeBridgeAdapter,
} from './sync/NativeBridgeAdapter';
import type { SyncFileAdapter } from './sync/SyncFileAdapter';
import { createEpubFolderAdapter } from './sync/epubFolder';
import {
  applyMergedState,
  syncFromFile,
  writeSyncFile,
  type SyncLocalState,
} from './sync/syncOps';
import type {
  AnnotationRecord,
  AquilaSettings,
  BookRecord,
  CustomTheme,
  HighlightColor,
  LibraryTab,
  ReaderTypography,
  ShelfRecord,
  SortDirection,
  SortField,
  ThemeId,
} from './types';

const FoliateReaderStage = lazy(() =>
  import('./FoliateReaderStage').then((mod) => ({ default: mod.FoliateReaderStage }))
);

function createSyncAdapter(): SyncFileAdapter {
  return hasNativeSyncBridge() ? new NativeBridgeAdapter() : new BrowserFsAdapter();
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // En WebView/contextos sin permiso de portapapeles se intenta el fallback.
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}

function pickMetadataText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (Array.isArray(value)) {
    for (const item of value) {
      const text = pickMetadataText(item);
      if (text) return text;
    }
    return '';
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    for (const key of ['name', 'value', 'label', '#text', 'text', 'content', 'title']) {
      const text = pickMetadataText(obj[key]);
      if (text) return text;
    }
    for (const key of ['und', 'en', 'es', 'es-MX', 'es-ES', 'es-419', 'pt', 'fr', 'de', 'it', 'ja', 'zh']) {
      const text = pickMetadataText(obj[key]);
      if (text) return text;
    }
    for (const v of Object.values(obj)) {
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    for (const v of Object.values(obj)) {
      const text = pickMetadataText(v);
      if (text) return text;
    }
  }
  return '';
}

function pickMetadataList(value: unknown): string {
  if (Array.isArray(value)) {
    const names = value.map((item) => pickMetadataText(item)).filter(Boolean);
    if (names.length > 0) return names.join(', ');
    return '';
  }
  return pickMetadataText(value);
}

function stripHtmlToText(value: string): string {
  return value
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function App() {
  const isAndroid =
    typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
  const deviceId = useMemo(() => getOrCreateDeviceId(), []);
  const [books, setBooks] = useState<BookRecord[]>(() => loadBooksFromStorage());
  const [covers, setCovers] = useState<Record<string, string>>({});
  const booksRef = useRef<BookRecord[]>(books);
  const coversRef = useRef<Record<string, string>>(covers);
  useEffect(() => {
    booksRef.current = books;
  }, [books]);
  useEffect(() => {
    coversRef.current = covers;
  }, [covers]);
  const [shelfRecords, setShelfRecords] = useState<ShelfRecord[]>(() =>
    loadShelfRecordsFromStorage()
  );
  const customShelves = useMemo(() => extractActiveShelfNames(shelfRecords), [shelfRecords]);
  const [annotations, setAnnotations] = useState<AnnotationRecord[]>(() =>
    loadAnnotationsFromStorage()
  );
  const [customThemes, setCustomThemes] = useState<CustomTheme[]>(() =>
    loadCustomThemesFromStorage()
  );
  const activeCustomThemes = useMemo(
    () => customThemes.filter((t) => !t.deletedAt),
    [customThemes]
  );
  const [settings, setSettings] = useState<AquilaSettings>(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (!raw) return DEFAULT_SETTINGS;
      const parsed = JSON.parse(raw) as AquilaSettings & { _v?: number };
      const merged = { ...DEFAULT_SETTINGS, ...parsed };
      if ((parsed._v ?? 1) < SETTINGS_VERSION) {
        merged.rememberLastBook = false;
      }
      return merged;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });
  const [coverSize, setCoverSize] = useState<CoverSize>(() => {
    const saved = loadCoverSizePreference<CoverSize>('large');
    return saved in COVER_GRID_CLASS ? saved : 'large';
  });
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const effectiveCoverSize: CoverSize = isMobile ? 'compact' : coverSize;

  const [libraryTheme, setLibraryTheme] = useState<ThemeId>(() => loadLibraryThemeFromStorage());
  const [readerTheme, setReaderTheme] = useState<ThemeId>(() => loadReaderThemeFromStorage());
  const [readerFollowLibrary, setReaderFollowLibrary] = useState<boolean>(() =>
    loadReaderFollowLibraryFromStorage()
  );
  const [themePrefsUpdatedAt, setThemePrefsUpdatedAt] = useState<string>(() =>
    loadThemePrefsUpdatedAtFromStorage()
  );

  const updateLibraryTheme = useCallback((id: ThemeId) => {
    setLibraryTheme(id);
    setThemePrefsUpdatedAt(new Date().toISOString());
  }, []);

  const updateReaderTheme = useCallback((id: ThemeId) => {
    setReaderTheme(id);
    setThemePrefsUpdatedAt(new Date().toISOString());
  }, []);

  const updateReaderFollowLibrary = useCallback((follow: boolean) => {
    setReaderFollowLibrary(follow);
    setThemePrefsUpdatedAt(new Date().toISOString());
  }, []);

  const [showCustomThemeModal, setShowCustomThemeModal] = useState(false);
  const [customThemeDraft, setCustomThemeDraft] = useState<CustomTheme>(DEFAULT_CUSTOM_THEME_DRAFT);

  const [railExpanded, setRailExpanded] = useState(() => loadRailExpandedPreference(true));
  const [shelvesExpanded, setShelvesExpanded] = useState(true);

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedBookIds, setSelectedBookIds] = useState<string[]>([]);
  const [bulkShelfName, setBulkShelfName] = useState('');

  const [syncing, setSyncing] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(() => loadLastSyncAtFromStorage());
  const { toasts, pushToast, dismissToast } = useToasts();

  const [syncAdapter] = useState<SyncFileAdapter>(() => createSyncAdapter());
  const [epubFolderAdapter] = useState(() => createEpubFolderAdapter());
  const [syncLinked, setSyncLinked] = useState(false);
  const [epubFolderLinked, setEpubFolderLinked] = useState(false);
  const [epubFolderName, setEpubFolderName] = useState<string | null>(null);
  const [epubFolderScanning, setEpubFolderScanning] = useState(false);
  const syncQueueRef = useRef<Promise<void>>(Promise.resolve());
  const bgSyncTimerRef = useRef<number | null>(null);
  const syncBlockedRef = useRef(false);
  const syncErrorNotifiedAtRef = useRef(0);
  const [showSyncMenu, setShowSyncMenu] = useState(false);
  const syncBtnRef = useRef<HTMLButtonElement | null>(null);
  const syncMenuRef = useRef<HTMLDivElement | null>(null);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const moreBtnRef = useRef<HTMLButtonElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  const syncStateRef = useRef({
    deviceId,
    books,
    annotations,
    shelves: shelfRecords,
  });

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

  const queueSyncTask = useCallback((task: () => Promise<void>) => {
    syncQueueRef.current = syncQueueRef.current.then(task, task).catch((err) => {
      if (isSyncLinkLostError(err)) {
        // El URI/ruta SAF ya no existe: dejar de reintentar hasta volver a vincular.
        setSyncLinked(false);
        syncBlockedRef.current = true;
      } else if (isSyncPermissionError(err)) {
        // Sin gesto del usuario el navegador no concede el permiso: no insistir
        // en segundo plano; el botón «Sincronizar ahora» sí puede pedirlo.
        syncBlockedRef.current = true;
      }
      reportSyncFailure(
        `No se pudo sincronizar en segundo plano: ${
          err instanceof Error ? err.message : 'error desconocido'
        }`
      );
    });
    return syncQueueRef.current;
  }, [reportSyncFailure]);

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
      syncBlockedRef.current = false;
      return true;
    },
    [reportSyncFailure]
  );

  useEffect(() => {
    syncStateRef.current = { deviceId, books, annotations, shelves: shelfRecords };
  }, [deviceId, books, annotations, shelfRecords]);

  const [tab, setTab] = useState<LibraryTab>('home');
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('reader');
  const [selectedShelf, setSelectedShelf] = useState<string>(() =>
    loadSelectedShelfPreference('Todas')
  );
  const [sortBy, setSortBy] = useState<SortField>(() =>
    normalizeSortField(loadSortPreference<SortField>('updatedAt'))
  );
  const [sortDirection, setSortDirection] = useState<SortDirection>(() => {
    const field = normalizeSortField(loadSortPreference<SortField>('updatedAt'));
    return normalizeSortDirection(
      loadSortDirectionPreference(getDefaultSortDirection(field))
    );
  });
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [completedOnly, setCompletedOnly] = useState(false);

  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const activeLocationRef = useRef<{
    bookId: string;
    chapterIndex: number;
    progress: number;
    cfi: string;
  } | null>(null);
  const [activeEpubData, setActiveEpubData] = useState<ArrayBuffer | null>(null);
  const [readerError, setReaderError] = useState<string | null>(null);
  const [loadingEpub, setLoadingEpub] = useState(false);
  const [readerToc, setReaderToc] = useState<TocEntry[]>([]);
  const [readerSearchResults, setReaderSearchResults] = useState<ReaderSearchHit[]>([]);
  const [readerSearching, setReaderSearching] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [mobileReaderUiVisible, setMobileReaderUiVisible] = useState(false);
  const [importProgress, setImportProgress] = useState({
    active: false,
    current: 0,
    total: 0,
    pct: 0,
    label: '',
  });

  const [editingBook, setEditingBook] = useState<BookRecord | null>(null);
  const [infoBook, setInfoBook] = useState<BookRecord | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editAuthor, setEditAuthor] = useState('');
  const [editShelves, setEditShelves] = useState<string[]>([]);
  const [editShelvesText, setEditShelvesText] = useState('');
  const [editCompleted, setEditCompleted] = useState(false);
  const [newShelfName, setNewShelfName] = useState('');

  const [showDesignPopover, setShowDesignPopover] = useState(false);
  const [showSearchPopover, setShowSearchPopover] = useState(false);
  const [showDrawer, setShowDrawer] = useState(false);
  const [drawerTab, setDrawerTab] = useState<ReaderDrawerTab>('toc');
  const [readerSearch, setReaderSearch] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [quoteDraft, setQuoteDraft] = useState('');
  const [noteTargetCfi, setNoteTargetCfi] = useState('');
  const [noteTargetOffsetStart, setNoteTargetOffsetStart] = useState<number | undefined>(undefined);
  const [noteTargetOffsetEnd, setNoteTargetOffsetEnd] = useState<number | undefined>(undefined);
  const [noteTargetSectionIndex, setNoteTargetSectionIndex] = useState<number | undefined>(
    undefined
  );
  const [noteColor, setNoteColor] = useState<HighlightColor>('amber');

  const [contextMenu, setContextMenu] = useState({
    open: false,
    x: 0,
    y: 0,
    quote: '',
    cfi: '',
    offsetStart: undefined as number | undefined,
    offsetEnd: undefined as number | undefined,
    sectionIndex: 0,
  });
  const [libraryContextMenu, setLibraryContextMenu] = useState<{
    open: boolean;
    x: number;
    y: number;
    bookId: string | null;
  }>({ open: false, x: 0, y: 0, bookId: null });

  const [typography, setTypography] = useState<ReaderTypography>(() => {
    const saved = loadReaderTypographyFromStorage();
    const value: ReaderTypography = { ...DEFAULT_TYPOGRAPHY, ...saved };
    value.horizontalMarginPx = Math.max(10, Math.min(50, value.horizontalMarginPx));
    const verticalMargin = Number(value.verticalMarginPx);
    value.verticalMarginPx = Number.isFinite(verticalMargin)
      ? Math.max(0, Math.min(60, verticalMargin))
      : 24;
    return value;
  });

  const readerStageRef = useRef<FoliateReaderStageHandle | null>(null);
  const didAutoOpenRef = useRef(false);
  const loadedCoverHashesRef = useRef<Set<string>>(new Set());
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const designBtnRef = useRef<HTMLButtonElement | null>(null);
  const designPanelRef = useRef<HTMLDivElement | null>(null);
  const searchBtnRef = useRef<HTMLButtonElement | null>(null);
  const searchPanelRef = useRef<HTMLDivElement | null>(null);
  const drawerBtnRef = useRef<HTMLButtonElement | null>(null);
  const drawerAsideRef = useRef<HTMLElement | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);
  const libraryContextMenuRef = useRef<HTMLDivElement | null>(null);
  const lastReaderTapRef = useRef(0);
  const openBookRequestRef = useRef(0);

  const clearReaderSearch = useCallback(() => {
    setShowSearchPopover(false);
    setReaderSearch('');
    setReaderSearchResults([]);
    setReaderSearching(false);
    try {
      readerStageRef.current?.clearSearch();
    } catch {}
  }, []);

  const closeReaderMenus = useCallback(() => {
    setShowDesignPopover(false);
    clearReaderSearch();
    setShowDrawer(false);
    setContextMenu((m) => (m.open ? { ...m, open: false } : m));
  }, [clearReaderSearch]);

  const toggleReaderSearch = useCallback(() => {
    setShowDesignPopover(false);
    setShowDrawer(false);
    setContextMenu((m) => (m.open ? { ...m, open: false } : m));
    if (showSearchPopover) {
      clearReaderSearch();
    } else {
      setShowSearchPopover(true);
    }
  }, [clearReaderSearch, showSearchPopover]);

  const handleReaderReady = useCallback(({ toc }: { toc: TocEntry[]; sectionsCount: number }) => {
    setReaderToc(toc);
  }, []);

  const handleToggleFocusMode = useCallback(() => {
    if (isMobile) {
      // En móvil no existe salir del enfoque: el lector vive en enfoque y
      // este gesto solo muestra/oculta la barra flotante.
      setMobileReaderUiVisible((v) => !v);
      return;
    }
    setFocusMode((v) => !v);
    setMobileReaderUiVisible(false);
  }, [isMobile]);

  const handleStagePointerDown = useCallback(
    (centerRatio: number) => {
      const now = Date.now();
      if (now - lastReaderTapRef.current < 350) return;
      lastReaderTapRef.current = now;
      // No cerrar/alternar si hay selección de texto activa (el usuario está seleccionando).
      const sel = window.getSelection?.();
      if (sel && !sel.isCollapsed && sel.toString().trim()) return;
      closeReaderMenus();
      // En móvil (o cuando el lector está en modo enfoque) el toque central
      // muestra/oculta los controles flotantes.
      if ((isMobile || focusMode) && centerRatio >= 0.15 && centerRatio <= 0.85) {
        setMobileReaderUiVisible((v) => !v);
      }
    },
    [closeReaderMenus, focusMode, isMobile]
  );

  useEffect(() => {
    if (!mobileReaderUiVisible || showDesignPopover || showSearchPopover || showDrawer) return;
    const timer = window.setTimeout(() => setMobileReaderUiVisible(false), 5000);
    return () => window.clearTimeout(timer);
  }, [mobileReaderUiVisible, showDesignPopover, showSearchPopover, showDrawer]);

  const handleReaderContextMenu = useCallback(
    ({
      clientX,
      clientY,
      quote,
      cfi,
      sectionIndex,
      offsetStart,
      offsetEnd,
    }: {
      clientX: number;
      clientY: number;
      quote: string;
      cfi: string;
      sectionIndex: number;
      offsetStart?: number;
      offsetEnd?: number;
    }) => {
      const clampedX = Math.max(12, Math.min(clientX, window.innerWidth - 300));
      const clampedY = Math.max(56, Math.min(clientY, window.innerHeight - 320));
      closeReaderMenus();
      setContextMenu({
        open: true,
        x: clampedX,
        y: clampedY,
        quote,
        cfi: cfi || '',
        offsetStart,
        offsetEnd,
        sectionIndex,
      });
    },
    [closeReaderMenus]
  );

  const handleReaderLocationChange = useCallback(
    (ch: number, pct: number, cfi: string) => {
      if (!activeBookId) return;
      const safePct = Math.max(0, Math.min(100, Math.floor(pct)));
      activeLocationRef.current = {
        bookId: activeBookId,
        chapterIndex: ch,
        progress: safePct,
        cfi: cfi || activeLocationRef.current?.cfi || '',
      };
    },
    [activeBookId]
  );

  const buildSyncLocalState = useCallback((): SyncLocalState => {
    let booksToSend = books;
    const loc = activeLocationRef.current;
    if (loc && activeBookId && loc.bookId === activeBookId) {
      const liveCfi = readerStageRef.current?.getCurrentCfi?.() ?? '';
      const cfi = liveCfi || loc.cfi || '';
      const now = new Date().toISOString();
      booksToSend = books.map((b) =>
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
      deviceId,
      books: booksToSend,
      annotations,
      shelves: shelfRecords,
    };
  }, [activeBookId, annotations, books, deviceId, shelfRecords]);

  useDismissOutside(showDesignPopover, () => setShowDesignPopover(false), designPanelRef, designBtnRef);
  useDismissOutside(showSearchPopover, clearReaderSearch, searchPanelRef, searchBtnRef);
  useDismissOutside(showDrawer, () => setShowDrawer(false), drawerAsideRef, drawerBtnRef);
  useDismissOutside(contextMenu.open, () => setContextMenu((m) => ({ ...m, open: false })), contextMenuRef);
  useDismissOutside(
    libraryContextMenu.open,
    () => setLibraryContextMenu((m) => ({ ...m, open: false })),
    libraryContextMenuRef
  );
  useDismissOutside(showSyncMenu, () => setShowSyncMenu(false), syncMenuRef, syncBtnRef);
  useDismissOutside(showMoreMenu, () => setShowMoreMenu(false), moreMenuRef, moreBtnRef);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia('(max-width: 767px)');
    const onChange = () => setIsMobile(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  const saveBooksTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (saveBooksTimerRef.current !== null) {
      window.clearTimeout(saveBooksTimerRef.current);
    }
    saveBooksTimerRef.current = window.setTimeout(() => {
      saveBooksToStorage(books);
      saveBooksTimerRef.current = null;
    }, 500);
    return () => {
      if (saveBooksTimerRef.current !== null) {
        window.clearTimeout(saveBooksTimerRef.current);
        saveBooksTimerRef.current = null;
      }
    };
  }, [books]);

  useEffect(() => saveShelfRecordsToStorage(shelfRecords), [shelfRecords]);
  useEffect(() => saveAnnotationsToStorage(annotations), [annotations]);
  useEffect(() => saveCustomThemesToStorage(customThemes), [customThemes]);
  useEffect(() => saveLibraryThemeToStorage(libraryTheme), [libraryTheme]);
  useEffect(() => saveReaderThemeToStorage(readerTheme), [readerTheme]);
  useEffect(() => saveReaderFollowLibraryToStorage(readerFollowLibrary), [readerFollowLibrary]);
  useEffect(() => saveThemePrefsUpdatedAtToStorage(themePrefsUpdatedAt), [themePrefsUpdatedAt]);
  useEffect(() => saveCoverSizePreference(coverSize), [coverSize]);
  useEffect(() => saveSortPreference(sortBy), [sortBy]);
  useEffect(() => saveSortDirectionPreference(sortDirection), [sortDirection]);
  useEffect(() => saveSelectedShelfPreference(selectedShelf), [selectedShelf]);
  useEffect(() => saveRailExpandedPreference(railExpanded), [railExpanded]);
  useEffect(() => saveReaderTypographyToStorage(typography), [typography]);
  useEffect(() => saveLastSyncAtToStorage(lastSyncAt), [lastSyncAt]);
  useEffect(() => {
    try {
      localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify({ ...settings, _v: SETTINGS_VERSION })
      );
    } catch {}
  }, [settings]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const linked = await syncAdapter.isLinked();
        if (cancelled) return;
        setSyncLinked(linked);
        if (!linked) return;
        const result = await syncFromFile(syncAdapter, buildSyncLocalState());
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
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncAdapter]);

  const scanEpubFolderRef = useRef<(options?: { silent?: boolean }) => Promise<void>>(async () => {});

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const linked = await epubFolderAdapter.isLinked().catch(() => false);
        if (cancelled) return;
        setEpubFolderLinked(linked);
        if (!linked) return;
        const info = await epubFolderAdapter.describe().catch(() => null);
        if (cancelled) return;
        setEpubFolderName(info?.name ?? null);
        // La importación de la carpeta se hace manualmente desde el botón de la nube.
      } catch (err) {
        if (!cancelled) console.warn('No se pudo inicializar la carpeta de EPUBs', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [epubFolderAdapter]);

  const activeBooks = useMemo(() => books.filter((b) => !b.deletedAt), [books]);

  const uploadBookFile = useCallback(
    (book: BookRecord) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.epub,application/epub+zip';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return;
        try {
          const buffer = await file.arrayBuffer();
          if (!buffer.byteLength) throw new Error('El archivo está vacío.');
          await saveEpubBinary(book.bookHash, buffer);
          // Extraer portada y, si faltan, metadatos. Útil para libros que llegaron
          // por sincronización sin archivo local o con autor desconocido.
          let extractedAuthor = '';
          let extractedTitle = '';
          let extractedDescription = '';
          let extractedSubjects: string[] = [];
          try {
            const { makeBook } = await import('./foliate-js/view.js');
            const foliateBook = await withTimeout(makeBook(file), 30000, null);
            if (foliateBook) {
              const meta = foliateBook.metadata as Record<string, unknown> | undefined;
              extractedTitle = pickMetadataText(meta?.title) || pickMetadataText(meta?.subtitle);
              extractedAuthor =
                pickMetadataList(meta?.author) ||
                pickMetadataList(meta?.creator) ||
                pickMetadataList(meta?.authors) ||
                pickMetadataList(meta?.contributor);
              extractedDescription = stripHtmlToText(pickMetadataText(meta?.description));
              const rawSubjects = Array.isArray(meta?.subject)
                ? meta.subject
                : meta?.subject
                  ? [meta.subject]
                  : [];
              extractedSubjects = rawSubjects
                .map((item) => pickMetadataText(item))
                .map((s) => s.trim())
                .filter(Boolean)
                .filter((s, i, arr) => arr.indexOf(s) === i);

              const coverBlob = await foliateBook.getCover?.().catch(() => undefined);
              if (coverBlob instanceof Blob && coverBlob.size > 0) {
                const coverDataUrl = await new Promise<string>((resolve, reject) => {
                  const reader = new FileReader();
                  reader.onloadend = () => resolve(reader.result as string);
                  reader.onerror = reject;
                  reader.readAsDataURL(coverBlob);
                });
                await saveCoverImage(book.bookHash, coverDataUrl).catch(() => undefined);
                loadedCoverHashesRef.current.add(book.bookHash);
                setCovers((prev) =>
                  prev[book.bookHash] === coverDataUrl ? prev : { ...prev, [book.bookHash]: coverDataUrl }
                );
              }
              foliateBook.destroy?.();
            }
          } catch {
            // Sin metadatos/portada utilizables se continúa con los datos actuales.
          }
          const now = new Date().toISOString();
          setBooks((prev) =>
            prev.map((b) => {
              if (b.id !== book.id) return b;
              const nextAuthor =
                (!b.author?.trim() || b.author.trim().toLowerCase() === 'autor desconocido') && extractedAuthor
                  ? extractedAuthor
                  : b.author;
              const nextTitle = !b.title?.trim() && extractedTitle ? extractedTitle : b.title;
              const nextDescription = !b.description?.trim() && extractedDescription ? extractedDescription : b.description;
              const nextSubjects =
                (!b.subjects || b.subjects.length === 0) && extractedSubjects.length > 0
                  ? extractedSubjects
                  : b.subjects;
              return { ...b, title: nextTitle, author: nextAuthor, description: nextDescription, subjects: nextSubjects, updatedAt: now };
            })
          );
          if (activeBookId === book.id) {
            setReaderError(null);
            setActiveEpubData(buffer);
          }
          pushToast(`Archivo EPUB actualizado para "${book.title}".`, 'success');
        } catch (err) {
          pushToast(
            `No se pudo actualizar el archivo de "${book.title}": ${
              err instanceof Error ? err.message : 'error desconocido'
            }`,
            'error'
          );
        }
      };
      input.click();
    },
    [activeBookId, pushToast]
  );

  const closeReader = useCallback(() => {
    const liveCfi = readerStageRef.current?.getCurrentCfi?.() ?? '';
    const loc =
      activeLocationRef.current && activeLocationRef.current.bookId === activeBookId
        ? activeLocationRef.current
        : null;
    let updatedBooks = books;
    if (activeBookId) {
      const now = new Date().toISOString();
      const cfi = liveCfi || loc?.cfi || '';
      updatedBooks = books.map((b) =>
        b.id === activeBookId
          ? {
              ...b,
              locatorCfi: cfi || b.locatorCfi,
              lastOpenedAt: now,
              ...(loc
                ? {
                    chapterIndex: loc.chapterIndex,
                    progress: loc.progress,
                    completed: loc.progress >= 100 ? true : b.completed,
                    updatedAt: now,
                  }
                : {}),
            }
          : b
      );
      setBooks(updatedBooks);
    }
    activeLocationRef.current = null;
    // Cancelar cualquier apertura en curso para que no escriba estado después
    // de cerrar el lector.
    openBookRequestRef.current += 1;
    setLoadingEpub(false);
    try {
      readerStageRef.current?.clearSearch();
    } catch {}
    setActiveBookId(null);
    setActiveEpubData(null);
    setReaderError(null);
    setReaderToc([]);
    setReaderSearch('');
    setReaderSearchResults([]);
    setReaderSearching(false);
    setFocusMode(false);
    setMobileReaderUiVisible(false);
    closeReaderMenus();

    if (syncLinked) {
      void queueSyncTask(async () => {
        const written = await writeSyncFile(syncAdapter, {
          ...buildSyncLocalState(),
          books: updatedBooks,
        });
        if (applySyncResult(written)) setLastSyncAt(new Date().toISOString());
      });
    }
  }, [
    activeBookId,
    books,
    closeReaderMenus,
    buildSyncLocalState,
    queueSyncTask,
    syncLinked,
    syncAdapter,
    applySyncResult,
  ]);

  const openBook = useCallback(
    async (book: BookRecord) => {
      const req = ++openBookRequestRef.current;
      try {
        localStorage.setItem(LAST_BOOK_KEY, book.id);
      } catch {}
      activeLocationRef.current = null;
      const openedAt = new Date().toISOString();
      setBooks((prev) =>
        prev.map((b) => (b.id === book.id ? { ...b, lastOpenedAt: openedAt } : b))
      );
      closeReaderMenus();
      setLibraryContextMenu((m) => ({ ...m, open: false }));
      // En pantalla pequeña el lector abre en enfoque; el toque en el centro
      // muestra los controles flotantes.
      setMobileReaderUiVisible(false);
      setFocusMode(isMobile);
      setActiveBookId(book.id);
      setActiveEpubData(null);
      setReaderError(null);
      setReaderToc([]);
      setReaderSearch('');
      setReaderSearchResults([]);
      setReaderSearching(false);
      setLoadingEpub(true);
      try {
        const bin = await withTimeout(getEpubBinary(book.bookHash).catch(() => null), 8000, null);
        if (openBookRequestRef.current !== req) return;
        if (!bin || bin.byteLength === 0) {
          // El libro puede venir de otro dispositivo vía sync: se mantiene abierto
          // el estado vacío con la acción para subir el EPUB local.
          pushToast(
            `No se encontró el archivo EPUB de "${book.title}" en este dispositivo.`,
            'error',
            { label: 'Subir archivo', onClick: () => uploadBookFile(book) },
            9000
          );
          return;
        }
        setActiveEpubData(bin);
      } catch (err) {
        if (openBookRequestRef.current !== req) return;
        const message = `No se pudo abrir "${book.title}": ${
          err instanceof Error ? err.message : 'error desconocido'
        }`;
        setReaderError(message);
        pushToast(message, 'error');
      } finally {
        if (openBookRequestRef.current === req) setLoadingEpub(false);
      }
    },
    [closeReaderMenus, isMobile, pushToast, uploadBookFile]
  );

  const clearSelection = () => {
    setSelectedBookIds([]);
    setSelectionMode(false);
  };

  const androidBackHandlerRef = useRef<() => boolean>(() => false);

  useEffect(() => {
    androidBackHandlerRef.current = () => {
      if (editingBook) {
        setEditingBook(null);
        return true;
      }
      if (infoBook) {
        setInfoBook(null);
        return true;
      }
      if (showCustomThemeModal) {
        setShowCustomThemeModal(false);
        return true;
      }
      if (libraryContextMenu.open) {
        setLibraryContextMenu((m) => ({ ...m, open: false }));
        return true;
      }
      if (contextMenu.open) {
        setContextMenu((m) => ({ ...m, open: false }));
        return true;
      }
      if (showSyncMenu) {
        setShowSyncMenu(false);
        return true;
      }
      if (showMoreMenu) {
        setShowMoreMenu(false);
        return true;
      }
      if (showDesignPopover || showSearchPopover || showDrawer) {
        closeReaderMenus();
        return true;
      }
      if (mobileReaderUiVisible) {
        setMobileReaderUiVisible(false);
        return true;
      }
      if (activeBookId) {
        closeReader();
        return true;
      }
      if (selectionMode) {
        clearSelection();
        return true;
      }
      if (tab !== 'home') {
        setFavoritesOnly(false);
        setCompletedOnly(false);
        setTab('home');
        return true;
      }
      return false;
    };
  });

  useEffect(() => {
    const onAndroidBack = (event: Event) => {
      if (androidBackHandlerRef.current()) event.preventDefault();
    };
    window.addEventListener('crreader:android-back', onAndroidBack);
    return () => window.removeEventListener('crreader:android-back', onAndroidBack);
  }, []);

  useEffect(() => {
    if (didAutoOpenRef.current) return;
    if (!settings.rememberLastBook || activeBookId || !activeBooks.length) return;
    let lastId = '';
    try {
      lastId = localStorage.getItem(LAST_BOOK_KEY) ?? '';
    } catch {
      return;
    }
    if (!lastId) return;
    const found = activeBooks.find((b) => b.id === lastId);
    if (!found) return;
    didAutoOpenRef.current = true;
    const timer = window.setTimeout(() => {
      void openBook(found);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [activeBooks, activeBookId, openBook, settings.rememberLastBook]);

  const bookHashesKey = useMemo(() => activeBooks.map((b) => b.bookHash).join('|'), [activeBooks]);

  useEffect(() => {
    let cancelled = false;
    const activeHashes = new Set(activeBooks.map((b) => b.bookHash).filter(Boolean));
    const missingHashes = Array.from(activeHashes).filter(
      (h) => !loadedCoverHashesRef.current.has(h)
    );
    if (!missingHashes.length) return;

    void (async () => {
      const results = await Promise.all(
        missingHashes.map(async (h) => ({ h, saved: await getCoverImage(h).catch(() => null) }))
      );
      if (cancelled) return;
      const next: Record<string, string> = {};
      for (const { h, saved } of results) {
        loadedCoverHashesRef.current.add(h);
        if (!saved || !activeHashes.has(h)) continue;
        next[h] = saved;
      }
      if (Object.keys(next).length > 0) {
        setCovers((prev) => ({ ...prev, ...next }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bookHashesKey, activeBooks]);

  const themeOptions = useMemo<ThemeOption[]>(
    () => [
      ...BUILT_IN_THEME_META,
      ...activeCustomThemes.map((t) => ({ id: t.id as ThemeId, name: t.name, custom: t })),
    ],
    [activeCustomThemes]
  );

  const resolveThemeOption = useCallback(
    (id: ThemeId): ThemeOption => {
      const mapped = (LEGACY_THEME_MAP[id] ?? id) as ThemeId;
      return themeOptions.find((t) => t.id === mapped) ?? BUILT_IN_THEME_META[0];
    },
    [themeOptions]
  );

  const libraryThemeOption = useMemo(
    () => resolveThemeOption(libraryTheme),
    [libraryTheme, resolveThemeOption]
  );
  const effectiveReaderThemeId = readerFollowLibrary ? libraryTheme : readerTheme;
  const readerThemeOption = useMemo(
    () => resolveThemeOption(effectiveReaderThemeId),
    [effectiveReaderThemeId, resolveThemeOption]
  );
  const activeThemeOption = activeBookId ? readerThemeOption : libraryThemeOption;

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = activeThemeOption.id;
    const custom = activeThemeOption.custom;
    const cssVars = [
      ['--bg-app', custom?.bg],
      ['--bg-surface', custom?.surface],
      ['--bg-card', custom?.card],
      ['--text-primary', custom?.text],
      ['--text-muted', custom?.muted],
      ['--accent', custom?.accent],
      ['--border', custom?.border],
    ] as const;
    for (const [key, val] of cssVars) {
      if (val) root.style.setProperty(key, val);
      else root.style.removeProperty(key);
    }
  }, [activeThemeOption]);

  const activeBook = useMemo(
    () => activeBooks.find((b) => b.id === activeBookId) ?? null,
    [activeBooks, activeBookId]
  );

  const recentBooks = useMemo(
    () =>
      activeBooks
        .filter((b) => Boolean(b.lastOpenedAt) || b.progress > 0 || Boolean(b.locatorCfi) || Boolean(b.pinned))
        .filter((b) => !settings.hideCompletedBooks || !b.completed)
        .sort((a, b) => {
          const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
          if (pinDiff !== 0) return pinDiff;
          const aTime = Date.parse(a.lastOpenedAt ?? '') || Date.parse(a.updatedAt) || 0;
          const bTime = Date.parse(b.lastOpenedAt ?? '') || Date.parse(b.updatedAt) || 0;
          return bTime - aTime;
        }),
    [activeBooks, settings.hideCompletedBooks]
  );

  const favoriteBooks = useMemo(
    () =>
      activeBooks
        .filter((b) => Boolean(b.favorite))
        .filter((b) => !settings.hideCompletedBooks || !b.completed),
    [activeBooks, settings.hideCompletedBooks]
  );

  const recentlyAddedBooks = useMemo(
    () =>
      [...activeBooks]
        .filter((b) => !settings.hideCompletedBooks || !b.completed)
        .sort((a, b) => (b.addedAt ?? '').localeCompare(a.addedAt ?? '')),
    [activeBooks, settings.hideCompletedBooks]
  );

  const completedBooks = useMemo(
    () => activeBooks.filter((b) => Boolean(b.completed)),
    [activeBooks]
  );

  const allShelves = useMemo(() => {
    const set = new Set<string>(customShelves);
    activeBooks.forEach((b) => b.shelves.forEach((s) => set.add(s)));
    return Array.from(set);
  }, [customShelves, activeBooks]);

  const sortBookList = useCallback(
    (list: BookRecord[]) => sortBooks(list, sortBy, sortDirection),
    [sortBy, sortDirection]
  );

  const handleSortByChange = useCallback((nextSort: SortField) => {
    // La dirección (asc/desc) se conserva al cambiar de criterio: solo cambia
    // cuando el usuario pulsa el botón de orden.
    setSortBy(nextSort);
  }, []);

  const toggleSortDirection = useCallback(() => {
    setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
  }, []);

  const matchesLibraryFilters = useCallback(
    (b: BookRecord, q: string) => {
      if (favoritesOnly && !b.favorite) return false;
      if (tab === 'completed' || completedOnly) {
        if (!b.completed) return false;
      } else if (settings.hideCompletedBooks && b.completed) {
        return false;
      }
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.shelves.some((s) => s.toLowerCase().includes(q))
      );
    },
    [favoritesOnly, completedOnly, settings.hideCompletedBooks, tab]
  );

  const visibleBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = activeBooks.filter((b) => {
      if (!matchesLibraryFilters(b, q)) return false;
      if (tab === 'shelves' && selectedShelf !== 'Todas' && !b.shelves.includes(selectedShelf)) {
        return false;
      }
      return true;
    });
    return sortBookList(list);
  }, [activeBooks, tab, selectedShelf, searchQuery, sortBookList, matchesLibraryFilters]);

  const groupedShelves = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const groups: Array<{ name: string; books: BookRecord[] }> = allShelves.map((shelf) => ({
      name: shelf,
      books: sortBookList(
        activeBooks.filter((b) => b.shelves.includes(shelf) && matchesLibraryFilters(b, q))
      ),
    }));

    const unassigned = sortBookList(
      activeBooks.filter(
        (b) =>
          (!b.shelves || b.shelves.length === 0) && matchesLibraryFilters(b, q)
      )
    );
    if (unassigned.length > 0) {
      groups.push({ name: 'Sin estantería', books: unassigned });
    }
    return groups;
  }, [activeBooks, allShelves, searchQuery, sortBookList, matchesLibraryFilters]);

  const activeAnnotations = useMemo(
    () =>
      activeBook
        ? annotations.filter((a) => a.bookHash === activeBook.bookHash && !a.deletedAt)
        : [],
    [annotations, activeBook]
  );

  const namedChaptersToc = useMemo(() => {
    const flat: Array<{ label: string; href: string }> = [];
    const walk = (items: TocEntry[]) => {
      for (const item of items) {
        if (item?.label && item?.href) flat.push({ label: String(item.label), href: item.href });
        if (Array.isArray(item?.subitems)) walk(item.subitems);
      }
    };
    walk(readerToc);
    const seen = new Set<string>();
    return flat
      .map((item, i) => ({ id: `toc-${i}`, label: (item.label ?? '').trim(), href: item.href, page: typeof (item as any).page === 'number' ? (item as any).page : undefined }))
      .filter((item) => {
        if (!item.label || item.label.length < 2) return false;
        const normalized = item.label
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        if (NON_CHAPTER_LABELS.has(normalized)) return false;
        if (
          /^(xhtml|text|ops|oebps|chapter|section)?[-_ ]?\d{1,3}\.(x?html?|xml)$/i.test(normalized)
        ) {
          return false;
        }
        if (seen.has(normalized)) return false;
        seen.add(normalized);
        return true;
      });
  }, [readerToc]);

  useEffect(() => {
    const q = readerSearch.trim();
    if (q.length < 2) return;
    let cancelled = false;
    const t = window.setTimeout(async () => {
      setReaderSearching(true);
      try {
        const hits = await readerStageRef.current?.search(q);
        if (!cancelled) setReaderSearchResults((hits ?? []).slice(0, 40));
      } finally {
        if (!cancelled) setReaderSearching(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [readerSearch]);

  const searchHits = readerSearch.trim().length >= 2 ? readerSearchResults : [];

  const handleReaderSearchChange = (value: string) => {
    setReaderSearch(value);
    if (value.trim().length < 2) {
      setReaderSearchResults([]);
      setReaderSearching(false);
      readerStageRef.current?.clearSearch();
    }
  };

  const upsertShelves = useCallback((names: string[], now = new Date().toISOString()) => {
    const cleaned = names.map((n) => n.trim()).filter(Boolean);
    if (cleaned.length === 0) return;
    setShelfRecords((prev) => {
      const map = new Map(prev.map((s) => [normalizeShelfId(s.id || s.name), { ...s }]));
      for (const name of cleaned) {
        const id = normalizeShelfId(name);
        const existing = map.get(id);
        if (existing) {
          const restored: ShelfRecord = { ...existing, name, updatedAt: now };
          delete restored.deletedAt;
          map.set(id, restored);
        } else {
          map.set(id, createShelfRecord(name, now));
        }
      }
      return Array.from(map.values());
    });
  }, []);

  const createShelf = () => {
    const clean = newShelfName.trim();
    if (!clean) return;
    upsertShelves([clean]);
    setSelectedShelf(clean);
    setTab('shelves');
    setNewShelfName('');
  };

  const deleteShelf = (shelf: string) => {
    const clean = shelf.trim();
    if (!clean) return;
    if (
      settings.confirmDeleteBook &&
      !window.confirm(`¿Eliminar la estantería "${clean}"? Los libros no se borrarán.`)
    ) {
      return;
    }
    const now = new Date().toISOString();
    const targetId = normalizeShelfId(clean);
    setShelfRecords((prev) => {
      const found = prev.some((s) => normalizeShelfId(s.id || s.name) === targetId);
      if (found) {
        return prev.map((s) =>
          normalizeShelfId(s.id || s.name) === targetId
            ? { ...s, updatedAt: now, deletedAt: now }
            : s
        );
      }
      return [...prev, { ...createShelfRecord(clean, now), deletedAt: now }];
    });
    setBooks((prev) =>
      prev.map((b) =>
        b.shelves.includes(clean)
          ? { ...b, shelves: b.shelves.filter((s) => s !== clean), updatedAt: now }
          : b
      )
    );
    if (selectedShelf === clean) setSelectedShelf('Todas');
  };

  const toggleBookSelection = (bookId: string) => {
    setSelectedBookIds((prev) =>
      prev.includes(bookId) ? prev.filter((id) => id !== bookId) : [...prev, bookId]
    );
  };

  const applyBulkShelf = (shelf: string, mode: 'add' | 'remove' = 'add') => {
    const clean = shelf.trim();
    if (!clean || selectedBookIds.length === 0) return;
    const now = new Date().toISOString();
    const idSet = new Set(selectedBookIds);
    if (mode === 'add') {
      upsertShelves([clean], now);
    }
    setBooks((prev) =>
      prev.map((b) => {
        if (!idSet.has(b.id)) return b;
        const nextShelves =
          mode === 'add'
            ? Array.from(new Set([...b.shelves, clean]))
            : b.shelves.filter((s) => s !== clean);
        return { ...b, shelves: nextShelves, updatedAt: now };
      })
    );
  };

  const applyBulkCompleted = (completed: boolean) => {
    if (selectedBookIds.length === 0) return;
    const now = new Date().toISOString();
    const idSet = new Set(selectedBookIds);
    setBooks((prev) =>
      prev.map((b) =>
        idSet.has(b.id)
          ? {
              ...b,
              completed,
              progress: completed && b.progress < 100 ? 100 : b.progress,
              updatedAt: now,
            }
          : b
      )
    );
    setSelectedBookIds([]);
  };

  const applyBulkFavorite = (favorite: boolean) => {
    if (selectedBookIds.length === 0) return;
    const now = new Date().toISOString();
    const idSet = new Set(selectedBookIds);
    setBooks((prev) =>
      prev.map((b) => (idSet.has(b.id) ? { ...b, favorite, updatedAt: now } : b))
    );
  };

  const applyBulkDelete = async () => {
    if (selectedBookIds.length === 0) return;
    if (
      settings.confirmDeleteBook &&
      !window.confirm(`¿Eliminar ${selectedBookIds.length} libro(s) seleccionados?`)
    ) {
      return;
    }
    const now = new Date().toISOString();
    const targets = activeBooks.filter((b) => selectedBookIds.includes(b.id));
    const idSet = new Set(targets.map((b) => b.id));

    setBooks((prev) =>
      prev.map((b) => (idSet.has(b.id) ? { ...b, deletedAt: now, updatedAt: now } : b))
    );
    if (activeBookId && idSet.has(activeBookId)) closeReader();

    for (const book of targets) {
      if (!book.bookHash.startsWith('demo-')) {
        await deleteEpubBinary(book.bookHash).catch(() => undefined);
        await deleteCoverImage(book.bookHash).catch(() => undefined);
      }
    }
    setCovers((prev) => {
      const next = { ...prev };
      for (const book of targets) {
        delete next[book.bookHash];
        loadedCoverHashesRef.current.delete(book.bookHash);
      }
      return next;
    });
    clearSelection();
  };

  const scanEpubFolder = useCallback(async (options?: { silent?: boolean }) => {
    const silent = Boolean(options?.silent);
    if (!epubFolderAdapter.isSupported()) {
      if (!silent) pushToast('La carpeta de EPUBs no está disponible en esta plataforma.', 'info');
      return;
    }
    const linked = await epubFolderAdapter.isLinked().catch(() => false);
    if (!linked) {
      if (!silent) pushToast('No hay una carpeta de EPUBs vinculada.', 'info');
      return;
    }
    setEpubFolderScanning(true);
    try {
      const files = await epubFolderAdapter.listEpubs();
      if (!files.length) {
        if (!silent) pushToast('No se encontraron EPUBs en la carpeta vinculada.', 'info');
        return;
      }
      const result = await importEpubEntries(
        files.map((file) => ({
          name: file.name,
          getData: async () => (await epubFolderAdapter.readEpub(file)).data,
        })),
        { skipExisting: true }
      );
      if (!silent) {
        pushToast(
          result.failed > 0
            ? `Importación de carpeta completada: ${result.imported} nuevo(s), ${result.filled} completado(s), ${result.skipped} ya en la biblioteca, ${result.failed} con error.`
            : result.imported + result.filled > 0
              ? `Importación de carpeta completada: ${result.imported} libro(s) nuevo(s), ${result.filled} completado(s) con su archivo/portada, ${result.skipped} ya en la biblioteca.`
              : `Sin novedades: los ${result.skipped} EPUBs de la carpeta ya están en tu biblioteca.`,
          result.failed > 0 ? 'info' : 'success'
        );
      }
    } catch (err) {
      if (isSyncLinkLostError(err)) {
        setEpubFolderLinked(false);
        setEpubFolderName(null);
      }
      if (!silent) {
        pushToast(
          `No se pudo importar la carpeta de EPUBs: ${err instanceof Error ? err.message : 'error desconocido'}`,
          'error'
        );
      } else {
        console.warn('No se pudo escanear la carpeta de EPUBs al iniciar', err);
      }
    } finally {
      setEpubFolderScanning(false);
    }
  }, [epubFolderAdapter, pushToast]);

  useEffect(() => {
    scanEpubFolderRef.current = scanEpubFolder;
  }, [scanEpubFolder]);

  const handlePickEpubFolder = useCallback(async () => {
    if (!epubFolderAdapter.isSupported()) {
      pushToast('La selección de carpeta no está disponible en esta plataforma.', 'info');
      return;
    }
    try {
      const picked = await epubFolderAdapter.pick();
      if (!picked) return;
      setEpubFolderLinked(true);
      setEpubFolderName(picked.name);
      pushToast(`Carpeta vinculada: ${picked.name}`, 'success');
      await scanEpubFolder({ silent: false });
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') return;
      pushToast(
        `No se pudo vincular la carpeta de EPUBs: ${err instanceof Error ? err.message : 'error desconocido'}`,
        'error'
      );
    }
  }, [epubFolderAdapter, pushToast, scanEpubFolder]);

  const handleUnlinkEpubFolder = useCallback(async () => {
    try {
      await epubFolderAdapter.unlink();
      setEpubFolderLinked(false);
      setEpubFolderName(null);
      pushToast('Carpeta de EPUBs desvinculada.', 'info');
    } catch (err) {
      pushToast(
        `No se pudo desvincular la carpeta: ${err instanceof Error ? err.message : 'error desconocido'}`,
        'error'
      );
    }
  }, [epubFolderAdapter, pushToast]);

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
            const local = buildSyncLocalState();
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
    [applySyncResult, buildSyncLocalState, pushToast, queueSyncTask, syncAdapter]
  );

  const handleSyncUnlink = useCallback(async () => {
    try {
      await syncAdapter.unlink();
      setSyncLinked(false);
      syncBlockedRef.current = false;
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
        const local = buildSyncLocalState();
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
  }, [applySyncResult, buildSyncLocalState, pushToast, queueSyncTask, syncAdapter, syncLinked]);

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
    return queueSyncTask(async () => {
      const latest = syncStateRef.current;
      // Incluir la posición de lectura activa (puede no haberse volcado aún al estado).
      let booksToSend = latest.books;
      const loc = activeLocationRef.current;
      const bookId = activeBookId;
      if (loc && bookId && loc.bookId === bookId) {
        const liveCfi = readerStageRef.current?.getCurrentCfi?.() ?? '';
        const cfi = liveCfi || loc.cfi || '';
        const now = new Date().toISOString();
        booksToSend = latest.books.map((b) =>
          b.id === bookId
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
      const written = await writeSyncFile(syncAdapter, {
        deviceId: latest.deviceId,
        books: booksToSend,
        annotations: latest.annotations,
        shelves: latest.shelves,
      });
      if (applySyncResult(written)) setLastSyncAt(new Date().toISOString());
    });
  }, [activeBookId, applySyncResult, queueSyncTask, syncAdapter, syncLinked]);

  const pullSyncFromFile = useCallback(() => {
    if (!syncLinked) return Promise.resolve();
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

  // Guardar la posición de lectura en el registro del libro mientras se lee
  // (si no, solo se guarda al cerrar el libro y la sync no la ve).
  useEffect(() => {
    if (!activeBookId) return;
    const commit = () => {
      const loc = activeLocationRef.current;
      if (!loc || loc.bookId !== activeBookId) return;
      const liveCfi = readerStageRef.current?.getCurrentCfi?.() ?? '';
      const cfi = liveCfi || loc.cfi || '';
      const now = new Date().toISOString();
      setBooks((prev) => {
        let changed = false;
        const next = prev.map((b) => {
          if (b.id !== activeBookId) return b;
          const nextCfi = cfi || b.locatorCfi || '';
          if (
            b.chapterIndex === loc.chapterIndex &&
            b.progress === loc.progress &&
            (b.locatorCfi || '') === nextCfi
          ) {
            return b;
          }
          changed = true;
          return {
            ...b,
            locatorCfi: nextCfi || b.locatorCfi,
            chapterIndex: loc.chapterIndex,
            progress: loc.progress,
            completed: loc.progress >= 100 ? true : b.completed,
            lastOpenedAt: now,
            updatedAt: now,
          };
        });
        return changed ? next : prev;
      });
    };
    commit();
    const id = window.setInterval(commit, 15000);
    const onVis = () => {
      if (document.visibilityState === 'hidden') commit();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', commit);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', commit);
    };
  }, [activeBookId]);

  // Sincronización en segundo plano: al ocultar/cerrar la app (escritorio y móvil).
  // Al volver a mostrar la app se leen cambios hechos externamente en el archivo.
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
    }, 60000);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handleAppHidden);
      window.removeEventListener('beforeunload', handleAppHidden);
      window.removeEventListener('online', handleOnline);
      window.clearInterval(pullTimer);
    };
  }, [flushSyncToFile, pullSyncFromFile, syncLinked]);

  // Guardado automático en segundo plano con un pequeño debounce tras cada cambio.
  useEffect(() => {
    if (!syncLinked) return;
    if (bgSyncTimerRef.current !== null) {
      window.clearTimeout(bgSyncTimerRef.current);
    }
    bgSyncTimerRef.current = window.setTimeout(() => {
      bgSyncTimerRef.current = null;
      void flushSyncToFile();
    }, 900);
    return () => {
      if (bgSyncTimerRef.current !== null) {
        window.clearTimeout(bgSyncTimerRef.current);
        bgSyncTimerRef.current = null;
      }
    };
  }, [annotations, books, flushSyncToFile, shelfRecords, syncLinked]);

  const handleGoToSyncSettings = useCallback(() => {
    setTab('settings');
    setSettingsSection('folders');
  }, []);

  const handleResetApp = useCallback(() => {
    if (
      !window.confirm(
        '¿Borrar todos los datos de la app? Esto eliminará tu biblioteca, anotaciones, estanterías, temas personalizados y preferencias. Esta acción no se puede deshacer.'
      )
    ) {
      return;
    }
    try {
      localStorage.clear();
    } catch {}
    try {
      indexedDB.deleteDatabase('crreader_aquila_db');
    } catch {}
    try {
      indexedDB.deleteDatabase('crreader_sync_db');
    } catch {}
    window.location.reload();
  }, []);

  const openLibraryContextMenu = (e: React.MouseEvent, book: BookRecord) => {
    e.preventDefault();
    const x = Math.max(12, Math.min(e.clientX, window.innerWidth - 276));
    const y = Math.max(12, Math.min(e.clientY, window.innerHeight - 520));
    setLibraryContextMenu({ open: true, x, y, bookId: book.id });
  };

  const handleOpenBookMenu = useCallback((book: BookRecord, rect: DOMRect) => {
    const x = Math.max(12, Math.min(rect.left, window.innerWidth - 276));
    const y = Math.max(12, Math.min(rect.bottom + 4, window.innerHeight - 520));
    setLibraryContextMenu({ open: true, x, y, bookId: book.id });
  }, []);

  const handleLongPressBook = useCallback(
    (book: BookRecord, rect: DOMRect) => {
      handleOpenBookMenu(book, rect);
    },
    [handleOpenBookMenu]
  );

  const buildWebSearchUrl = (query: string) => {
    const encoded = encodeURIComponent(query.trim());
    if (settings.searchEngine === 'duckduckgo') return `https://duckduckgo.com/?q=${encoded}`;
    if (settings.searchEngine === 'wikipedia') {
      return `https://es.wikipedia.org/wiki/Special:Search?search=${encoded}`;
    }
    return `https://www.google.com/search?q=${encoded}`;
  };

  const applyContextHighlight = (color: HighlightColor) => {
    if (!activeBook) return;
    const now = new Date().toISOString();
    const quote = contextMenu.quote.trim();
    const cfi = contextMenu.cfi.trim();
    const hasCfi = cfi.startsWith('epubcfi(') && cfi.includes(',');
    const hasOffset =
      typeof contextMenu.offsetStart === 'number' && typeof contextMenu.offsetEnd === 'number';
    if (!hasCfi && !hasOffset) {
      readerStageRef.current?.clearSelection();
      setContextMenu((m) => ({ ...m, open: false }));
      return;
    }
    const sectionIndex = contextMenu.sectionIndex ?? activeBook.chapterIndex ?? 0;
    const ann: AnnotationRecord = {
      id: `ann-${Date.now()}`,
      bookHash: activeBook.bookHash,
      chapterIndex: sectionIndex,
      cfi,
      quote: quote || `Selección (Cap. ${sectionIndex + 1})`,
      note: '',
      color,
      kind: 'highlight',
      createdAt: now,
      updatedAt: now,
      offsetStart: contextMenu.offsetStart,
      offsetEnd: contextMenu.offsetEnd,
    };
    setAnnotations((prev) => [ann, ...prev]);
    void readerStageRef.current?.addAnnotation({
      value: cfi,
      annotationId: ann.id,
      color,
      note: '',
      offsetStart: contextMenu.offsetStart,
      offsetEnd: contextMenu.offsetEnd,
      chapterIndex: ann.chapterIndex,
    });
    readerStageRef.current?.clearSelection();
    setContextMenu((m) => ({ ...m, open: false }));
  };

  async function importEpubEntries(
    entries: Array<{ name: string; getData: () => Promise<ArrayBuffer> }>,
    options?: { skipExisting?: boolean }
  ) {
    if (!entries.length) return { imported: 0, failed: 0, skipped: 0, filled: 0 };
    const nextBooks = [...booksRef.current];
    const nextCovers = { ...coversRef.current };
    const localEpubHashes = new Set(await listLocalEpubHashes().catch(() => []));
    const localCoverHashes = new Set(await listLocalCoverHashes().catch(() => []));
    let imported = 0;
    let failed = 0;
    let skipped = 0;
    let filled = 0;

    setImportProgress({
      active: true,
      current: 0,
      total: entries.length,
      pct: 5,
      label: entries[0]?.name ?? 'EPUB',
    });

    try {
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i]!;
        const basePct = (i / entries.length) * 100;
        const stepSpan = 100 / entries.length;
        setImportProgress({
          active: true,
          current: i + 1,
          total: entries.length,
          pct: Math.round(basePct + stepSpan * 0.15),
          label: `${entry.name} - leyendo archivo`,
        });

        try {
          const buffer = await entry.getData();
          const bookHash = await computeSha256Hex(buffer);

          const existingByHash = nextBooks.find((b) => b.bookHash === bookHash);
          const hasBinary = localEpubHashes.has(bookHash);
          const hasCover = localCoverHashes.has(bookHash) || bookHash in nextCovers;
          if (existingByHash?.deletedAt && options?.skipExisting) {
            // Eliminado por el usuario: la carpeta automática no lo resucita.
            skipped += 1;
            continue;
          }
          if (existingByHash && !existingByHash.deletedAt) {
            if (hasBinary && (options?.skipExisting || hasCover)) {
              // Completo en este dispositivo: no volver a guardar ni parsear.
              skipped += 1;
              continue;
            }
            if (hasBinary && !hasCover) {
              // Binario sí, portada no: extraer solo la portada sin tocar
              // el registro (progreso y metadatos sincronizados se conservan).
              try {
                const { makeBook: makeBookForCover } = await import('./foliate-js/view.js');
                const coverFile = new File([buffer], entry.name, {
                  type: 'application/epub+zip',
                });
                const foliateCoverBook = await withTimeout(makeBookForCover(coverFile), 30000, null);
                const coverBlob = await foliateCoverBook?.getCover?.().catch(() => undefined);
                foliateCoverBook?.destroy?.();
                if (coverBlob instanceof Blob && coverBlob.size > 0) {
                  const coverDataUrl = await new Promise<string>((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onloadend = () => resolve(reader.result as string);
                    reader.onerror = reject;
                    reader.readAsDataURL(coverBlob);
                  });
                  await saveCoverImage(bookHash, coverDataUrl).catch(() => undefined);
                  nextCovers[bookHash] = coverDataUrl;
                  localCoverHashes.add(bookHash);
                  loadedCoverHashesRef.current.add(bookHash);
                  filled += 1;
                } else {
                  skipped += 1;
                }
              } catch {
                skipped += 1;
              }
              continue;
            }
            // Sin binario local (registro llegado por sincronización): sigue
            // el flujo completo de abajo, que guarda binario/portada y
            // conserva progreso y metadatos del registro existente.
          }

          setImportProgress({
            active: true,
            current: i + 1,
            total: entries.length,
            pct: Math.round(basePct + stepSpan * 0.45),
            label: `${entry.name} - guardando en IndexedDB`,
          });
          await saveEpubBinary(bookHash, buffer);
          localEpubHashes.add(bookHash);

          setImportProgress({
            active: true,
            current: i + 1,
            total: entries.length,
            pct: Math.round(basePct + stepSpan * 0.75),
            label: `${entry.name} - extrayendo metadatos y portada`,
          });
          const { makeBook } = await import('./foliate-js/view.js');
          const file = new File([buffer], entry.name, { type: 'application/epub+zip' });
          const foliateBook = await withTimeout(makeBook(file), 30000, null);
          let title = entry.name.replace(/\.epub$/i, '');
          let author = 'Autor desconocido';
          let description = '';
          let subjects: string[] = [];
          let coverDataUrl: string | undefined;

          // metadatos extraídos abajo con pickMetadataText/pickMetadataList

          if (foliateBook) {
            const meta = foliateBook.metadata as Record<string, unknown> | undefined;
            const metaTitle = pickMetadataText(meta?.title) || pickMetadataText(meta?.subtitle);
            if (metaTitle) title = metaTitle;

            const metaAuthor =
              pickMetadataList(meta?.author) ||
              pickMetadataList(meta?.creator) ||
              pickMetadataList(meta?.authors) ||
              pickMetadataList(meta?.contributor);
            if (metaAuthor) author = metaAuthor;

            const metaDescription = stripHtmlToText(pickMetadataText(meta?.description));
            if (metaDescription) description = metaDescription;

            const rawSubjects = Array.isArray(meta?.subject)
              ? meta.subject
              : meta?.subject
                ? [meta.subject]
                : [];
            subjects = rawSubjects
              .map((item) => pickMetadataText(item))
              .map((s) => s.trim())
              .filter(Boolean)
              .filter((s, i, arr) => arr.indexOf(s) === i);

            try {
              const coverBlob = await foliateBook.getCover?.();
              if (coverBlob instanceof Blob && coverBlob.size > 0) {
                coverDataUrl = await new Promise<string>((resolve, reject) => {
                  const reader = new FileReader();
                  reader.onloadend = () => resolve(reader.result as string);
                  reader.onerror = reject;
                  reader.readAsDataURL(coverBlob);
                });
              }
            } catch {
              // Si falla la extracción de portada se continúa con portada generativa
            }

            foliateBook.destroy?.();
          }

          if (coverDataUrl) {
            await saveCoverImage(bookHash, coverDataUrl).catch(() => undefined);
            nextCovers[bookHash] = coverDataUrl;
            localCoverHashes.add(bookHash);
            loadedCoverHashesRef.current.add(bookHash);
          }
          const existsIdx = nextBooks.findIndex((b) => b.bookHash === bookHash);
          const now = new Date().toISOString();
          const existing = existsIdx >= 0 ? nextBooks[existsIdx]! : undefined;
          const record: BookRecord = {
            id: existing ? existing.id : bookHash.slice(0, 16),
            bookHash,
            // Si el registro ya existía (p. ej. llegó por sincronización sin
            // binario), se conservan título/autor ya guardados; el archivo
            // solo aporta el binario y la portada que faltaban.
            title: existing?.title?.trim() ? existing.title : title,
            author: existing?.author?.trim() ? existing.author : author,
            description: existing?.description?.trim() ? stripHtmlToText(existing.description) : description || undefined,
            subjects:
              existing?.subjects && existing.subjects.length > 0
                ? existing.subjects
                : subjects.length > 0
                  ? subjects
                  : undefined,
            shelves: existing ? existing.shelves : [],
            favorite: existing ? existing.favorite : false,
            progress: existing ? existing.progress : 0,
            chapterIndex: existing ? existing.chapterIndex : 0,
            locatorCfi: existing ? existing.locatorCfi : '',
            completed: existing ? existing.completed : false,
            addedAt: existing ? existing.addedAt ?? existing.updatedAt : now,
            lastOpenedAt: existing ? existing.lastOpenedAt : undefined,
            updatedAt: now,
            deletedAt: undefined,
          };
          if (existsIdx >= 0) nextBooks[existsIdx] = record;
          else nextBooks.unshift(record);
          imported += 1;
        } catch (err) {
          failed += 1;
          pushToast(
            `No se pudo importar "${entry.name}": ${err instanceof Error ? err.message : 'archivo no válido'}`,
            'error'
          );
        }
      }
      setCovers(nextCovers);
      setBooks(nextBooks);
      return { imported, failed, skipped, filled };
    } finally {
      setImportProgress({ active: false, current: 0, total: 0, pct: 0, label: '' });
    }
  };

  const handleImportFiles = async (fileList: FileList | null) => {
    if (!fileList?.length) return;
    const files = Array.from(fileList);
    const result = await importEpubEntries(
      files.map((file) => ({ name: file.name, getData: () => file.arrayBuffer() }))
    );
    if (result.skipped > 0 && result.imported === 0 && result.filled === 0) {
      pushToast(
        result.skipped === 1
          ? 'Ese EPUB ya estaba en tu biblioteca.'
          : `${result.skipped} EPUBs ya estaban en tu biblioteca.`,
        'info'
      );
    }
  };

  const removeBook = async (book: BookRecord) => {
    if (settings.confirmDeleteBook && !window.confirm(`¿Eliminar "${book.title}"?`)) return;
    const now = new Date().toISOString();
    setBooks((prev) =>
      prev.map((b) => (b.id === book.id ? { ...b, deletedAt: now, updatedAt: now } : b))
    );
    setSelectedBookIds((prev) => prev.filter((id) => id !== book.id));
    if (activeBookId === book.id) closeReader();
    if (!book.bookHash.startsWith('demo-')) {
      await deleteEpubBinary(book.bookHash).catch(() => undefined);
      await deleteCoverImage(book.bookHash).catch(() => undefined);
    }
    setCovers((prev) => {
      const next = { ...prev };
      delete next[book.bookHash];
      loadedCoverHashesRef.current.delete(book.bookHash);
      return next;
    });
  };

  const toggleFavorite = (book: BookRecord) => {
    const now = new Date().toISOString();
    setBooks((prev) =>
      prev.map((b) => (b.id === book.id ? { ...b, favorite: !b.favorite, updatedAt: now } : b))
    );
  };

  const toggleCompleted = (book: BookRecord) => {
    const now = new Date().toISOString();
    setBooks((prev) =>
      prev.map((b) => {
        if (b.id !== book.id) return b;
        const nextCompleted = !b.completed;
        return {
          ...b,
          completed: nextCompleted,
          progress: nextCompleted && b.progress < 100 ? 100 : b.progress,
          updatedAt: now,
        };
      })
    );
  };

  const toggleBookShelf = (book: BookRecord, shelf: string) => {
    const now = new Date().toISOString();
    const exists = book.shelves.includes(shelf);
    const nextShelves = exists
      ? book.shelves.filter((s) => s !== shelf)
      : [...book.shelves, shelf];
    setBooks((prev) =>
      prev.map((b) => (b.id === book.id ? { ...b, shelves: nextShelves, updatedAt: now } : b))
    );
  };

  const togglePinned = (book: BookRecord) => {
    const now = new Date().toISOString();
    setBooks((prev) =>
      prev.map((b) => (b.id === book.id ? { ...b, pinned: !b.pinned, updatedAt: now } : b))
    );
  };

  const syncBookNow = async (book: BookRecord) => {
    if (!syncLinked) {
      pushToast(
        `Vincula un archivo de sincronización en Configuración › Sincronización para sincronizar "${book.title}".`,
        'info',
        {
          label: 'Ir a sincronización',
          onClick: handleGoToSyncSettings,
        }
      );
      return;
    }
    await handleSyncNow();
  };

  const openEditModal = (book: BookRecord) => {
    setEditingBook(book);
    setEditTitle(book.title);
    setEditAuthor(book.author);
    setEditShelves(book.shelves);
    setEditShelvesText('');
    setEditCompleted(Boolean(book.completed));
  };

  const saveEditModal = () => {
    if (!editingBook) return;
    const now = new Date().toISOString();
    const extraShelves = editShelvesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const finalShelves = Array.from(new Set([...editShelves, ...extraShelves]));
    setBooks((prev) =>
      prev.map((b) =>
        b.id === editingBook.id
          ? {
              ...b,
              title: editTitle.trim() || b.title,
              author: editAuthor.trim() || b.author,
              shelves: finalShelves,
              completed: editCompleted,
              progress: editCompleted && b.progress < 100 ? 100 : b.progress,
              updatedAt: now,
            }
          : b
      )
    );
    if (extraShelves.length) {
      upsertShelves(extraShelves, now);
    }
    setEditingBook(null);
  };

  const saveCustomTheme = () => {
    const name = customThemeDraft.name.trim();
    if (!name) return;
    const now = new Date().toISOString();
    const id = (customThemeDraft.id || `custom-${Date.now()}`) as ThemeId;
    const theme: CustomTheme = { ...customThemeDraft, id, name, updatedAt: now };
    delete theme.deletedAt;
    setCustomThemes((prev) => {
      const idx = prev.findIndex((t) => t.id === id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = theme;
        return copy;
      }
      return [...prev, theme];
    });
    updateLibraryTheme(id);
    setShowCustomThemeModal(false);
  };

  const deleteCustomTheme = (id: string) => {
    const now = new Date().toISOString();
    setCustomThemes((prev) =>
      prev.map((t) => (t.id === id ? { ...t, updatedAt: now, deletedAt: now } : t))
    );
    if (libraryTheme === id) updateLibraryTheme('aquila-obsidian');
    if (readerTheme === id) updateReaderTheme('aquila-obsidian');
  };

  const exportBackup = () => {
    try {
      const now = new Date().toISOString();
      const blob = new Blob(
        [
          JSON.stringify(
            {
              version: 3,
              deviceId,
              exportedAt: now,
              settings,
              coverSize,
              libraryTheme,
              readerTheme,
              readerFollowLibrary,
              themePrefs: {
                libraryTheme,
                readerTheme,
                readerFollowLibrary,
                updatedAt: themePrefsUpdatedAt,
              },
              customThemes,
              shelves: shelfRecords,
              customShelves,
              books,
              annotations,
            },
            null,
            2
          ),
        ],
        { type: 'application/json' }
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `aquila-crreader-backup-${now.slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      pushToast(
        `No se pudo exportar el respaldo: ${
          err instanceof Error ? err.message : 'error desconocido'
        }`,
        'error'
      );
    }
  };

  const downloadBookEpub = async (book: BookRecord) => {
    try {
      const bin = await getEpubBinary(book.bookHash);
      if (!bin) {
        pushToast(
          `El archivo EPUB de "${book.title}" no está descargado en este dispositivo.`,
          'error',
          { label: 'Subir archivo', onClick: () => uploadBookFile(book) }
        );
        return;
      }
      const blob = new Blob([bin], { type: 'application/epub+zip' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${book.title.replace(/[/\\?%*:|"<>]/g, '_')}.epub`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      pushToast(
        `No se pudo exportar "${book.title}": ${
          err instanceof Error ? err.message : 'error desconocido'
        }`,
        'error'
      );
    }
  };

  const saveNote = () => {
    if (!activeBook || (!quoteDraft.trim() && !noteDraft.trim())) return;
    const now = new Date().toISOString();
    const cfi = noteTargetCfi.trim();
    const chapterIndex =
      noteTargetSectionIndex ??
      activeLocationRef.current?.chapterIndex ??
      activeBook.chapterIndex ??
      0;
    const ann: AnnotationRecord = {
      id: `ann-${Date.now()}`,
      bookHash: activeBook.bookHash,
      chapterIndex,
      cfi,
      quote: quoteDraft.trim() || `Sección ${chapterIndex + 1}`,
      note: noteDraft.trim(),
      color: noteColor,
      kind: 'note',
      createdAt: now,
      updatedAt: now,
      offsetStart: noteTargetOffsetStart,
      offsetEnd: noteTargetOffsetEnd,
    };
    setAnnotations((prev) => [ann, ...prev]);
    if ((cfi.startsWith('epubcfi(') && cfi.includes(',')) || typeof noteTargetOffsetStart === 'number') {
      void readerStageRef.current?.addAnnotation({
        value: cfi,
        annotationId: ann.id,
        color: noteColor,
        note: ann.note,
        offsetStart: noteTargetOffsetStart,
        offsetEnd: noteTargetOffsetEnd,
        chapterIndex,
      });
    }
    setQuoteDraft('');
    setNoteDraft('');
    setNoteTargetCfi('');
    setNoteTargetOffsetStart(undefined);
    setNoteTargetOffsetEnd(undefined);
    setNoteTargetSectionIndex(undefined);
  };

  const selectNav = (key: NavKey) => {
    if (key === 'favorites') {
      setFavoritesOnly(true);
      setCompletedOnly(false);
      setTab('all');
    } else {
      setFavoritesOnly(false);
      setCompletedOnly(false);
      setTab(key);
      if (key === 'shelves') {
        setShelvesExpanded(true);
      }
    }
    setRailExpanded(false);
    setSelectedBookIds([]);
  };

  const headerTitle =
    tab === 'home'
      ? 'Lecturas recientes'
      : tab === 'shelves'
        ? selectedShelf === 'Todas'
          ? 'Estanterías'
          : `Estantería · ${selectedShelf}`
        : tab === 'completed'
          ? `Completados (${completedBooks.length})`
          : tab === 'settings'
            ? 'Configuración'
            : favoritesOnly
              ? 'Libros favoritos'
              : completedOnly
                ? 'Libros completados'
                : 'Todos los libros';

  const readerCustom = readerThemeOption.custom;
  const libraryContextBook = libraryContextMenu.open
    ? activeBooks.find((b) => b.id === libraryContextMenu.bookId) ?? null
    : null;

  const toggleFavoritesFilter = () => {
    setFavoritesOnly((v) => !v);
    setCompletedOnly(false);
  };

  const toggleCompletedFilter = () => {
    setCompletedOnly((v) => !v);
    setFavoritesOnly(false);
  };

  const renderMobileLibraryFilters = (showShelfSelector = false) => (
    <div className="mb-4 space-y-3 md:hidden">
      {showShelfSelector && (
        <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          <button
            type="button"
            onClick={() => setSelectedShelf('Todas')}
            className={`min-h-11 shrink-0 rounded-full border px-4 py-2.5 text-sm font-medium transition active:bg-white/15 ${
              selectedShelf === 'Todas'
                ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                : 'border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Todas
          </button>
          {allShelves.map((shelf) => (
            <button
              key={shelf}
              type="button"
              onClick={() => setSelectedShelf(shelf)}
              className={`min-h-11 shrink-0 rounded-full border px-4 py-2.5 text-sm font-medium transition active:bg-white/15 ${
                selectedShelf === shelf
                  ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                  : 'border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {shelf}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={toggleFavoritesFilter}
          className={`min-h-11 rounded-full border px-4 py-2.5 text-sm font-medium transition active:bg-white/15 ${
            favoritesOnly
              ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
              : 'border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          ♥ Favoritos
        </button>
        <button
          type="button"
          onClick={toggleCompletedFilter}
          className={`min-h-11 rounded-full border px-4 py-2.5 text-sm font-medium transition active:bg-white/15 ${
            completedOnly
              ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
              : 'border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          ✓ Completados
        </button>
        {(favoritesOnly || completedOnly) && (
          <button
            type="button"
            onClick={() => {
              setFavoritesOnly(false);
              setCompletedOnly(false);
            }}
            className="rounded-full px-2.5 py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            Limpiar filtros
          </button>
        )}
      </div>
    </div>
  );

  const renderGrid = (list: BookRecord[]) => (
    <BookGrid
      books={list}
      covers={covers}
      coverSize={effectiveCoverSize}
      selectionMode={selectionMode}
      selectedBookIds={selectedBookIds}
      onToggleSelection={toggleBookSelection}
      onEnableSelectionMode={() => setSelectionMode(true)}
      onOpenBook={(book) => void openBook(book)}
      onContextMenu={openLibraryContextMenu}
      onBookMenuOpen={handleOpenBookMenu}
    />
  );

  return (
    <div className="app-shell flex h-[100dvh] flex-col overflow-hidden bg-transparent text-[var(--text-primary)]">
      <style>{`.no-scrollbar{-ms-overflow-style:none;scrollbar-width:none}.no-scrollbar::-webkit-scrollbar{display:none}`}</style>
      <input
        ref={fileInputRef}
        type="file"
        accept=".epub,application/epub+zip"
        multiple
        className="hidden"
        onChange={async (e) => {
          await handleImportFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={backupInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          try {
            const d = parseBackupPayload(await f.text());
            if (!d) {
              pushToast('El archivo de respaldo no es válido o está dañado.', 'error');
              return;
            }
            const merged = mergeBackupState(
              { books, annotations, customThemes, shelves: shelfRecords },
              d
            );
            setBooks(merged.books);
            setAnnotations(merged.annotations);
            setCustomThemes(merged.customThemes);
            setShelfRecords(merged.shelves);
            if (d.themePrefs) {
              const nextThemePrefs = mergeThemePrefs(
                {
                  libraryTheme,
                  readerTheme,
                  readerFollowLibrary,
                  updatedAt: themePrefsUpdatedAt,
                },
                d.themePrefs
              );
              setLibraryTheme(nextThemePrefs.libraryTheme);
              setReaderTheme(nextThemePrefs.readerTheme);
              setReaderFollowLibrary(nextThemePrefs.readerFollowLibrary);
              setThemePrefsUpdatedAt(nextThemePrefs.updatedAt);
            }
            if (d.settings) setSettings((s) => ({ ...s, ...d.settings }));
            if (d.coverSize && d.coverSize in COVER_GRID_CLASS) {
              setCoverSize(d.coverSize as CoverSize);
            }
            pushToast('Respaldo restaurado y fusionado con tu biblioteca.', 'success');
          } catch (err) {
            pushToast(
              `No se pudo restaurar el respaldo: ${
                err instanceof Error ? err.message : 'archivo no válido'
              }`,
              'error'
            );
          }
          e.target.value = '';
        }}
      />

      {!focusMode && (
        <AppHeader
          activeBook={activeBook}
          headerTitle={headerTitle}
          showSearchPopover={showSearchPopover}
          showDesignPopover={showDesignPopover}
          showDrawer={showDrawer}
          searchOpen={searchOpen}
          searchQuery={searchQuery}
          selectionMode={selectionMode}
          selectedCount={selectedBookIds.length}
          coverSize={coverSize}
          sortBy={sortBy}
          sortDirection={sortDirection}
          syncing={syncing}
          syncLinked={syncLinked}
          epubFolderLinked={epubFolderLinked}
          scanningEpubFolder={epubFolderScanning}
          showSyncMenu={showSyncMenu}
          showMoreMenu={showMoreMenu}
          isAndroid={isAndroid}
          searchBtnRef={searchBtnRef}
          designBtnRef={designBtnRef}
          drawerBtnRef={drawerBtnRef}
          syncBtnRef={syncBtnRef}
          syncMenuRef={syncMenuRef}
          moreBtnRef={moreBtnRef}
          moreMenuRef={moreMenuRef}
          onCloseReader={closeReader}
          onToggleRail={() => setRailExpanded((v) => !v)}
          onToggleReaderSearch={toggleReaderSearch}
          onToggleDesignPopover={() => {
            setShowDesignPopover((v) => !v);
            clearReaderSearch();
            setShowDrawer(false);
            setContextMenu((m) => ({ ...m, open: false }));
          }}
          onToggleDrawer={() => {
            setDrawerTab('toc');
            setShowDrawer((v) => !v);
            setShowDesignPopover(false);
            clearReaderSearch();
            setContextMenu((m) => ({ ...m, open: false }));
          }}
          onToggleFocusMode={() => {
            closeReaderMenus();
            setFocusMode((v) => !v);
          }}
          onToggleLibrarySearch={() => setSearchOpen((v) => !v)}
          onSearchQueryChange={setSearchQuery}
          onToggleSelectionMode={() => {
            setSelectionMode((v) => {
              const next = !v;
              if (!next) setSelectedBookIds([]);
              return next;
            });
          }}
          onCoverSizeChange={setCoverSize}
          onSortByChange={handleSortByChange}
          onSortDirectionToggle={toggleSortDirection}
          onImportClick={() => fileInputRef.current?.click()}
          onToggleSyncMenu={() => setShowSyncMenu((v) => !v)}
          onSyncLink={() => void handleSyncLink(false)}
          onSyncCreate={() => void handleSyncLink(true)}
          onSyncUnlink={() => void handleSyncUnlink()}
          onSyncNow={() => void handleSyncNow()}
          onScanEpubFolder={() => void scanEpubFolder({ silent: false })}
          onGoToSyncSettings={handleGoToSyncSettings}
          onToggleMoreMenu={() => setShowMoreMenu((v) => !v)}
        />
      )}

      {importProgress.active && !focusMode && (
        <div className="shrink-0 border-b border-[var(--border)] bg-[var(--bg-surface)] px-4 py-2 text-xs">
          <div className="mb-1 flex items-center justify-between gap-3">
            <span className="truncate text-[var(--text-muted)]">
              Importando ({importProgress.current}/{importProgress.total}): {importProgress.label}
            </span>
            <span className="font-semibold text-[var(--accent)]">{importProgress.pct}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full bg-[var(--accent)] transition-all duration-150"
              style={{ width: `${importProgress.pct}%` }}
            />
          </div>
        </div>
      )}

      <CustomThemeModal
        open={showCustomThemeModal}
        draft={customThemeDraft}
        onChangeDraft={setCustomThemeDraft}
        onClose={() => setShowCustomThemeModal(false)}
        onSave={saveCustomTheme}
      />

      <EditBookModal
        book={editingBook}
        title={editTitle}
        author={editAuthor}
        shelves={editShelves}
        shelvesText={editShelvesText}
        completed={editCompleted}
        allShelves={allShelves}
        onTitleChange={setEditTitle}
        onAuthorChange={setEditAuthor}
        onShelvesChange={setEditShelves}
        onShelvesTextChange={setEditShelvesText}
        onCompletedChange={setEditCompleted}
        onClose={() => setEditingBook(null)}
        onSave={saveEditModal}
      />

      <BookInfoModal book={infoBook} onClose={() => setInfoBook(null)} />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {!focusMode && !activeBook && (
          <LibrarySidebar
            railExpanded={railExpanded}
            shelvesExpanded={shelvesExpanded}
            tab={tab}
            favoritesOnly={favoritesOnly}
            selectedShelf={selectedShelf}
            allShelves={allShelves}
            activeBooks={activeBooks}
            completedCount={completedBooks.length}
            hideCompletedBooks={settings.hideCompletedBooks}
            newShelfName={newShelfName}
            onToggleShelvesExpanded={() => setShelvesExpanded((v) => !v)}
            onSelectNav={selectNav}
            onSelectShelf={(shelf) => {
              setFavoritesOnly(false);
              setCompletedOnly(false);
              setTab('shelves');
              setSelectedShelf(shelf);
              setRailExpanded(false);
            }}
            onDeleteShelf={deleteShelf}
            onNewShelfNameChange={setNewShelfName}
            onCreateShelf={createShelf}
            onSelectCompleted={() => {
              setFavoritesOnly(false);
              setCompletedOnly(false);
              setTab('completed');
              setSelectedBookIds([]);
              setRailExpanded(false);
            }}
            onSelectSettings={() => {
              setTab('settings');
              setRailExpanded(false);
            }}
          />
        )}

        <div
          className={`no-scrollbar relative flex min-h-0 min-w-0 flex-1 flex-col ${
            activeBook ? 'overflow-hidden' : 'overflow-y-auto px-[10px] pt-[20px] pb-20 md:px-[10px] md:pb-12'
          }`}
        >
          {activeBook ? (
            <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-transparent">
              <ReaderContextMenu
                open={contextMenu.open}
                x={contextMenu.x}
                y={contextMenu.y}
                quote={contextMenu.quote}
                searchEngine={settings.searchEngine}
                allowCopy={typography.allowCopy}
                menuRef={contextMenuRef}
                onClose={() => setContextMenu((m) => ({ ...m, open: false }))}
                onHighlight={applyContextHighlight}
                onAddNote={() => {
                  setQuoteDraft(contextMenu.quote);
                  setNoteTargetCfi(contextMenu.cfi);
                  setNoteTargetOffsetStart(contextMenu.offsetStart);
                  setNoteTargetOffsetEnd(contextMenu.offsetEnd);
                  setNoteTargetSectionIndex(contextMenu.sectionIndex);
                  setDrawerTab('notes');
                  setShowDrawer(true);
                  setContextMenu((m) => ({ ...m, open: false }));
                }}
                onWebSearch={() => {
                  if (!contextMenu.quote) return;
                  window.open(buildWebSearchUrl(contextMenu.quote), '_blank', 'noopener,noreferrer');
                  setContextMenu((m) => ({ ...m, open: false }));
                }}
                onCopy={() => {
                  if (!contextMenu.quote || !typography.allowCopy) return;
                  void copyTextToClipboard(contextMenu.quote);
                  setContextMenu((m) => ({ ...m, open: false }));
                }}
              />

              <ReaderDesignPopover
                open={showDesignPopover && (!focusMode || mobileReaderUiVisible)}
                typography={typography}
                themeOptions={themeOptions}
                readerThemeId={readerThemeOption.id}
                panelRef={designPanelRef}
                onClose={() => setShowDesignPopover(false)}
                onTypographyChange={setTypography}
                onSelectReaderTheme={(id) => {
                  updateReaderFollowLibrary(false);
                  updateReaderTheme(id);
                }}
              />

              <ReaderSearchPopover
                open={showSearchPopover && (!focusMode || mobileReaderUiVisible)}
                query={readerSearch}
                searching={readerSearching}
                hits={searchHits}
                panelRef={searchPanelRef}
                onClose={clearReaderSearch}
                onQueryChange={handleReaderSearchChange}
                onSelectHit={async (h) => {
                  const targetCfi = h.cfi;
                  const targetSection = h.sectionIndex;
                  clearReaderSearch();
                  if (targetCfi) {
                    await readerStageRef.current?.goTo(targetCfi);
                  } else if (typeof targetSection === 'number') {
                    await readerStageRef.current?.goTo(targetSection);
                  }
                }}
              />

              <ReaderDrawer
                open={showDrawer && (!focusMode || mobileReaderUiVisible)}
                drawerTab={drawerTab}
                namedChaptersToc={namedChaptersToc}
                annotations={activeAnnotations}
                quoteDraft={quoteDraft}
                noteDraft={noteDraft}
                noteColor={noteColor}
                drawerRef={drawerAsideRef}
                onClose={() => setShowDrawer(false)}
                onTabChange={(k) => {
                  setDrawerTab(k);
                  if (k === 'notes') {
                    setNoteTargetCfi('');
                    setNoteTargetOffsetStart(undefined);
                    setNoteTargetOffsetEnd(undefined);
                    setNoteTargetSectionIndex(undefined);
                    setQuoteDraft('');
                    setNoteDraft('');
                  }
                }}
                onNavigateToc={async (href) => {
                  await readerStageRef.current?.goTo(href);
                  setShowDrawer(false);
                }}
                onQuoteDraftChange={setQuoteDraft}
                onNoteDraftChange={setNoteDraft}
                onNoteColorChange={setNoteColor}
                onSaveNote={saveNote}
                onJumpToAnnotation={async (a) => {
                  await readerStageRef.current?.goTo(a.cfi || a.chapterIndex);
                  setShowDrawer(false);
                }}
                onDeleteAnnotation={(a) => {
                  const now = new Date().toISOString();
                  setAnnotations((prev) =>
                    prev.map((x) =>
                      x.id === a.id ? { ...x, deletedAt: now, updatedAt: now } : x
                    )
                  );
                  void readerStageRef.current?.removeAnnotation(a.cfi || '', a.id);
                }}
              />

              {isMobile && focusMode && (
                <div
                  className={`pointer-events-none absolute inset-x-0 top-0 z-40 transition-all duration-200 ease-out ${
                    mobileReaderUiVisible ? 'translate-y-0 opacity-100' : '-translate-y-full opacity-0'
                  }`}
                >
                  <div
                    role="toolbar"
                    aria-label="Controles del lector"
                    className={`flex w-full items-center justify-between gap-1 border-b border-[var(--border)]/80 bg-[color-mix(in_srgb,var(--bg-surface)_94%,transparent)] px-3 pb-2 pt-[calc(env(safe-area-inset-top,0px)+0.5rem)] shadow-lg backdrop-blur-md ${
                      mobileReaderUiVisible ? 'pointer-events-auto' : 'pointer-events-none'
                    }`}
                  >
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={toggleReaderSearch}
                        aria-label="Buscar en el libro"
                        title="Buscar en el libro"
                        className={`flex h-11 w-11 items-center justify-center rounded-full transition hover:bg-white/10 active:bg-white/15 ${
                          showSearchPopover ? 'bg-[var(--accent)]/20 text-[var(--accent)]' : ''
                        }`}
                      >
                        <SimpleIcon name="search" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowDesignPopover((v) => !v);
                          clearReaderSearch();
                          setShowDrawer(false);
                          setContextMenu((m) => ({ ...m, open: false }));
                        }}
                        aria-label="Diseño del lector"
                        title="Diseño del lector"
                        className={`flex h-11 w-11 items-center justify-center rounded-full transition hover:bg-white/10 active:bg-white/15 ${
                          showDesignPopover ? 'bg-[var(--accent)]/20 text-[var(--accent)]' : ''
                        }`}
                      >
                        <SimpleIcon name="Aa" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDrawerTab('toc');
                          setShowDrawer((v) => !v);
                          setShowDesignPopover(false);
                          clearReaderSearch();
                          setContextMenu((m) => ({ ...m, open: false }));
                        }}
                        aria-label="Índice y notas"
                        title="Índice y notas"
                        className={`flex h-11 w-11 items-center justify-center rounded-full transition hover:bg-white/10 active:bg-white/15 ${
                          showDrawer ? 'bg-[var(--accent)]/20 text-[var(--accent)]' : ''
                        }`}
                      >
                        <SimpleIcon name="toc" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMobileReaderUiVisible(false)}
                      aria-label="Ocultar controles"
                      title="Ocultar controles"
                      className="flex h-11 w-11 items-center justify-center rounded-full transition hover:bg-white/10 active:bg-white/15"
                    >
                      <SimpleIcon name="close" />
                    </button>
                  </div>
                </div>
              )}

              {loadingEpub ? (
                <div className="p-8 text-base text-[var(--text-muted)]">Abriendo libro...</div>
              ) : readerError ? (
                <div
                  role="alert"
                  className="m-6 rounded-xl border border-rose-500/50 bg-[var(--bg-card)] p-6 text-sm"
                >
                  <p className="font-semibold">No se pudo abrir el libro</p>
                  <p className="mt-1 text-[var(--text-muted)]">{readerError}</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => uploadBookFile(activeBook)}
                      className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-black"
                    >
                      Subir archivo EPUB
                    </button>
                    <button
                      type="button"
                      onClick={closeReader}
                      className="rounded-lg border border-[var(--border)] px-4 py-2 text-xs"
                    >
                      Volver a la biblioteca
                    </button>
                  </div>
                </div>
              ) : !activeEpubData ? (
                <div className="m-6 rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg-card)] p-6 text-sm">
                  <p className="font-semibold">Libro no descargado en este dispositivo</p>
                  <p className="mt-1 text-[var(--text-muted)]">
                    Tu progreso, notas y estanterías se sincronizan, pero el archivo EPUB se
                    guarda solo en cada dispositivo. Sube el mismo EPUB para leerlo aquí.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => uploadBookFile(activeBook)}
                      className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-black"
                    >
                      Subir archivo EPUB
                    </button>
                    <button
                      type="button"
                      onClick={closeReader}
                      className="rounded-lg border border-[var(--border)] px-4 py-2 text-xs"
                    >
                      Volver a la biblioteca
                    </button>
                  </div>
                </div>
              ) : (
                <Suspense
                  fallback={
                    <div className="p-8 text-base text-[var(--text-muted)]">
                      Cargando lector...
                    </div>
                  }
                >
                  <FoliateReaderStage
                    key={activeBook.id}
                    ref={readerStageRef}
                    epubData={activeEpubData}
                    fileName={`${activeBook.title}.epub`}
                    initialLocation={activeBook.locatorCfi ?? ''}
                    initialChapterIndex={activeBook.chapterIndex ?? 0}
                    initialProgress={activeBook.progress ?? 0}
                    isMobile={isMobile}
                    typography={typography}
                    settings={settings}
                    themeId={readerThemeOption.id}
                    themeBg={readerCustom?.bg ?? 'var(--bg-app)'}
                    themeSurface={readerCustom?.surface ?? 'var(--bg-surface)'}
                    themeFg={readerCustom?.text ?? 'var(--text-primary)'}
                    themeAccent={readerCustom?.accent ?? 'var(--accent)'}
                    themeBorder={readerCustom?.border ?? 'var(--border)'}
                    highlights={activeAnnotations}
                    focusMode={focusMode}
                    hideProgressBar={isAndroid}
                    mobileChromeVisible={isMobile && focusMode && mobileReaderUiVisible}
                    onToggleFocusMode={handleToggleFocusMode}
                    onReady={handleReaderReady}
                    onStagePointerDown={handleStagePointerDown}
                    onReaderDocumentInteract={handleStagePointerDown}
                    onContextMenuRequest={handleReaderContextMenu}
                    onLocationChange={handleReaderLocationChange}
                    onError={(message) => {
                      setReaderError(message);
                      pushToast(message, 'error');
                    }}
                  />
                </Suspense>
              )}
            </div>
          ) : tab === 'settings' ? (
            <SettingsView
              settingsSection={settingsSection}
              settings={settings}
              coverSize={coverSize}
              customThemes={activeCustomThemes}
              themeOptions={themeOptions}
              libraryThemeOption={libraryThemeOption}
              readerThemeOption={readerThemeOption}
              readerFollowLibrary={readerFollowLibrary}
              syncing={syncing}
              onSelectSection={setSettingsSection}
              onUpdateSettings={setSettings}
              onImportClick={() => fileInputRef.current?.click()}
              onCoverSizeChange={setCoverSize}
              onOpenCustomThemeModal={(draft) => {
                setCustomThemeDraft(draft);
                setShowCustomThemeModal(true);
              }}
              onDeleteCustomTheme={deleteCustomTheme}
              onLibraryThemeChange={updateLibraryTheme}
              onReaderThemeChange={updateReaderTheme}
              onReaderFollowLibraryChange={updateReaderFollowLibrary}
              onExportBackup={exportBackup}
              onRestoreBackupClick={() => backupInputRef.current?.click()}
              syncLinked={syncLinked}
              lastSyncAt={lastSyncAt}
              isAndroid={isAndroid}
              epubFolderSupported={epubFolderAdapter.isSupported()}
              epubFolderLinked={epubFolderLinked}
              epubFolderName={epubFolderName}
              epubFolderScanning={epubFolderScanning}
              onSyncLink={() => void handleSyncLink(false)}
              onSyncCreate={() => void handleSyncLink(true)}
              onSyncUnlink={() => void handleSyncUnlink()}
              onSyncNow={() => void handleSyncNow()}
              onPickEpubFolder={() => void handlePickEpubFolder()}
              onUnlinkEpubFolder={() => void handleUnlinkEpubFolder()}
              onScanEpubFolder={() => void scanEpubFolder()}
              onResetApp={handleResetApp}
            />
          ) : tab === 'home' ? (
            <HomeView
              recentBooks={recentBooks}
              favoriteBooks={favoriteBooks}
              recentlyAddedBooks={recentlyAddedBooks}
              covers={covers}
              onOpenBook={(book) => void openBook(book)}
              onContextMenu={openLibraryContextMenu}
              onLongPressBook={handleLongPressBook}
              onImportClick={() => fileInputRef.current?.click()}
              onOpenLibrary={() => {
                setFavoritesOnly(false);
                setCompletedOnly(false);
                setTab('all');
              }}
              onOpenFavorites={() => {
                setFavoritesOnly(true);
                setCompletedOnly(false);
                setTab('all');
              }}
            />
          ) : tab === 'completed' ? (
            <main className="p-6 pb-28 md:pb-6">
              {visibleBooks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border)] p-8 text-center text-sm text-[var(--text-muted)]">
                  <p>Aún no hay libros marcados como completados.</p>
                  <button
                    type="button"
                    onClick={() => setTab('all')}
                    className="mt-3 rounded-lg bg-[var(--accent)] px-4 py-1.5 text-xs font-semibold text-black"
                  >
                    Ver todos los libros
                  </button>
                </div>
              ) : (
                renderGrid(visibleBooks)
              )}
            </main>
          ) : tab === 'shelves' ? (
            <main className="p-6 pb-28 md:pb-6">
              {renderMobileLibraryFilters(true)}
              {selectedShelf === 'Todas' ? (
                <div className="space-y-8">
                  {groupedShelves.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--border)] p-8 text-center text-sm text-[var(--text-muted)]">
                      No hay estanterías ni libros para mostrar.
                    </div>
                  ) : (
                    groupedShelves.map((group) => (
                      <section key={group.name}>
                        <div className="mb-3 flex items-center justify-between border-b border-[var(--border)]/70 pb-2">
                          <h2 className="text-base font-semibold">{group.name}</h2>
                          <span className="text-xs text-[var(--text-muted)]">
                            {group.books.length} libro(s)
                          </span>
                        </div>
                        {group.books.length === 0 ? (
                          <div className="rounded-lg border border-dashed border-[var(--border)]/60 p-4 text-xs text-[var(--text-muted)]">
                            Estantería vacía.
                          </div>
                        ) : (
                          renderGrid(group.books)
                        )}
                      </section>
                    ))
                  )}
                </div>
              ) : (
                renderGrid(visibleBooks)
              )}
            </main>
          ) : (
            <main className="p-6 pb-28 md:pb-6">
              {renderMobileLibraryFilters()}
              {visibleBooks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border)] p-8 text-center text-sm text-[var(--text-muted)]">
                  {activeBooks.length === 0 ? (
                    <>
                      <p>Tu biblioteca está vacía. Importa tus primeros EPUBs para empezar.</p>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="mt-3 rounded-lg bg-[var(--accent)] px-4 py-1.5 text-xs font-semibold text-black"
                      >
                        Importar EPUBs
                      </button>
                    </>
                  ) : (
                    'No hay libros que coincidan con los filtros.'
                  )}
                </div>
              ) : (
                renderGrid(visibleBooks)
              )}
            </main>
          )}
        </div>
      </div>

      {selectionMode && selectedBookIds.length > 0 && !activeBook && (
        <BulkSelectionBar
          selectedCount={selectedBookIds.length}
          allShelves={allShelves}
          bulkShelfName={bulkShelfName}
          tab={tab}
          onSelectAllVisible={() => setSelectedBookIds(visibleBooks.map((b) => b.id))}
          onBulkShelfNameChange={setBulkShelfName}
          onApplyBulkShelf={applyBulkShelf}
          onApplyBulkFavorite={applyBulkFavorite}
          onApplyBulkCompleted={applyBulkCompleted}
          onApplyBulkDelete={() => void applyBulkDelete()}
          onClearSelection={clearSelection}
        />
      )}

      <LibraryContextMenu
        book={libraryContextBook}
        x={libraryContextMenu.x}
        y={libraryContextMenu.y}
        allShelves={allShelves}
        menuRef={libraryContextMenuRef}
        onClose={() => setLibraryContextMenu((m) => ({ ...m, open: false }))}
        onOpenBook={(book) => void openBook(book)}
        onToggleFavorite={toggleFavorite}
        onTogglePinned={togglePinned}
        onToggleCompleted={toggleCompleted}
        onToggleBookShelf={toggleBookShelf}
        onOpenInfo={setInfoBook}
        onOpenEdit={openEditModal}
        onRemoveBook={(book) => void removeBook(book)}
        onSyncBookNow={(book) => void syncBookNow(book)}
        onDownloadBook={(book) => void downloadBookEpub(book)}
      />

      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default App;