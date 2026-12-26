import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { SimpleIcon } from './components/Icons';
import { ToastViewport } from './components/Toast';
import {
  COVER_GRID_CLASS,
  DEFAULT_CUSTOM_THEME_DRAFT,
  LAST_BOOK_KEY,
  NON_CHAPTER_LABELS,
  withTimeout,
  type CoverSize,
  type ReaderDrawerTab,
} from './constants/appConfig';
import type {
  FoliateReaderStageHandle,
  ReaderSearchHit,
  TocEntry,
} from './FoliateReaderStage';
import { useBookImport } from './hooks/useBookImport';
import { useDismissOutside } from './hooks/useDismissOutside';
import { useEpubFolder } from './hooks/useEpubFolder';
import { useLibraryStore } from './hooks/useLibraryStore';
import { useLibraryView } from './hooks/useLibraryView';
import { useSyncController } from './hooks/useSyncController';
import { useThemePreferences } from './hooks/useThemePreferences';
import { useToasts } from './hooks/useToasts';
import {
  deleteCoverImage,
  deleteEpubBinary,
  getEpubBinary,
  mergeBackupState,
  parseBackupPayload,
} from './storage';
import {
  createShelfRecord,
  mergeThemePrefs,
  normalizeShelfId,
} from './sync/syncEngine';
import type {
  AnnotationRecord,
  BookRecord,
  CustomTheme,
  HighlightColor,
  ShelfRecord,
  ThemeId,
} from './types';

const FoliateReaderStage = lazy(() =>
  import('./FoliateReaderStage').then((mod) => ({ default: mod.FoliateReaderStage }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((mod) => ({ default: mod.SettingsView }))
);

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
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

export function App() {
  const isAndroid =
    typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
  const {
    deviceId,
    books,
    setBooks,
    booksRef,
    covers,
    setCovers,
    coversRef,
    loadedCoverHashesRef,
    shelfRecords,
    setShelfRecords,
    customShelves,
    annotations,
    setAnnotations,
    customThemes,
    setCustomThemes,
    settings,
    setSettings,
    coverSize,
    setCoverSize,
    isMobile,
    effectiveCoverSize,
    typography,
    setTypography,
    activeBooks,
  } = useLibraryStore();
  const { toasts, pushToast, dismissToast } = useToasts();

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
  const readerStageRef = useRef<FoliateReaderStageHandle | null>(null);

  const {
    tab,
    setTab,
    settingsSection,
    setSettingsSection,
    selectedShelf,
    setSelectedShelf,
    sortBy,
    sortDirection,
    searchOpen,
    setSearchOpen,
    searchQuery,
    setSearchQuery,
    favoritesOnly,
    setFavoritesOnly,
    completedOnly,
    setCompletedOnly,
    railExpanded,
    setRailExpanded,
    shelvesExpanded,
    setShelvesExpanded,
    selectionMode,
    setSelectionMode,
    selectedBookIds,
    setSelectedBookIds,
    bulkShelfName,
    setBulkShelfName,
    recentBooks,
    favoriteBooks,
    recentlyAddedBooks,
    completedBooks,
    allShelves,
    visibleBooks,
    groupedShelves,
    toggleBookSelection,
    clearSelection,
    toggleFavoritesFilter,
    toggleCompletedFilter,
    handleSortByChange,
    toggleSortDirection,
    selectNav,
    headerTitle,
  } = useLibraryView({
    activeBooks,
    customShelves,
    hideCompletedBooks: settings.hideCompletedBooks,
  });

  const {
    activeCustomThemes,
    libraryTheme,
    setLibraryTheme,
    readerTheme,
    setReaderTheme,
    readerFollowLibrary,
    setReaderFollowLibrary,
    themePrefsUpdatedAt,
    setThemePrefsUpdatedAt,
    updateLibraryTheme,
    updateReaderTheme,
    updateReaderFollowLibrary,
    themeOptions,
    libraryThemeOption,
    readerThemeOption,
  } = useThemePreferences(customThemes, Boolean(activeBookId));

  const {
    importProgress,
    importEpubEntries,
    handleImportFiles,
    uploadBookFile,
  } = useBookImport({
    booksRef,
    coversRef,
    loadedCoverHashesRef,
    setBooks,
    setCovers,
    activeBookId,
    setActiveEpubData,
    setReaderError,
    pushToast,
  });

  const {
    epubFolderSupported,
    epubFolderLinked,
    epubFolderName,
    epubFolderScanning,
    scanEpubFolder,
    handlePickEpubFolder,
    handleUnlinkEpubFolder,
  } = useEpubFolder({ importEpubEntries, pushToast });

  const {
    syncing,
    lastSyncAt,
    syncLinked,
    handleSyncLink,
    handleSyncUnlink,
    handleSyncNow,
    syncAfterClose,
  } = useSyncController({
    deviceId,
    books,
    annotations,
    shelves: shelfRecords,
    setBooks,
    setAnnotations,
    setShelfRecords,
    activeBookId,
    activeLocationRef,
    readerStageRef,
    pushToast,
  });

  const [showCustomThemeModal, setShowCustomThemeModal] = useState(false);
  const [customThemeDraft, setCustomThemeDraft] = useState<CustomTheme>(DEFAULT_CUSTOM_THEME_DRAFT);

  const [showSyncMenu, setShowSyncMenu] = useState(false);
  const syncBtnRef = useRef<HTMLButtonElement | null>(null);
  const syncMenuRef = useRef<HTMLDivElement | null>(null);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const moreBtnRef = useRef<HTMLButtonElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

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

  const didAutoOpenRef = useRef(false);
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
      const sel = window.getSelection?.();
      if (sel && !sel.isCollapsed && sel.toString().trim()) return;
      closeReaderMenus();
      if ((isMobile || focusMode) && centerRatio >= 0.25 && centerRatio <= 0.75) {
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

    if (syncLinked) syncAfterClose(updatedBooks);
  }, [activeBookId, books, closeReaderMenus, setBooks, syncAfterClose, syncLinked]);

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
    [closeReaderMenus, isMobile, pushToast, setBooks, uploadBookFile]
  );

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

  const activeBook = useMemo(
    () => activeBooks.find((b) => b.id === activeBookId) ?? null,
    [activeBooks, activeBookId]
  );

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
  }, [setShelfRecords]);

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
  }, [activeBookId, setBooks]);

  const handleGoToSyncSettings = useCallback(() => {
    setTab('settings');
    setSettingsSection('folders');
  }, [setSettingsSection, setTab]);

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
      indexedDB.deleteDatabase('crreader_crreader_db');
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
    if (libraryTheme === id) updateLibraryTheme('crreader-obsidian');
    if (readerTheme === id) updateReaderTheme('crreader-obsidian');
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
      a.download = `crreader-crreader-backup-${now.slice(0, 10)}.json`;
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

  const readerCustom = readerThemeOption.custom;
  const libraryContextBook = libraryContextMenu.open
    ? activeBooks.find((b) => b.id === libraryContextMenu.bookId) ?? null
    : null;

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
          onScanEpubFolder={() => void (async () => { await scanEpubFolder({ silent: false }); await handleSyncNow(); })()}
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
            activeBook ? 'overflow-hidden' : 'overflow-y-auto pb-20 md:pb-12'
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
                settings={settings}
                themeOptions={themeOptions}
                readerThemeId={readerThemeOption.id}
                panelRef={designPanelRef}
                onClose={() => setShowDesignPopover(false)}
                onTypographyChange={setTypography}
                onSettingsChange={setSettings}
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

              <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden px-[10px] pt-[20px]">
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
            </div>
          ) : tab === 'settings' ? (
            <Suspense
              fallback={
                <div className="p-8 text-base text-[var(--text-muted)]">Cargando configuración...</div>
              }
            >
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
              epubFolderSupported={epubFolderSupported}
              epubFolderLinked={epubFolderLinked}
              epubFolderName={epubFolderName}
              epubFolderScanning={epubFolderScanning}
              onSyncLink={() => void handleSyncLink(false)}
              onSyncCreate={() => void handleSyncLink(true)}
              onSyncUnlink={() => void handleSyncUnlink()}
              onSyncNow={() => void handleSyncNow()}
              onPickEpubFolder={() => void handlePickEpubFolder()}
              onUnlinkEpubFolder={() => void handleUnlinkEpubFolder()}
              onScanEpubFolder={() => void (async () => { await scanEpubFolder(); await handleSyncNow(); })()}
              onResetApp={handleResetApp}
              />
            </Suspense>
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
              <div className="mb-4 flex flex-col gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-3 sm:flex-row sm:items-center">
                <input
                  type="text"
                  value={newShelfName}
                  onChange={(e) => setNewShelfName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') createShelf();
                  }}
                  placeholder="Nueva estantería..."
                  className="min-h-11 min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg-app)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="button"
                  onClick={createShelf}
                  className="min-h-11 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-black"
                >
                  Crear estantería
                </button>
              </div>
              {selectedShelf === 'Todas' ? (
                <div className="space-y-8">
                  {groupedShelves.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--border)] p-8 text-center text-sm text-[var(--text-muted)]">
                      No hay estanterías ni libros para mostrar.
                    </div>
                  ) : (
                    groupedShelves.map((group) => (
                      <section key={group.name}>
                        <div className="mb-3 flex items-center justify-between gap-3 border-b border-[var(--border)]/70 pb-2">
                          <h2 className="text-base font-semibold">{group.name}</h2>
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-[var(--text-muted)]">
                              {group.books.length} libro(s)
                            </span>
                            {group.name !== 'Sin estantería' && (
                              <button
                                type="button"
                                onClick={() => deleteShelf(group.name)}
                                className="min-h-11 rounded-lg border border-[var(--border)] px-3 py-2 text-xs text-[var(--text-muted)] hover:border-red-400/50 hover:text-red-300 md:min-h-0 md:py-1"
                              >
                                Eliminar
                              </button>
                            )}
                          </div>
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
                <section>
                  <div className="mb-3 flex items-center justify-between gap-3 border-b border-[var(--border)]/70 pb-2">
                    <h2 className="text-base font-semibold">{selectedShelf}</h2>
                    <button
                      type="button"
                      onClick={() => deleteShelf(selectedShelf)}
                      className="min-h-11 rounded-lg border border-[var(--border)] px-3 py-2 text-xs text-[var(--text-muted)] hover:border-red-400/50 hover:text-red-300 md:min-h-0 md:py-1"
                    >
                      Eliminar estantería
                    </button>
                  </div>
                  {renderGrid(visibleBooks)}
                </section>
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