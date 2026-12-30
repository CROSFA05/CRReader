import { useEffect, useMemo, useRef, useState } from 'react';
import { normalizeAppearanceMode } from '../appearance';
import {
  COVER_GRID_CLASS,
  DEFAULT_SETTINGS,
  DEFAULT_TYPOGRAPHY,
  SETTINGS_STORAGE_KEY,
  SETTINGS_VERSION,
  type CoverSize,
} from '../constants/appConfig';
import { extractActiveShelfNames } from '../sync/syncEngine';
import {
  getCoverImage,
  getOrCreateDeviceId,
  loadAnnotationsFromStorage,
  loadBooksFromStorage,
  loadCoverSizePreference,
  loadLibraryViewModePreference,
  loadCustomThemesFromStorage,
  loadReaderTypographyFromStorage,
  loadShelfRecordsFromStorage,
  saveAnnotationsToStorage,
  saveBooksToStorage,
  saveCoverSizePreference,
  saveLibraryViewModePreference,
  saveCustomThemesToStorage,
  saveReaderTypographyToStorage,
  saveShelfRecordsToStorage,
} from '../storage';
import type {
  AnnotationRecord,
  CRReaderSettings,
  BookRecord,
  CustomTheme,
  LibraryViewMode,
  ReaderTypography,
  ShelfRecord,
} from '../types';

export function useLibraryStore() {
  const deviceId = useMemo(() => getOrCreateDeviceId(), []);
  const [books, setBooks] = useState<BookRecord[]>(() => loadBooksFromStorage());
  const [covers, setCovers] = useState<Record<string, string>>({});
  const booksRef = useRef<BookRecord[]>(books);
  const coversRef = useRef<Record<string, string>>(covers);
  const loadedCoverHashesRef = useRef<Set<string>>(new Set());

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
  const [settings, setSettings] = useState<CRReaderSettings>(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (!raw) return DEFAULT_SETTINGS;
      const parsed = JSON.parse(raw) as CRReaderSettings & { _v?: number };
      const merged = { ...DEFAULT_SETTINGS, ...parsed };
      merged.appearanceMode = normalizeAppearanceMode(parsed.appearanceMode);
      if ((parsed._v ?? 1) < SETTINGS_VERSION) {
        merged.rememberLastBook = false;
      }
      const pt = (merged as { pageTransition?: string }).pageTransition;
      // slide-fade and zoom are no longer valid options; normalize to slide
      if (pt === 'slide-fade' || pt === 'zoom') {
        (merged as { pageTransition?: string }).pageTransition = 'slide';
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
  const [viewMode, setViewMode] = useState<LibraryViewMode>(() =>
    loadLibraryViewModePreference('grid')
  );
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const effectiveCoverSize: CoverSize = isMobile ? 'compact' : coverSize;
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

  const activeBooks = useMemo(() => books.filter((b) => !b.deletedAt), [books]);
  const bookHashesKey = useMemo(
    () => activeBooks.map((b) => b.bookHash).join('|'),
    [activeBooks]
  );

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
  useEffect(() => saveCoverSizePreference(coverSize), [coverSize]);
  useEffect(() => saveLibraryViewModePreference(viewMode), [viewMode]);
  useEffect(() => saveReaderTypographyToStorage(typography), [typography]);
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

  return {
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
    activeCustomThemes,
    settings,
    setSettings,
    coverSize,
    setCoverSize,
    viewMode,
    setViewMode,
    isMobile,
    effectiveCoverSize,
    typography,
    setTypography,
    activeBooks,
  };
}
