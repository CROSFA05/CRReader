import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type {
  AnnotationRecord,
  AquilaSettings,
  BookmarkRecord,
  BookRecord,
  CustomTheme,
  FlowMode,
  FooterStatusMode,
  HighlightColor,
  LibraryTab,
  PageTransitionMode,
  ReaderTypography,
  SearchEngineId,
  SortField,
  ThemeId,
} from './types';
import {
  computeSha256Hex,
  deleteCoverImage,
  deleteEpubBinary,
  getCoverImage,
  getEpubBinary,
  getOrCreateDeviceId,
  loadAnnotationsFromStorage,
  loadBookmarksFromStorage,
  loadBooksFromStorage,
  loadCustomShelvesFromStorage,
  loadCustomThemesFromStorage,
  loadLibraryThemeFromStorage,
  loadReaderFollowLibraryFromStorage,
  loadReaderTypographyFromStorage,
  loadReaderThemeFromStorage,
  mergeBackupState,
  parseBackupPayload,
  saveAnnotationsToStorage,
  saveBookmarksToStorage,
  saveBooksToStorage,
  saveCoverImage,
  saveCustomShelvesToStorage,
  saveCustomThemesToStorage,
  saveEpubBinary,
  saveLibraryThemeToStorage,
  saveReaderFollowLibraryToStorage,
  saveReaderTypographyToStorage,
  saveReaderThemeToStorage,
} from './storage';

import { loadFullEpubBook } from './epubEngine';
import {
  FoliateReaderStage,
  type FoliateReaderStageHandle,
  type TocEntry,
} from './FoliateReaderStage';
import { BookCover } from './BookCover';
import { mergeCantookPayload } from './cantookImport';
import { HIGHLIGHT_PALETTE } from './readerHighlightStyles';

type SettingsSection =
  | 'reader'
  | 'general'
  | 'folders'
  | 'personalization'
  | 'backup'
  | 'cloud'
  | 'experimental';

type ReaderDrawerTab = 'toc' | 'notes' | 'bookmarks';
type NavKey = LibraryTab | 'favorites';
type CoverSize = 'compact' | 'normal' | 'large' | 'xl';

interface ThemeOption {
  id: ThemeId;
  name: string;
  custom?: CustomTheme;
}

export interface DriveSyncManifest {
  version: 1;
  deviceId: string;
  updatedAt: string;
  folderName: string;
  books: BookRecord[];
  annotations: AnnotationRecord[];
  bookmarks: BookmarkRecord[];
  customShelves: string[];
  customThemes: CustomTheme[];
}

export interface DriveSyncAdapter {
  isConnected(): boolean;
  connect?(): Promise<void>;
  disconnect?(): Promise<void>;
  pullManifest(folderName: string): Promise<DriveSyncManifest | null>;
  pushManifest(folderName: string, manifest: DriveSyncManifest): Promise<void>;
  uploadEpub?(folderName: string, bookHash: string, data: ArrayBuffer): Promise<void>;
  downloadEpub?(folderName: string, bookHash: string): Promise<ArrayBuffer | null>;
}

const SETTINGS_STORAGE_KEY = 'crreader.aquila.settings.v1';
const SETTINGS_VERSION = 2;
const COVER_SIZE_STORAGE_KEY = 'crreader.aquila.coverSize.v1';
const LAST_BOOK_KEY = 'crreader.aquila.lastBookId.v1';
const COVER_GRID_CLASS: Record<CoverSize, string> = {
  compact: 'grid-cols-3 gap-x-4 gap-y-5 sm:grid-cols-5 md:grid-cols-7 lg:grid-cols-9',
  normal: 'grid-cols-2 gap-x-5 gap-y-6 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-7',
  large: 'grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5',
  xl: 'grid-cols-1 gap-x-7 gap-y-8 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4',
};

const DEFAULT_SETTINGS: AquilaSettings = {
  overrideMargins: true,
  overrideAlignment: false,
  autoSingleColumnPortrait: false,
  ttsAutoScroll: true,
  ttsRate: 1,
  searchEngine: 'google',
  dictionaryLang: 'default',
  pageTransition: 'none',
  rememberLastBook: false,
  confirmDeleteBook: true,
  enhancedRendering: true,
  hyphenation: true,
  showPageNavButtons: true,
  footerPrimaryMode: 'pagesLeft',
  footerShowPageOfTotal: true,
  footerShowPagesLeft: true,
  footerShowBookPercent: true,
  footerShowChapter: false,
  footerShowChapterPercent: false,
  footerShowBookTitle: false,
  syncFolderLabel: 'Libros / EPUB',
  driveEnabled: false,
  driveFolderName: 'CRReaderSync',
};

const FONT_OPTIONS = [
  { label: 'Georgia', value: 'Georgia, "Times New Roman", serif' },
  { label: 'Palatino', value: '"Palatino Linotype", "Book Antiqua", Palatino, serif' },
  { label: 'Inter', value: 'Inter, system-ui, -apple-system, sans-serif' },
  { label: 'Consolas', value: 'Consolas, "Courier New", monospace' },
];

const BUILT_IN_THEME_META = [
  { id: 'aquila-obsidian', name: 'Obsidiana' },
  { id: 'aquila-slate', name: 'Pizarra' },
  { id: 'aquila-nord', name: 'Nord' },
  { id: 'aquila-forest', name: 'Bosque' },
  { id: 'aquila-lavender', name: 'Lavanda' },
  { id: 'aquila-ember', name: 'Ámbar' },
  { id: 'aquila-night', name: 'Noche' },
  { id: 'aquila-paper', name: 'Papel' },
  { id: 'aquila-ivory', name: 'Marfil' },
  { id: 'aquila-sepia', name: 'Sepia' },
] as const satisfies readonly ThemeOption[];

const NON_CHAPTER_LABELS = new Set([
  'cover',
  'portada',
  'cubierta',
  'title',
  'titlepage',
  'title page',
  'portadilla',
  'copyright',
  'creditos',
  'créditos',
  'credits',
  'legal',
  'colophon',
  'colofón',
  'contents',
  'toc',
  'indice',
  'índice',
  'table of contents',
  'halftitle',
  'half title',
  'dedication',
  'dedicatoria',
  'about the author',
  'sobre el autor',
  'also by',
  'vista previa',
]);

const MENU_SURFACE_CLASS =
  'rounded-xl border border-[var(--border)]/80 bg-[var(--bg-surface)]/95 backdrop-blur-md shadow-[0_18px_44px_rgba(0,0,0,0.42)]';

function useDismissOutside(
  open: boolean,
  onClose: () => void,
  panelRef: RefObject<HTMLElement | null>,
  triggerRef?: RefObject<HTMLElement | null>
) {
  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      const target = e.target as Node | null;
      if (
        panelRef.current &&
        (path.includes(panelRef.current) || (target && panelRef.current.contains(target)))
      ) {
        return;
      }
      if (
        triggerRef?.current &&
        (path.includes(triggerRef.current) || (target && triggerRef.current.contains(target)))
      ) {
        return;
      }
      onClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };

    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, onClose, panelRef, triggerRef]);
}

type IconName =
  | 'menu'
  | 'home'
  | 'books'
  | 'shelves'
  | 'search'
  | 'plus'
  | 'cloud'
  | 'settings'
  | 'theme'
  | 'heart'
  | 'check'
  | 'select'
  | 'backup'
  | 'toc'
  | 'Aa'
  | 'expand'
  | 'edit'
  | 'trash'
  | 'download';

function SimpleIcon({ name, className = 'h-5 w-5' }: { name: IconName; className?: string }) {
  switch (name) {
    case 'menu':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
          <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
        </svg>
      );
    case 'home':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5Z" />
        </svg>
      );
    case 'books':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <path d="M5 4h5v16H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm5 3 4-1v14l-4 1V7Zm4 0 5-1v14l-5 1V7Z" />
        </svg>
      );
    case 'shelves':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" />
        </svg>
      );
    case 'search':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
          <circle cx="11" cy="11" r="6.5" />
          <path d="m16 16 4.5 4.5" strokeLinecap="round" />
        </svg>
      );
    case 'plus':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
          <path d="M12 5v14M5 12h14" strokeLinecap="round" />
        </svg>
      );
    case 'cloud':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <path d="M6.5 19h11a4.5 4.5 0 0 0 .8-8.9A6 6 0 0 0 6.7 8.5 4 4 0 0 0 6.5 19Z" />
        </svg>
      );
    case 'settings':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1Z" />
        </svg>
      );
    case 'theme':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 3.5a8.5 8.5 0 0 0 0 17V3.5Z" fill="currentColor" />
        </svg>
      );
    case 'heart':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <path d="M12 20s-7-4.4-8.8-9.5A5 5 0 0 1 12 6a5 5 0 0 1 8.8 4.5C19 15.6 12 20 12 20Z" />
        </svg>
      );
    case 'check':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className={className}>
          <path d="m5 12.5 4.5 4.5L19 7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'select':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <rect x="4" y="4" width="16" height="16" rx="2.5" strokeDasharray="3.5 2.5" />
          <path d="m8.5 12.5 2.3 2.3 4.7-5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'backup':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'toc':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <circle cx="5" cy="7" r="1.2" fill="currentColor" />
          <circle cx="5" cy="12" r="1.2" fill="currentColor" />
          <circle cx="5" cy="17" r="1.2" fill="currentColor" />
          <path d="M9 7h11M9 12h11M9 17h11" strokeLinecap="round" />
        </svg>
      );
    case 'Aa':
      return <span className="text-sm font-semibold tracking-tight">Aa</span>;
    case 'expand':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" strokeLinecap="round" />
        </svg>
      );
    case 'edit':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <path
            d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5Z"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'trash':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <path
            d="M4 7h16M9 7V5h6v2m-8 0 1 12h8l1-12"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'download':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
}

const INITIAL_BOOKS: BookRecord[] = [
  {
    id: 'demo-1',
    bookHash: 'demo-subsuelo',
    title: 'Memorias del subsuelo',
    author: 'Fiódor Dostoievski',
    shelves: ['Clásicos'],
    favorite: true,
    progress: 42,
    chapterIndex: 0,
    locatorCfi: '',
    completed: false,
    addedAt: '2026-12-20T00:00:00.000Z',
    lastOpenedAt: '2026-12-20T01:00:00.000Z',
    updatedAt: '2026-12-20T01:00:00.000Z',
    sampleText: 'Soy un hombre enfermo... Soy un hombre malo. No me atrae nada.',
  },
];

const withTimeout = async <T,>(promise: Promise<T>, ms: number, fallback: T): Promise<T> => {
  let timer: number | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = window.setTimeout(() => resolve(fallback), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
  }
};

function ToggleRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-[var(--border)]/70 py-4">
      <div>
        <div className="text-[15px] font-medium">{title}</div>
        <div className="mt-1 max-w-xl text-sm text-[var(--text-muted)]">{description}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition ${
          checked ? 'bg-[var(--accent)]' : 'bg-white/20'
        }`}
      >
        <span
          className={`block h-5 w-5 rounded-full bg-black transition ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

function MenuCloseButton({ onClick, label = 'Cerrar menú' }: { onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="flex h-7 w-7 items-center justify-center rounded-md text-xs text-[var(--text-muted)] transition hover:bg-white/10 hover:text-[var(--text-primary)]"
    >
      ✕
    </button>
  );
}

export function App({ driveAdapter }: { driveAdapter?: DriveSyncAdapter }) {
  const deviceId = useMemo(() => getOrCreateDeviceId(), []);
  const [books, setBooks] = useState<BookRecord[]>(() => {
    const saved = loadBooksFromStorage();
    return saved.length > 0 ? saved : INITIAL_BOOKS;
  });
  const [covers, setCovers] = useState<Record<string, string>>({});
  const [customShelves, setCustomShelves] = useState<string[]>(() => loadCustomShelvesFromStorage());
  const [annotations, setAnnotations] = useState<AnnotationRecord[]>(() =>
    loadAnnotationsFromStorage()
  );
  const [bookmarks, setBookmarks] = useState<BookmarkRecord[]>(() => loadBookmarksFromStorage());
  const [customThemes, setCustomThemes] = useState<CustomTheme[]>(() =>
    loadCustomThemesFromStorage()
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
    try {
      const saved = localStorage.getItem(COVER_SIZE_STORAGE_KEY) as CoverSize | null;
      return saved && saved in COVER_GRID_CLASS ? saved : 'large';
    } catch {
      return 'large';
    }
  });

  const [libraryTheme, setLibraryTheme] = useState<ThemeId>(() => loadLibraryThemeFromStorage());
  const [readerTheme, setReaderTheme] = useState<ThemeId>(() => loadReaderThemeFromStorage());
  const [readerFollowLibrary, setReaderFollowLibrary] = useState<boolean>(() =>
    loadReaderFollowLibraryFromStorage()
  );

  const [showCustomThemeModal, setShowCustomThemeModal] = useState(false);
  const [customThemeDraft, setCustomThemeDraft] = useState<CustomTheme>({
    id: '',
    name: '',
    bg: '#141312',
    surface: '#1c1a18',
    card: '#24211e',
    text: '#efe9df',
    muted: '#a89f91',
    accent: '#e2b15d',
    border: '#342f2a',
  });

  const [railExpanded, setRailExpanded] = useState(true);
  const [shelvesExpanded, setShelvesExpanded] = useState(true);

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedBookIds, setSelectedBookIds] = useState<string[]>([]);
  const [bulkShelfName, setBulkShelfName] = useState('');

  const [syncing, setSyncing] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);

  const [tab, setTab] = useState<LibraryTab>('home');
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('reader');
  const [selectedShelf, setSelectedShelf] = useState<string>('Todas');
  const [sortBy, setSortBy] = useState<SortField>('updatedAt');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const [activeEpubData, setActiveEpubData] = useState<ArrayBuffer | null>(null);
  const [loadingEpub, setLoadingEpub] = useState(false);
  const [readerToc, setReaderToc] = useState<TocEntry[]>([]);
  const [readerSearchResults, setReaderSearchResults] = useState<
    Array<{ cfi: string; excerpt: string; label?: string }>
  >([]);
  const [readerSearching, setReaderSearching] = useState(false);
  const readerStageRef = useRef<FoliateReaderStageHandle | null>(null);
  const didAutoOpenRef = useRef(false);
  const loadedCoverHashesRef = useRef<Set<string>>(new Set());
  const [focusMode, setFocusMode] = useState(false);
  const [importProgress, setImportProgress] = useState({
    active: false,
    current: 0,
    total: 0,
    pct: 0,
    label: '',
  });

  const [showCantookModal, setShowCantookModal] = useState(false);
  const [cantookRawText, setCantookRawText] = useState('');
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
  const [noteColor, setNoteColor] = useState<HighlightColor>('amber');

  const [contextMenu, setContextMenu] = useState<{
    open: boolean;
    x: number;
    y: number;
    quote: string;
    cfi: string;
  }>({ open: false, x: 0, y: 0, quote: '', cfi: '' });

  const [libraryContextMenu, setLibraryContextMenu] = useState<{
    open: boolean;
    x: number;
    y: number;
    bookId: string | null;
  }>({ open: false, x: 0, y: 0, bookId: null });

  const [typography, setTypography] = useState<ReaderTypography>(() => ({
    fontFamily: FONT_OPTIONS[0].value,
    fontSizePx: 20,
    lineHeight: 1.8,
    marginPx: 44,
    horizontalMarginPx: 72,
    verticalMarginPx: 28,
    paragraphGapPx: 18,
    maxWidthPx: 820,
    textIndentPx: 0,
    textAlign: 'justify',
    flowMode: 'paginated',
    columns: 2,
    allowCopy: true,
    ...loadReaderTypographyFromStorage(),
  }));

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const cantookFileRef = useRef<HTMLInputElement | null>(null);

  const designBtnRef = useRef<HTMLButtonElement | null>(null);
  const designPanelRef = useRef<HTMLDivElement | null>(null);
  const searchBtnRef = useRef<HTMLButtonElement | null>(null);
  const searchPanelRef = useRef<HTMLDivElement | null>(null);
  const drawerBtnRef = useRef<HTMLButtonElement | null>(null);
  const drawerAsideRef = useRef<HTMLElement | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);
  const libraryContextMenuRef = useRef<HTMLDivElement | null>(null);

  const closeReaderMenus = useCallback(() => {
    setShowDesignPopover(false);
    setShowSearchPopover(false);
    setShowDrawer(false);
    setContextMenu((m) => (m.open ? { ...m, open: false } : m));
  }, []);

  const handleReaderReady = useCallback(({ toc }: { toc: TocEntry[]; sectionsCount: number }) => {
    setReaderToc(toc);
  }, []);

  const handleToggleFocusMode = useCallback(() => {
    setFocusMode((v) => !v);
  }, []);

  const handleReaderContextMenu = useCallback(
    ({
      clientX,
      clientY,
      quote,
      cfi,
      sectionIndex,
    }: {
      clientX: number;
      clientY: number;
      quote: string;
      cfi: string;
      sectionIndex: number;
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
      });
      if (Number.isFinite(sectionIndex) && activeBookId) {
        setBooks((prev) =>
          prev.map((b) => (b.id === activeBookId ? { ...b, chapterIndex: sectionIndex } : b))
        );
      }
    },
    [activeBookId, closeReaderMenus]
  );

  const handleReaderLocationChange = useCallback(
    (ch: number, pct: number, cfi: string) => {
      if (!activeBookId) return;
      setBooks((prev) =>
        prev.map((b) =>
          b.id === activeBookId
            ? {
                ...b,
                chapterIndex: ch,
                progress: pct,
                locatorCfi: cfi || b.locatorCfi,
                completed: pct >= 100 ? true : b.completed,
                lastOpenedAt: new Date().toISOString(),
              }
            : b
        )
      );
    },
    [activeBookId]
  );

  const notify = useCallback((msg: string, _ttlMs = 3500) => {
    if (!msg) return;
    if (/no se pudo|error|no se encontró|tiempo agotado|no válido/i.test(msg)) {
      console.warn(msg);
    }
  }, []);

  useDismissOutside(showDesignPopover, () => setShowDesignPopover(false), designPanelRef, designBtnRef);
  useDismissOutside(showSearchPopover, () => setShowSearchPopover(false), searchPanelRef, searchBtnRef);
  useDismissOutside(showDrawer, () => setShowDrawer(false), drawerAsideRef, drawerBtnRef);
  useDismissOutside(contextMenu.open, () => setContextMenu((m) => ({ ...m, open: false })), contextMenuRef);
  useDismissOutside(
    libraryContextMenu.open,
    () => setLibraryContextMenu((m) => ({ ...m, open: false })),
    libraryContextMenuRef
  );

  useEffect(() => saveBooksToStorage(books), [books]);
  useEffect(() => saveCustomShelvesToStorage(customShelves), [customShelves]);
  useEffect(() => saveAnnotationsToStorage(annotations), [annotations]);
  useEffect(() => saveBookmarksToStorage(bookmarks), [bookmarks]);
  useEffect(() => saveCustomThemesToStorage(customThemes), [customThemes]);
  useEffect(() => saveLibraryThemeToStorage(libraryTheme), [libraryTheme]);
  useEffect(() => saveReaderThemeToStorage(readerTheme), [readerTheme]);
  useEffect(() => saveReaderFollowLibraryToStorage(readerFollowLibrary), [readerFollowLibrary]);
  useEffect(() => saveReaderTypographyToStorage(typography), [typography]);
  useEffect(() => {
    try {
      localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify({ ...settings, _v: SETTINGS_VERSION })
      );
    } catch {}
  }, [settings]);

  const activeBooks = useMemo(() => books.filter((b) => !b.deletedAt), [books]);

  const closeReader = useCallback(() => {
    try {
      readerStageRef.current?.clearSearch();
    } catch {}
    setActiveBookId(null);
    setActiveEpubData(null);
    setReaderToc([]);
    setReaderSearch('');
    setReaderSearchResults([]);
    setFocusMode(false);
    closeReaderMenus();
  }, [closeReaderMenus]);

  const openBook = useCallback(
    async (book: BookRecord) => {
      try {
        localStorage.setItem(LAST_BOOK_KEY, book.id);
      } catch {}
      const openedAt = new Date().toISOString();
      setBooks((prev) =>
        prev.map((b) =>
          b.id === book.id
            ? { ...b, lastOpenedAt: openedAt, updatedAt: openedAt }
            : b
        )
      );
      closeReaderMenus();
      setLibraryContextMenu((m) => ({ ...m, open: false }));
      setActiveBookId(book.id);

      setActiveEpubData(null);
      setReaderToc([]);
      setReaderSearchResults([]);
      setLoadingEpub(true);
      try {
        let bin = await withTimeout(getEpubBinary(book.bookHash).catch(() => null), 8000, null);
        if (
          (!bin || bin.byteLength === 0) &&
          driveAdapter?.downloadEpub &&
          !book.bookHash.startsWith('demo-')
        ) {
          bin = await driveAdapter.downloadEpub(
            settings.driveFolderName || 'CRReaderSync',
            book.bookHash
          );
          if (bin && bin.byteLength > 0) {
            await saveEpubBinary(book.bookHash, bin).catch(() => undefined);
          }
        }
        if (!bin || bin.byteLength === 0) {
          notify(
            `No se encontró el archivo EPUB de "${book.title}" en este dispositivo. Reimpórtalo para poder abrirlo.`,
            6000
          );
          setActiveBookId(null);
          return;
        }
        setActiveEpubData(bin);
      } catch (err) {
        const detail = err instanceof Error ? err.message : 'Error desconocido';
        notify(`No se pudo abrir "${book.title}": ${detail}`, 6000);
        setActiveBookId(null);
      } finally {
        setLoadingEpub(false);
      }
    },
    [closeReaderMenus, driveAdapter, notify, settings.driveFolderName]
  );

  useEffect(() => {
    if (didAutoOpenRef.current) return;
    if (!settings.rememberLastBook || activeBookId || !activeBooks.length) return;
    try {
      const lastId = localStorage.getItem(LAST_BOOK_KEY);
      if (!lastId) return;
      const found = activeBooks.find((b) => b.id === lastId);
      if (found) {
        didAutoOpenRef.current = true;
        void openBook(found);
      }
    } catch {}
  }, [activeBooks, activeBookId, openBook, settings.rememberLastBook]);

  useEffect(() => {
    try {
      localStorage.setItem(COVER_SIZE_STORAGE_KEY, coverSize);
    } catch {}
  }, [coverSize]);

  const bookHashesKey = useMemo(
    () => activeBooks.map((b) => b.bookHash).join('|'),
    [activeBooks]
  );

  useEffect(() => {
    let cancelled = false;
    const missingHashes = Array.from(
      new Set(
        activeBooks
          .map((b) => b.bookHash)
          .filter((h) => h && !loadedCoverHashesRef.current.has(h))
      )
    );
    if (!missingHashes.length) return;

    (async () => {
      const next: Record<string, string> = {};
      for (const h of missingHashes) {
        loadedCoverHashesRef.current.add(h);
        const saved = await getCoverImage(h).catch(() => null);
        if (saved) next[h] = saved;
      }
      if (!cancelled && Object.keys(next).length > 0) {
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
      ...customThemes.map((t) => ({ id: t.id as ThemeId, name: t.name, custom: t })),
    ],
    [customThemes]
  );

  const LEGACY_THEME_MAP: Record<string, ThemeId> = {
    'aquila-turquoise': 'aquila-slate',
    'aquila-black': 'aquila-night',
    'aquila-white': 'aquila-ivory',
    'aquila-silver': 'aquila-paper',
    'aquila-amber': 'aquila-ember',
    'aquila-matcha': 'aquila-forest',
    'aquila-parchment': 'aquila-sepia',
  };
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

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = activeThemeOption.id;
    const custom = activeThemeOption.custom;
    if (custom) {
      root.style.setProperty('--bg-app', custom.bg);
      root.style.setProperty('--bg-surface', custom.surface);
      root.style.setProperty('--bg-card', custom.card);
      root.style.setProperty('--text-primary', custom.text);
      root.style.setProperty('--text-muted', custom.muted);
      root.style.setProperty('--accent', custom.accent);
      root.style.setProperty('--border', custom.border);
    } else {
      for (const key of [
        '--bg-app',
        '--bg-surface',
        '--bg-card',
        '--text-primary',
        '--text-muted',
        '--accent',
        '--border',
      ]) {
        root.style.removeProperty(key);
      }
    }
  }, [activeThemeOption]);

  const activeBook = useMemo(
    () => activeBooks.find((b) => b.id === activeBookId) ?? null,
    [activeBooks, activeBookId]
  );

  const recentBooks = useMemo(
    () =>
      activeBooks
        .filter((b) => Boolean(b.lastOpenedAt) || b.progress > 0 || Boolean(b.locatorCfi))
        .sort((a, b) => {
          const aTime = Date.parse(a.lastOpenedAt ?? '') ||
            Date.parse(a.updatedAt) || 0;
          const bTime = Date.parse(b.lastOpenedAt ?? '') ||
            Date.parse(b.updatedAt) || 0;
          return bTime - aTime;
        }),
    [activeBooks]
  );

  const favoriteBooks = useMemo(
    () => activeBooks.filter((b) => Boolean(b.favorite)),
    [activeBooks]
  );

  const recentlyAddedBooks = useMemo(
    () =>
      [...activeBooks].sort((a, b) =>
        (b.addedAt ?? '').localeCompare(a.addedAt ?? '')
      ),
    [activeBooks]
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
    (list: BookRecord[]) =>
      [...list].sort((a, b) => {
        if (sortBy === 'title') return a.title.localeCompare(b.title);
        if (sortBy === 'author') return a.author.localeCompare(b.author);
        if (sortBy === 'progress') return b.progress - a.progress;
        return b.updatedAt.localeCompare(a.updatedAt);
      }),
    [sortBy]
  );

  const visibleBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = activeBooks.filter((b) => {
      if (favoritesOnly && !b.favorite) return false;
      if (tab === 'completed') {
        if (!b.completed) return false;
      } else if (tab === 'all') {
        if (b.completed) return false;
      }
      if (tab === 'shelves' && selectedShelf !== 'Todas' && !b.shelves.includes(selectedShelf)) {
        return false;
      }
      if (q) {
        return (
          b.title.toLowerCase().includes(q) ||
          b.author.toLowerCase().includes(q) ||
          b.shelves.some((s) => s.toLowerCase().includes(q))
        );
      }
      return true;
    });
    return sortBookList(list);
  }, [activeBooks, tab, selectedShelf, searchQuery, favoritesOnly, sortBookList]);

  const groupedShelves = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch = (b: BookRecord) => {
      if (b.completed) return false;
      if (favoritesOnly && !b.favorite) return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.shelves.some((s) => s.toLowerCase().includes(q))
      );
    };

    const groups: Array<{ name: string; books: BookRecord[] }> = allShelves.map((shelf) => ({
      name: shelf,
      books: sortBookList(activeBooks.filter((b) => b.shelves.includes(shelf) && matchesSearch(b))),
    }));

    const unassigned = sortBookList(
      activeBooks.filter((b) => (!b.shelves || b.shelves.length === 0) && matchesSearch(b))
    );
    if (unassigned.length > 0) {
      groups.push({ name: 'Sin estantería', books: unassigned });
    }
    return groups;
  }, [activeBooks, allShelves, searchQuery, favoritesOnly, sortBookList]);

  const activeAnnotations = useMemo(
    () =>
      activeBook
        ? annotations.filter((a) => a.bookHash === activeBook.bookHash && !a.deletedAt)
        : [],
    [annotations, activeBook]
  );
  const activeBookmarks = useMemo(
    () =>
      activeBook
        ? bookmarks.filter((b) => b.bookHash === activeBook.bookHash && !b.deletedAt)
        : [],
    [bookmarks, activeBook]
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
      .map((item, i) => ({ id: `toc-${i}`, label: (item.label ?? '').trim(), href: item.href }))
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
    if (!q || q.length < 2) {
      setReaderSearchResults([]);
      return;
    }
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

  const searchHits = readerSearchResults;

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
    setCustomShelves((prev) => prev.filter((s) => s !== clean));
    setBooks((prev) =>
      prev.map((b) =>
        b.shelves.includes(clean)
          ? { ...b, shelves: b.shelves.filter((s) => s !== clean), updatedAt: now }
          : b
      )
    );
    if (selectedShelf === clean) {
      setSelectedShelf('Todas');
    }
    notify(`Estantería "${clean}" eliminada.`);
  };

  const toggleBookSelection = (bookId: string) => {
    setSelectedBookIds((prev) =>
      prev.includes(bookId) ? prev.filter((id) => id !== bookId) : [...prev, bookId]
    );
  };

  const clearSelection = () => {
    setSelectedBookIds([]);
    setSelectionMode(false);
  };

  const applyBulkShelf = (shelf: string, mode: 'add' | 'remove' = 'add') => {
    const clean = shelf.trim();
    if (!clean || selectedBookIds.length === 0) return;
    const now = new Date().toISOString();
    const idSet = new Set(selectedBookIds);

    if (mode === 'add' && !customShelves.includes(clean)) {
      setCustomShelves((prev) => [...prev, clean]);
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

    notify(
      mode === 'add'
        ? `Se agregaron ${selectedBookIds.length} libro(s) a "${clean}".`
        : `Se quitaron ${selectedBookIds.length} libro(s) de "${clean}".`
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
    notify(
      completed
        ? `${idSet.size} libro(s) movidos a Completados.`
        : `${idSet.size} libro(s) devueltos a biblioteca.`
    );
  };

  const applyBulkFavorite = (favorite: boolean) => {
    if (selectedBookIds.length === 0) return;
    const now = new Date().toISOString();
    const idSet = new Set(selectedBookIds);
    setBooks((prev) =>
      prev.map((b) => (idSet.has(b.id) ? { ...b, favorite, updatedAt: now } : b))
    );
    notify(
      favorite
        ? `${idSet.size} libro(s) agregados a favoritos.`
        : `${idSet.size} libro(s) quitados de favoritos.`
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
    notify(`${targets.length} libro(s) eliminados.`);
  };

  const syncWithDrive = async (targetBook?: BookRecord) => {
    if (!settings.driveEnabled) {
      notify('Activa Google Drive en Configuración > Sincronización en la nube.');
      return;
    }
    if (!driveAdapter) {
      notify(
        `Adaptador de Google Drive no conectado; el progreso de ${
          targetBook ? `"${targetBook.title}"` : 'la biblioteca'
        } está guardado localmente.`
      );
      return;
    }
    setSyncing(true);
    try {
      if (!driveAdapter.isConnected() && driveAdapter.connect) {
        await driveAdapter.connect();
      }
      const folder = settings.driveFolderName || 'CRReaderSync';
      const remote = await driveAdapter.pullManifest(folder);

      const mergedBooks = remote
        ? mergeBackupState({ books, annotations, bookmarks, customThemes }, remote).books
        : books;
      const mergedAnnotations = remote
        ? mergeBackupState({ books, annotations, bookmarks, customThemes }, remote).annotations
        : annotations;
      const mergedBookmarks = remote
        ? mergeBackupState({ books, annotations, bookmarks, customThemes }, remote).bookmarks
        : bookmarks;
      const mergedThemes = remote
        ? mergeBackupState({ books, annotations, bookmarks, customThemes }, remote).customThemes
        : customThemes;
      const mergedShelves = Array.from(
        new Set([...customShelves, ...(remote?.customShelves ?? [])])
      );

      setBooks(mergedBooks);
      setAnnotations(mergedAnnotations);
      setBookmarks(mergedBookmarks);
      setCustomThemes(mergedThemes);
      setCustomShelves(mergedShelves);

      if (targetBook && driveAdapter.uploadEpub && !targetBook.bookHash.startsWith('demo-')) {
        const bin = await getEpubBinary(targetBook.bookHash).catch(() => null);
        if (bin) await driveAdapter.uploadEpub(folder, targetBook.bookHash, bin);
      }

      const manifest: DriveSyncManifest = {
        version: 1,
        deviceId,
        updatedAt: new Date().toISOString(),
        folderName: folder,
        books: mergedBooks,
        annotations: mergedAnnotations,
        bookmarks: mergedBookmarks,
        customShelves: mergedShelves,
        customThemes: mergedThemes,
      };
      await driveAdapter.pushManifest(folder, manifest);
      setLastSyncAt(manifest.updatedAt);
      notify(
        targetBook
          ? `"${targetBook.title}" sincronizado con Google Drive.`
          : 'Biblioteca sincronizada con Google Drive.'
      );
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Error de sincronización';
      notify(`Error al sincronizar: ${detail}`, 6000);
    } finally {
      setSyncing(false);
    }
  };

  const openLibraryContextMenu = (e: React.MouseEvent, book: BookRecord) => {
    e.preventDefault();
    const menuW = 264;
    const menuH = 400;
    const x = Math.max(12, Math.min(e.clientX, window.innerWidth - menuW - 12));
    const y = Math.max(12, Math.min(e.clientY, window.innerHeight - menuH - 12));
    setLibraryContextMenu({ open: true, x, y, bookId: book.id });
  };

  const buildWebSearchUrl = (query: string) => {
    const encoded = encodeURIComponent(query.trim());
    if (settings.searchEngine === 'duckduckgo') {
      return `https://duckduckgo.com/?q=${encoded}`;
    }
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
    if (!cfi.startsWith('epubcfi(') || !cfi.includes(',')) {
      readerStageRef.current?.clearSelection();
      setContextMenu((m) => ({ ...m, open: false }));
      notify('No se pudo obtener el CFI exacto de la selección.');
      return;
    }
    const ann: AnnotationRecord = {
      id: `ann-${Date.now()}`,
      bookHash: activeBook.bookHash,
      chapterIndex: activeBook.chapterIndex,
      cfi,
      quote: quote || `Selección (Cap. ${activeBook.chapterIndex + 1})`,
      note: '',
      color,
      kind: 'highlight',
      createdAt: now,
      updatedAt: now,
    };
    setAnnotations((prev) => [ann, ...prev]);
    void readerStageRef.current?.addAnnotation({ value: cfi, color, note: '' });
    readerStageRef.current?.clearSelection();
    setContextMenu((m) => ({ ...m, open: false }));
    notify('Resaltado guardado.');
  };

  const handleImportFiles = async (fileList: FileList | null) => {
    if (!fileList?.length) return;
    const files = Array.from(fileList);
    const nextBooks = [...books];
    const nextCovers = { ...covers };
    let imported = 0;

    setImportProgress({
      active: true,
      current: 0,
      total: files.length,
      pct: 5,
      label: files[0]?.name ?? 'EPUB',
    });

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i]!;
        const basePct = (i / files.length) * 100;
        const stepSpan = 100 / files.length;
        setImportProgress({
          active: true,
          current: i + 1,
          total: files.length,
          pct: Math.round(basePct + stepSpan * 0.15),
          label: `${file.name} · leyendo archivo`,
        });

        try {
          const buffer = await file.arrayBuffer();
          const bookHash = await computeSha256Hex(buffer);

          setImportProgress({
            active: true,
            current: i + 1,
            total: files.length,
            pct: Math.round(basePct + stepSpan * 0.45),
            label: `${file.name} · guardando en IndexedDB`,
          });
          await saveEpubBinary(bookHash, buffer);

          setImportProgress({
            active: true,
            current: i + 1,
            total: files.length,
            pct: Math.round(basePct + stepSpan * 0.75),
            label: `${file.name} · extrayendo portada y capítulos`,
          });
          const parsed = await withTimeout(loadFullEpubBook(buffer, file.name), 45000, null);
          if (!parsed) {
            notify(`Tiempo agotado al procesar "${file.name}".`, 5000);
            continue;
          }
          if (parsed.coverDataUrl) {
            await saveCoverImage(bookHash, parsed.coverDataUrl).catch(() => undefined);
            nextCovers[bookHash] = parsed.coverDataUrl;
            loadedCoverHashesRef.current.add(bookHash);
          }
          const existsIdx = nextBooks.findIndex((b) => b.bookHash === bookHash);
          const now = new Date().toISOString();
          const existing = existsIdx >= 0 ? nextBooks[existsIdx]! : undefined;
          const record: BookRecord = {
            id: existing ? existing.id : bookHash.slice(0, 16),
            bookHash,
            title: parsed.title || file.name.replace(/\.epub$/i, ''),
            author: parsed.author || 'Autor desconocido',
            shelves: existing ? existing.shelves : ['Importados'],
            favorite: existing ? existing.favorite : false,
            progress: existing ? existing.progress : 0,
            chapterIndex: existing ? existing.chapterIndex : 0,
            locatorCfi: existing ? existing.locatorCfi : '',
            completed: existing ? existing.completed : false,
            addedAt: existing ? existing.addedAt ?? existing.updatedAt : now,
            lastOpenedAt: existing ? existing.lastOpenedAt : undefined,
            updatedAt: now,
            deletedAt: undefined,
            sampleText: parsed.sections[0]?.plainText.slice(0, 240) ?? '',
          };
          if (existsIdx >= 0) nextBooks[existsIdx] = record;
          else nextBooks.unshift(record);
          imported += 1;
        } catch (err) {
          const detail = err instanceof Error ? err.message : 'Error desconocido';
          notify(`No se pudo importar "${file.name}": ${detail}`, 6000);
        }
      }
      setCovers(nextCovers);
      setBooks(nextBooks);
      if (imported > 0) notify(`Se importaron ${imported} libro(s).`);
    } finally {
      setImportProgress({ active: false, current: 0, total: 0, pct: 0, label: '' });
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
    notify(`"${book.title}" eliminado.`);
  };

  const toggleFavorite = (book: BookRecord) => {
    const now = new Date().toISOString();
    const nextFav = !book.favorite;
    setBooks((prev) =>
      prev.map((b) => (b.id === book.id ? { ...b, favorite: nextFav, updatedAt: now } : b))
    );
    notify(nextFav ? `"${book.title}" agregado a favoritos.` : `"${book.title}" quitado de favoritos.`);
  };

  const toggleCompleted = (book: BookRecord) => {
    const now = new Date().toISOString();
    const nextCompleted = !book.completed;
    setBooks((prev) =>
      prev.map((b) =>
        b.id === book.id
          ? {
              ...b,
              completed: nextCompleted,
              progress: nextCompleted && b.progress < 100 ? 100 : b.progress,
              updatedAt: now,
            }
          : b
      )
    );
    notify(
      nextCompleted
        ? `"${book.title}" movido a Completados.`
        : `"${book.title}" devuelto a biblioteca.`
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
    notify(exists ? `Quitado de "${shelf}".` : `Agregado a "${shelf}".`);
  };

  const openEditModal = (book: BookRecord) => {
    setEditingBook(book);
    setEditTitle(book.title);
    setEditAuthor(book.author);
    setEditShelves(book.shelves);
    setEditShelvesText('');
    setEditCompleted(Boolean(book.completed));
  };

  const cycleTheme = () => {
    const idx = BUILT_IN_THEME_META.findIndex((t) => t.id === libraryTheme);
    const next = BUILT_IN_THEME_META[(idx + 1) % BUILT_IN_THEME_META.length]!;
    setLibraryTheme(next.id);
    notify(`Tema: ${next.name}`);
  };

  const saveCustomTheme = () => {
    const name = customThemeDraft.name.trim();
    if (!name) {
      notify('Escribe un nombre para el tema personalizado.');
      return;
    }
    const id = (customThemeDraft.id || `custom-${Date.now()}`) as ThemeId;
    const theme: CustomTheme = { ...customThemeDraft, id, name };
    setCustomThemes((prev) => {
      const idx = prev.findIndex((t) => t.id === id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = theme;
        return copy;
      }
      return [...prev, theme];
    });
    setLibraryTheme(id);
    setShowCustomThemeModal(false);
    notify(`Tema "${name}" guardado.`);
  };

  const deleteCustomTheme = (id: string) => {
    setCustomThemes((prev) => prev.filter((t) => t.id !== id));
    if (libraryTheme === id) setLibraryTheme('aquila-obsidian');
    if (readerTheme === id) setReaderTheme('aquila-obsidian');
    notify('Tema personalizado eliminado.');
  };

  const exportBackup = () => {
    try {
      const blob = new Blob(
        [
          JSON.stringify(
            {
              version: 2,
              deviceId,
              exportedAt: new Date().toISOString(),
              settings,
              coverSize,
              libraryTheme,
              readerTheme,
              readerFollowLibrary,
              customThemes,
              customShelves,
              books,
              annotations,
              bookmarks,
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
      a.download = `aquila-crreader-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      notify('Respaldo JSON exportado.');
    } catch {
      notify('No se pudo exportar el respaldo.');
    }
  };

  const selectNav = (key: NavKey) => {
    if (key === 'favorites') {
      setFavoritesOnly(true);
      setTab('all');
    } else {
      setFavoritesOnly(false);
      setTab(key);
      if (key === 'shelves') {
        setRailExpanded(true);
        setShelvesExpanded(true);
      }
    }
    setSelectedBookIds([]);
  };

  const isNavActive = (key: NavKey) =>
    key === 'favorites' ? favoritesOnly && tab === 'all' : tab === key && !favoritesOnly;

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
              : 'Todos los libros';

  const topNav: Array<{ key: NavKey; icon: IconName; label: string }> = [
    { key: 'home', icon: 'home', label: 'Inicio' },
    { key: 'all', icon: 'books', label: 'Biblioteca' },
    { key: 'shelves', icon: 'shelves', label: 'Estanterías' },
    { key: 'favorites', icon: 'heart', label: 'Favoritos' },
  ];

  const readerCustom = readerThemeOption.custom;

  const renderBookGrid = (list: BookRecord[]) => (
    <div className={`grid ${COVER_GRID_CLASS[coverSize]}`}>
      {list.map((book) => {
        const isSelected = selectedBookIds.includes(book.id);
        const pct = Math.max(0, Math.min(100, Math.round(book.progress ?? 0)));
        return (
          <div
            key={book.id}
            onContextMenu={(e) => {
              if (selectionMode) {
                e.preventDefault();
                toggleBookSelection(book.id);
                return;
              }
              openLibraryContextMenu(e, book);
            }}
            className={`relative rounded-md transition ${
              isSelected ? 'ring-2 ring-[var(--accent)]' : ''
            }`}
          >
            <button
              type="button"
              onClick={(e) => {
                if (selectionMode || e.ctrlKey || e.metaKey) {
                  e.preventDefault();
                  setSelectionMode(true);
                  toggleBookSelection(book.id);
                  return;
                }
                void openBook(book);
              }}
              className="block w-full overflow-hidden border border-[var(--border)] transition hover:border-[var(--accent)]/70"
            >
              <BookCover
                bookHash={book.bookHash}
                title={book.title}
                author={book.author}
                coverUrl={covers[book.bookHash]}
              />
            </button>

            {(selectionMode || isSelected) && (
              <button
                type="button"
                onClick={() => toggleBookSelection(book.id)}
                aria-label={`Seleccionar ${book.title}`}
                className={`absolute top-2 left-2 flex h-6 w-6 items-center justify-center rounded-md border text-xs font-bold transition ${
                  isSelected
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-black'
                    : 'border-white/40 bg-black/65 text-white'
                }`}
              >
                {isSelected ? '✓' : ''}
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                selectionMode ? toggleBookSelection(book.id) : void openBook(book)
              }
              className="mt-2 line-clamp-2 w-full text-left text-[13px] leading-snug hover:text-[var(--accent)]"
            >
              {book.title}
            </button>

            <div className="mt-1.5 flex items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-all duration-200"
                  style={{ width: `${book.completed ? 100 : pct}%` }}
                />
              </div>
              <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                {book.completed ? '100%' : `${pct}%`}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-transparent text-[var(--text-primary)]">
      <style>{`.no-scrollbar{-ms-overflow-style:none;scrollbar-width:none}.no-scrollbar::-webkit-scrollbar{display:none}`}</style>
      <input
        ref={fileInputRef}
        type="file"
        accept=".epub,application/epub+zip"
        multiple
        className="hidden"
        onChange={async (e) => {
          const files = e.target.files;
          await handleImportFiles(files);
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
              notify('Archivo de respaldo no válido.');
              e.target.value = '';
              return;
            }
            const merged = mergeBackupState(
              { books, annotations, bookmarks, customThemes },
              d
            );
            setBooks(merged.books);
            setAnnotations(merged.annotations);
            setBookmarks(merged.bookmarks);
            setCustomThemes(merged.customThemes);
            if (d.customShelves) {
              setCustomShelves((prev) => Array.from(new Set([...prev, ...d.customShelves!])));
            }
            if (d.settings) setSettings((s) => ({ ...s, ...d.settings }));
            if (d.coverSize && d.coverSize in COVER_GRID_CLASS) {
              setCoverSize(d.coverSize as CoverSize);
            }
            notify('Respaldo fusionado y restaurado.');
          } catch {
            notify('Archivo de respaldo no válido.');
          }
          e.target.value = '';
        }}
      />
      <input
        ref={cantookFileRef}
        type="file"
        accept=".json,text/plain"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) setCantookRawText(await f.text());
          e.target.value = '';
        }}
      />

      {!focusMode && (
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-surface)_88%,transparent)] px-3 text-sm backdrop-blur-md">
          <div className="flex items-center gap-2.5">
            {activeBook ? (
              <button
                type="button"
                onClick={closeReader}
                className="flex items-center gap-2 rounded-md px-2.5 py-1.5 transition hover:bg-white/10"
              >
                <SimpleIcon name="menu" />
                <span>Biblioteca</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setRailExpanded((v) => !v)}
                className="flex h-9 w-9 items-center justify-center rounded-md transition hover:bg-white/10"
                title="Alternar menú"
              >
                <SimpleIcon name="menu" />
              </button>
            )}
            <span className="text-[15px] font-medium">
              {activeBook ? activeBook.title : headerTitle}
            </span>
          </div>

          <div className="flex items-center gap-1">
            {activeBook ? (
              <>
                <button
                  ref={searchBtnRef}
                  type="button"
                  onClick={() => {
                    setShowSearchPopover((v) => !v);
                    setShowDesignPopover(false);
                    setShowDrawer(false);
                    setContextMenu((m) => ({ ...m, open: false }));
                  }}
                  className={`flex h-9 w-9 items-center justify-center rounded-md transition hover:bg-white/10 ${
                    showSearchPopover ? 'bg-[var(--accent)]/15 text-[var(--accent)]' : ''
                  }`}
                  title="Buscar en el libro"
                >
                  <SimpleIcon name="search" />
                </button>
                <button
                  ref={designBtnRef}
                  type="button"
                  onClick={() => {
                    setShowDesignPopover((v) => !v);
                    setShowSearchPopover(false);
                    setShowDrawer(false);
                    setContextMenu((m) => ({ ...m, open: false }));
                  }}
                  className={`flex h-9 w-9 items-center justify-center rounded-md transition hover:bg-white/10 ${
                    showDesignPopover ? 'bg-[var(--accent)]/15 text-[var(--accent)]' : ''
                  }`}
                  title="Diseño del lector"
                >
                  <SimpleIcon name="Aa" />
                </button>
                <button
                  ref={drawerBtnRef}
                  type="button"
                  onClick={() => {
                    setDrawerTab('toc');
                    setShowDrawer((v) => !v);
                    setShowDesignPopover(false);
                    setShowSearchPopover(false);
                    setContextMenu((m) => ({ ...m, open: false }));
                  }}
                  className={`flex h-9 w-9 items-center justify-center rounded-md transition hover:bg-white/10 ${
                    showDrawer ? 'bg-[var(--accent)]/15 text-[var(--accent)]' : ''
                  }`}
                  title="Índice y notas"
                >
                  <SimpleIcon name="toc" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeReaderMenus();
                    setFocusMode((v) => !v);
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-md transition hover:bg-white/10"
                  title="Modo enfoque"
                >
                  <SimpleIcon name="expand" />
                </button>
              </>
            ) : (
              <>
                {searchOpen && (
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar..."
                    className="mr-1 w-52 rounded-lg border border-[var(--border)] bg-[var(--bg-card)]/90 px-3 py-1.5 text-sm outline-none ring-0 transition focus:border-[var(--accent)]"
                  />
                )}
                <button
                  type="button"
                  onClick={() => setSearchOpen((v) => !v)}
                  className="flex h-9 w-9 items-center justify-center rounded-md transition hover:bg-white/10"
                  title="Buscar"
                >
                  <SimpleIcon name="search" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectionMode((v) => {
                      const next = !v;
                      if (!next) setSelectedBookIds([]);
                      return next;
                    });
                  }}
                  className={`relative flex h-9 w-9 items-center justify-center rounded-md transition ${
                    selectionMode ? 'bg-[var(--accent)] text-black' : 'hover:bg-white/10'
                  }`}
                  title={
                    selectionMode
                      ? `Salir de selección múltiple (${selectedBookIds.length})`
                      : 'Selección múltiple'
                  }
                  aria-label="Selección múltiple"
                >
                  <SimpleIcon name="select" />
                  {selectionMode && selectedBookIds.length > 0 && (
                    <span className="absolute -right-1 -bottom-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-black px-1 text-[10px] font-bold text-[var(--accent)]">
                      {selectedBookIds.length}
                    </span>
                  )}
                </button>
                <select
                  value={coverSize}
                  onChange={(e) => setCoverSize(e.target.value as CoverSize)}
                  title="Tamaño de carátulas"
                  className="mx-0.5 rounded-md border border-[var(--border)] bg-[var(--bg-card)] px-2 py-1 text-xs"
                >
                  <option value="compact">Carátulas: S</option>
                  <option value="normal">Carátulas: M</option>
                  <option value="large">Carátulas: L</option>
                  <option value="xl">Carátulas: XL</option>
                </select>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortField)}
                  className="mx-1 rounded-md border border-[var(--border)] bg-[var(--bg-card)] px-2 py-1 text-xs"
                >
                  <option value="updatedAt">Recientes</option>
                  <option value="title">Título</option>
                  <option value="author">Autor</option>
                  <option value="progress">Progreso</option>
                </select>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex h-9 w-9 items-center justify-center rounded-md transition hover:bg-white/10"
                  title="Importar EPUB"
                >
                  <SimpleIcon name="plus" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowCantookModal(true)}
                  className="rounded-md px-2.5 py-1.5 text-xs font-medium transition hover:bg-white/10"
                >
                  Cantook
                </button>
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void syncWithDrive()}
                  className={`flex h-9 w-9 items-center justify-center rounded-md transition hover:bg-white/10 ${
                    syncing ? 'animate-pulse text-[var(--accent)]' : ''
                  }`}
                  title="Sincronizar con Google Drive"
                >
                  <SimpleIcon name="cloud" />
                </button>
              </>
            )}
          </div>
        </header>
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

      {showCustomThemeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className={`${MENU_SURFACE_CLASS} w-full max-w-md p-5 text-sm`}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold">
                {customThemeDraft.id ? 'Editar tema personalizado' : 'Nuevo tema personalizado'}
              </h2>
              <MenuCloseButton
                onClick={() => setShowCustomThemeModal(false)}
                label="Cerrar editor de tema"
              />
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block text-[var(--text-muted)]">Nombre</label>
                <input
                  type="text"
                  value={customThemeDraft.name}
                  onChange={(e) => setCustomThemeDraft((d) => ({ ...d, name: e.target.value }))}
                  placeholder="Ej. Café nocturno"
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-app)] px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {(
                  [
                    ['bg', 'Fondo app'],
                    ['surface', 'Superficie'],
                    ['card', 'Tarjeta'],
                    ['text', 'Texto'],
                    ['muted', 'Texto tenue'],
                    ['accent', 'Acento'],
                    ['border', 'Borde'],
                  ] as Array<[keyof Omit<CustomTheme, 'id' | 'name'>, string]>
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg-app)] px-2.5 py-1.5"
                  >
                    <span className="text-[var(--text-muted)]">{label}</span>
                    <input
                      type="color"
                      value={customThemeDraft[key]}
                      onChange={(e) =>
                        setCustomThemeDraft((d) => ({ ...d, [key]: e.target.value }))
                      }
                      className="h-6 w-8 cursor-pointer border-0 bg-transparent"
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCustomThemeModal(false)}
                className="rounded-lg border border-[var(--border)] px-4 py-1.5 hover:bg-white/5"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={saveCustomTheme}
                className="rounded-lg bg-[var(--accent)] px-4 py-1.5 font-semibold text-black"
              >
                Guardar tema
              </button>
            </div>
          </div>
        </div>
      )}

      {showCantookModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className={`${MENU_SURFACE_CLASS} w-full max-w-xl p-5 text-sm`}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold">Importar metadatos de Cantook</h2>
              <MenuCloseButton onClick={() => setShowCantookModal(false)} label="Cerrar modal" />
            </div>
            <textarea
              rows={8}
              value={cantookRawText}
              onChange={(e) => setCantookRawText(e.target.value)}
              placeholder='{"books":[{"title":"...","author":"...","progress":50}]}'
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-app)] p-3 font-mono text-xs"
            />
            <div className="mt-4 flex justify-between">
              <button
                type="button"
                onClick={() => cantookFileRef.current?.click()}
                className="rounded-lg border border-[var(--border)] px-3.5 py-2 text-sm hover:bg-white/5"
              >
                Elegir JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!cantookRawText.trim()) return;
                  const res = mergeCantookPayload(cantookRawText, books, annotations);
                  setBooks(res.books);
                  setAnnotations(res.annotations);
                  setShowCantookModal(false);
                  setCantookRawText('');
                  notify(
                    `Cantook: ${res.matchedCount} actualizados, ${res.createdCount} nuevos, ${res.notesImported} notas.`
                  );
                }}
                className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-black"
              >
                Fusionar
              </button>
            </div>
          </div>
        </div>
      )}

      {editingBook && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className={`${MENU_SURFACE_CLASS} w-full max-w-md p-5 text-sm`}>
            <h2 className="mb-3 text-base font-semibold">Editar libro</h2>
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              placeholder="Título"
              className="mb-3 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-app)] px-3 py-2"
            />
            <input
              type="text"
              value={editAuthor}
              onChange={(e) => setEditAuthor(e.target.value)}
              placeholder="Autor"
              className="mb-3 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-app)] px-3 py-2"
            />

            <label className="mb-3 flex items-center gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg-app)] px-3 py-2 text-xs">
              <input
                type="checkbox"
                checked={editCompleted}
                onChange={(e) => setEditCompleted(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              <span>Marcar libro como completado</span>
            </label>

            <div className="mb-3 rounded-lg border border-[var(--border)] bg-[var(--bg-app)] p-3 text-xs">
              <div className="mb-2 font-medium text-[var(--text-muted)]">Estanterías</div>
              {allShelves.length > 0 && (
                <div className="mb-2.5 flex flex-wrap gap-1.5">
                  {allShelves.map((shelf) => {
                    const active = editShelves.includes(shelf);
                    return (
                      <button
                        key={shelf}
                        type="button"
                        onClick={() =>
                          setEditShelves((prev) =>
                            active ? prev.filter((s) => s !== shelf) : [...prev, shelf]
                          )
                        }
                        className={`rounded-full border px-2.5 py-0.5 transition ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent)]/20 text-[var(--accent)]'
                            : 'border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {shelf}
                      </button>
                    );
                  })}
                </div>
              )}
              <input
                type="text"
                value={editShelvesText}
                onChange={(e) => setEditShelvesText(e.target.value)}
                placeholder="Agregar nuevas separadas por coma..."
                className="w-full rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1.5"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingBook(null)}
                className="rounded-lg border border-[var(--border)] px-4 py-1.5 hover:bg-white/5"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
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
                    setCustomShelves((prev) => Array.from(new Set([...prev, ...extraShelves])));
                  }
                  setEditingBook(null);
                  notify('Información del libro actualizada.');
                }}
                className="rounded-lg bg-[var(--accent)] px-4 py-1.5 font-semibold text-black"
              >
                Guardar
              </button>
            </div>
          </div>
        </div>
      )}

      {infoBook && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className={`${MENU_SURFACE_CLASS} w-full max-w-md p-5 text-sm`}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold">Información del libro</h2>
              <MenuCloseButton onClick={() => setInfoBook(null)} label="Cerrar información" />
            </div>
            <div className="space-y-2 text-xs text-[var(--text-muted)]">
              <div>
                <strong className="text-[var(--text-primary)]">Título:</strong> {infoBook.title}
              </div>
              <div>
                <strong className="text-[var(--text-primary)]">Autor:</strong> {infoBook.author}
              </div>
              <div>
                <strong className="text-[var(--text-primary)]">Estado:</strong>{' '}
                {infoBook.completed ? 'Completado' : 'En progreso'}
              </div>
              <div>
                <strong className="text-[var(--text-primary)]">Progreso:</strong> {infoBook.progress}% (Cap.{' '}
                {infoBook.chapterIndex + 1})
              </div>
              <div>
                <strong className="text-[var(--text-primary)]">Estanterías:</strong>{' '}
                {infoBook.shelves.join(', ') || 'Ninguna'}
              </div>
              <div className="break-all">
                <strong className="text-[var(--text-primary)]">Hash:</strong> {infoBook.bookHash}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {!focusMode && !activeBook && (
          <aside
            style={{ width: railExpanded ? 236 : 56, minWidth: railExpanded ? 236 : 56 }}
            className="no-scrollbar flex h-full shrink-0 flex-col justify-between overflow-y-auto border-r border-[var(--border)] bg-[var(--bg-surface)] transition-[width] duration-150"
          >
            <div className="py-1.5">
              {topNav.map((item) => (
                <div key={item.key}>
                  <button
                    type="button"
                    onClick={() => {
                      if (item.key === 'shelves' && tab === 'shelves' && railExpanded) {
                        setShelvesExpanded((v) => !v);
                      } else {
                        selectNav(item.key);
                      }
                    }}
                    title={item.label}
                    className={`flex h-10 w-full items-center ${
                      railExpanded ? 'justify-between px-3' : 'justify-center'
                    } transition ${
                      isNavActive(item.key)
                        ? 'border-l-2 border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                        : 'text-[var(--text-muted)] hover:bg-white/5 hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <SimpleIcon name={item.icon} className="h-5 w-5 shrink-0" />
                      {railExpanded && <span className="text-sm">{item.label}</span>}
                    </span>
                    {railExpanded && item.key === 'shelves' && (
                      <span className="text-xs opacity-75">{shelvesExpanded ? '▾' : '▸'}</span>
                    )}
                  </button>

                  {item.key === 'shelves' && railExpanded && shelvesExpanded && (
                    <div className="space-y-1 border-y border-[var(--border)]/60 bg-black/15 py-2 pr-2 pl-7 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setFavoritesOnly(false);
                          setTab('shelves');
                          setSelectedShelf('Todas');
                        }}
                        className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left transition ${
                          tab === 'shelves' && selectedShelf === 'Todas'
                            ? 'bg-[var(--accent)]/20 font-semibold text-[var(--accent)]'
                            : 'text-[var(--text-muted)] hover:bg-white/5 hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span>Todas</span>
                        <span>{activeBooks.filter((b) => !b.completed).length}</span>
                      </button>

                      {allShelves.map((shelf) => {
                        const count = activeBooks.filter(
                          (b) => !b.completed && b.shelves.includes(shelf)
                        ).length;
                        return (
                          <div
                            key={shelf}
                            className={`group flex w-full items-center rounded-md transition ${
                              tab === 'shelves' && selectedShelf === shelf
                                ? 'bg-[var(--accent)]/20 font-semibold text-[var(--accent)]'
                                : 'text-[var(--text-muted)] hover:bg-white/5 hover:text-[var(--text-primary)]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setFavoritesOnly(false);
                                setTab('shelves');
                                setSelectedShelf(shelf);
                              }}
                              className="flex min-w-0 flex-1 items-center justify-between px-2 py-1.5 text-left"
                            >
                              <span className="truncate">{shelf}</span>
                              <span className="ml-2 shrink-0">{count}</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                deleteShelf(shelf);
                              }}
                              title={`Eliminar estantería "${shelf}"`}
                              aria-label={`Eliminar estantería ${shelf}`}
                              className="mr-1 rounded px-1 py-0.5 text-[10px] opacity-60 transition hover:bg-red-500/20 hover:text-red-300 group-hover:opacity-100"
                            >
                              ✕
                            </button>
                          </div>
                        );
                      })}

                      <div className="mt-1.5 flex items-center gap-1 pt-1">
                        <input
                          type="text"
                          value={newShelfName}
                          onChange={(e) => setNewShelfName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              const c = newShelfName.trim();
                              if (!c) return;
                              if (!customShelves.includes(c)) setCustomShelves((p) => [...p, c]);
                              setSelectedShelf(c);
                              setTab('shelves');
                              setNewShelfName('');
                              notify(`Estantería "${c}" creada.`);
                            }
                          }}
                          placeholder="Nueva..."
                          className="min-w-0 flex-1 rounded border border-[var(--border)] bg-[var(--bg-app)] px-2 py-1 text-[11px] outline-none focus:border-[var(--accent)]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const c = newShelfName.trim();
                            if (!c) return;
                            if (!customShelves.includes(c)) setCustomShelves((p) => [...p, c]);
                            setSelectedShelf(c);
                            setTab('shelves');
                            setNewShelfName('');
                            notify(`Estantería "${c}" creada.`);
                          }}
                          className="rounded bg-[var(--accent)] px-2 py-1 text-[11px] font-semibold text-black"
                          title="Crear estantería"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}

              <button
                type="button"
                onClick={() => {
                  setFavoritesOnly(false);
                  setTab('completed');
                  setSelectedBookIds([]);
                }}
                title="Completados"
                className={`flex h-10 w-full items-center ${
                  railExpanded ? 'justify-between px-3' : 'justify-center'
                } transition ${
                  tab === 'completed'
                    ? 'border-l-2 border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                    : 'text-[var(--text-muted)] hover:bg-white/5 hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <SimpleIcon name="check" className="h-5 w-5 shrink-0" />
                  {railExpanded && <span className="text-sm">Completados</span>}
                </span>
                {railExpanded && <span className="text-xs opacity-75">{completedBooks.length}</span>}
              </button>
            </div>

            <div className="border-t border-[var(--border)] py-1.5">
              <button
                type="button"
                onClick={exportBackup}
                title="Exportar respaldo"
                className={`flex h-10 w-full items-center ${
                  railExpanded ? 'gap-2.5 px-3' : 'justify-center'
                } text-[var(--text-muted)] hover:bg-white/5 hover:text-[var(--text-primary)]`}
              >
                <SimpleIcon name="backup" className="h-5 w-5 shrink-0" />
                {railExpanded && <span className="text-sm">Exportar respaldo</span>}
              </button>
              <button
                type="button"
                onClick={() => setTab('settings')}
                title="Configuración"
                className={`flex h-10 w-full items-center ${
                  railExpanded ? 'gap-2.5 px-3' : 'justify-center'
                } transition ${
                  tab === 'settings'
                    ? 'border-l-2 border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                    : 'text-[var(--text-muted)] hover:bg-white/5 hover:text-[var(--text-primary)]'
                }`}
              >
                <SimpleIcon name="settings" className="h-5 w-5 shrink-0" />
                {railExpanded && <span className="text-sm">Configuración</span>}
              </button>
              <button
                type="button"
                onClick={cycleTheme}
                title={`Tema: ${libraryThemeOption.name}`}
                className={`flex h-10 w-full items-center ${
                  railExpanded ? 'justify-between px-3' : 'justify-center'
                } text-[var(--text-muted)] hover:bg-white/5 hover:text-[var(--text-primary)]`}
              >
                <span className="flex items-center gap-2.5">
                  <SimpleIcon name="theme" className="h-5 w-5 shrink-0" />
                  {railExpanded && <span className="text-sm">Tema</span>}
                </span>
                {railExpanded && (
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-[var(--text-muted)]">
                    {libraryThemeOption.name}
                  </span>
                )}
              </button>
            </div>
          </aside>
        )}

        <div
          className={`no-scrollbar relative flex min-h-0 min-w-0 flex-1 flex-col ${
            activeBook ? 'overflow-hidden' : 'overflow-y-auto pb-12'
          }`}
        >
          {activeBook ? (
            <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-transparent">
              {contextMenu.open && (
                <div
                  ref={contextMenuRef}
                  onPointerDown={(e) => e.stopPropagation()}
                  style={{ left: contextMenu.x, top: contextMenu.y }}
                  className={`${MENU_SURFACE_CLASS} fixed z-50 w-72 p-2.5 text-xs`}
                >
                  <div className="mb-1.5 flex items-center justify-between border-b border-[var(--border)]/70 px-2 pb-1.5">
                    <span className="truncate font-semibold text-[var(--text-primary)]">
                      {contextMenu.quote ? `"${contextMenu.quote}"` : 'Acciones del lector'}
                    </span>
                    <MenuCloseButton
                      onClick={() => setContextMenu((m) => ({ ...m, open: false }))}
                      label="Cerrar menú contextual"
                    />
                  </div>

                  <div className="mb-1.5 px-2 py-1">
                    <div className="mb-1.5 text-[11px] text-[var(--text-muted)]">Subrayar</div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(Object.keys(HIGHLIGHT_PALETTE) as HighlightColor[]).map((color) => {
                        const meta = HIGHLIGHT_PALETTE[color];
                        return (
                          <button
                            key={color}
                            type="button"
                            onClick={() => applyContextHighlight(color)}
                            className="flex items-center justify-center gap-1 rounded-md border border-[var(--border)]/70 bg-[var(--bg-card)]/80 py-1.5 text-[11px] font-medium transition hover:border-[var(--accent)]"
                            title={`Subrayar en ${meta.label}`}
                          >
                            <span
                              className="h-3 w-3 rounded-full border border-black/40"
                              style={{ backgroundColor: meta.hex }}
                            />
                            <span>{meta.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setQuoteDraft(contextMenu.quote);
                        setNoteTargetCfi(contextMenu.cfi);
                        setDrawerTab('notes');
                        setShowDrawer(true);
                        setContextMenu((m) => ({ ...m, open: false }));
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition hover:bg-white/10"
                    >
                      <span>Agregar nota</span>
                      <span className="text-[11px] text-[var(--text-muted)]">Notas</span>
                    </button>

                    <button
                      type="button"
                      disabled={!contextMenu.quote}
                      onClick={() => {
                        if (!contextMenu.quote) return;
                        window.open(
                          buildWebSearchUrl(contextMenu.quote),
                          '_blank',
                          'noopener,noreferrer'
                        );
                        setContextMenu((m) => ({ ...m, open: false }));
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <span>Buscar en la web</span>
                      <span className="text-[11px] text-[var(--accent)] uppercase">
                        {settings.searchEngine}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={!contextMenu.quote || !typography.allowCopy}
                      onClick={async () => {
                        if (!contextMenu.quote || !typography.allowCopy) return;
                        await navigator.clipboard?.writeText(contextMenu.quote).catch(() => undefined);
                        setContextMenu((m) => ({ ...m, open: false }));
                        notify('Selección copiada.');
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <span>Copiar texto</span>
                      <span className="text-[11px] text-[var(--text-muted)]">Ctrl+C</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const now = new Date().toISOString();
                        const label = contextMenu.quote
                          ? contextMenu.quote.slice(0, 60)
                          : `Capítulo ${activeBook.chapterIndex + 1}`;
                        setBookmarks((prev) => [
                          {
                            id: `bm-${Date.now()}`,
                            bookHash: activeBook.bookHash,
                            chapterIndex: activeBook.chapterIndex,
                            cfi: contextMenu.cfi || activeBook.locatorCfi || '',
                            label,
                            createdAt: now,
                            updatedAt: now,
                          },
                          ...prev,
                        ]);
                        setContextMenu((m) => ({ ...m, open: false }));
                        notify('Marcador guardado.');
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition hover:bg-white/10"
                    >
                      <span>Guardar marcador</span>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        Cap. {activeBook.chapterIndex + 1}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {showDesignPopover && !focusMode && (
                <div
                  ref={designPanelRef}
                  onPointerDown={(e) => e.stopPropagation()}
                  className={`${MENU_SURFACE_CLASS} no-scrollbar absolute top-3 right-4 z-40 max-h-[calc(100vh-5.5rem)] w-[340px] overflow-y-auto p-4 text-xs`}
                >
                  <div className="mb-3.5 flex items-center justify-between border-b border-[var(--border)]/70 pb-2.5">
                    <div>
                      <div className="text-sm font-semibold">Diseño del lector</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Tipografía, columnas y tema
                      </div>
                    </div>
                    <MenuCloseButton
                      onClick={() => setShowDesignPopover(false)}
                      label="Cerrar diseño"
                    />
                  </div>

                  <div className="space-y-3.5">
                    <div className="space-y-3 rounded-lg border border-[var(--border)]/70 bg-[var(--bg-card)]/80 p-3">
                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="text-[var(--text-muted)]">Tamaño de texto</span>
                          <span className="font-mono font-semibold text-[var(--accent)]">
                            {typography.fontSizePx}px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={14}
                          max={34}
                          value={typography.fontSizePx}
                          onChange={(e) =>
                            setTypography((t) => ({ ...t, fontSizePx: Number(e.target.value) }))
                          }
                          className="w-full accent-[var(--accent)]"
                        />
                      </div>

                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="text-[var(--text-muted)]">Espaciado de línea</span>
                          <span className="font-mono font-semibold text-[var(--accent)]">
                            {typography.lineHeight.toFixed(1)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1.3}
                          max={2.4}
                          step={0.1}
                          value={typography.lineHeight}
                          onChange={(e) =>
                            setTypography((t) => ({ ...t, lineHeight: Number(e.target.value) }))
                          }
                          className="w-full accent-[var(--accent)]"
                        />
                      </div>

                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="text-[var(--text-muted)]">Espaciado de párrafo</span>
                          <span className="font-mono font-semibold text-[var(--accent)]">
                            {typography.paragraphGapPx}px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={6}
                          max={40}
                          step={2}
                          value={typography.paragraphGapPx}
                          onChange={(e) =>
                            setTypography((t) => ({
                              ...t,
                              paragraphGapPx: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-[var(--accent)]"
                        />
                      </div>

                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="text-[var(--text-muted)]">Margen horizontal</span>
                          <span className="font-mono font-semibold text-[var(--accent)]">
                            {typography.horizontalMarginPx}px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={24}
                          max={160}
                          step={4}
                          value={typography.horizontalMarginPx}
                          onChange={(e) =>
                            setTypography((t) => ({
                              ...t,
                              horizontalMarginPx: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-[var(--accent)]"
                        />
                      </div>

                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="text-[var(--text-muted)]">Margen vertical</span>
                          <span className="font-mono font-semibold text-[var(--accent)]">
                            {typography.verticalMarginPx}px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={8}
                          max={100}
                          step={4}
                          value={typography.verticalMarginPx}
                          onChange={(e) =>
                            setTypography((t) => ({
                              ...t,
                              verticalMarginPx: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-[var(--accent)]"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="mb-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                        Fuente
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {FONT_OPTIONS.map((o) => {
                          const active = typography.fontFamily === o.value;
                          return (
                            <button
                              key={o.label}
                              type="button"
                              onClick={() => setTypography((t) => ({ ...t, fontFamily: o.value }))}
                              className={`rounded-lg border px-2.5 py-1.5 text-left transition ${
                                active
                                  ? 'border-[var(--accent)] bg-[var(--accent)]/15 font-semibold text-[var(--accent)]'
                                  : 'border-[var(--border)] bg-[var(--bg-card)]/70 hover:bg-white/5'
                              }`}
                            >
                              {o.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="mb-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                        Temas de página
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {themeOptions.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            data-theme-swatch={t.id}
                            onClick={() => {
                              setReaderFollowLibrary(false);
                              setReaderTheme(t.id);
                            }}
                            className={`theme-swatch-card rounded-lg border px-2.5 py-1.5 text-left font-medium transition ${
                              readerThemeOption.id === t.id
                                ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                                : 'border-[var(--border)] opacity-85 hover:opacity-100'
                            }`}
                          >
                            {t.name}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-0.5">
                      <div className="rounded-lg bg-white/5 p-1">
                        <div className="grid grid-cols-2 gap-1">
                          <button
                            type="button"
                            onClick={() => setTypography((t) => ({ ...t, columns: 1 }))}
                            className={`rounded-md py-1.5 font-medium transition ${
                              typography.columns === 1
                                ? 'bg-[var(--accent)] text-black'
                                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            1 col
                          </button>
                          <button
                            type="button"
                            onClick={() => setTypography((t) => ({ ...t, columns: 2 }))}
                            className={`rounded-md py-1.5 font-medium transition ${
                              typography.columns === 2
                                ? 'bg-[var(--accent)] text-black'
                                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            2 cols
                          </button>
                        </div>
                      </div>

                      <div className="rounded-lg bg-white/5 p-1">
                        <div className="grid grid-cols-2 gap-1">
                          {(
                            [
                              ['paginated', 'Páginas'],
                              ['scrolled', 'Scroll'],
                            ] as Array<[FlowMode, string]>
                          ).map(([mode, lbl]) => (
                            <button
                              key={mode}
                              type="button"
                              onClick={() => setTypography((t) => ({ ...t, flowMode: mode }))}
                              className={`rounded-md py-1.5 font-medium transition ${
                                typography.flowMode === mode
                                  ? 'bg-[var(--accent)] text-black'
                                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {showSearchPopover && !focusMode && (
                <div
                  ref={searchPanelRef}
                  onPointerDown={(e) => e.stopPropagation()}
                  className={`${MENU_SURFACE_CLASS} absolute top-3 right-14 z-40 w-80 p-3.5 text-xs`}
                >
                  <div className="mb-2.5 flex items-center justify-between border-b border-[var(--border)]/70 pb-2">
                    <span className="text-sm font-semibold">Buscar en el libro</span>
                    <MenuCloseButton onClick={() => setShowSearchPopover(false)} label="Cerrar búsqueda" />
                  </div>
                  <input
                    type="search"
                    value={readerSearch}
                    onChange={(e) => setReaderSearch(e.target.value)}
                    placeholder="Escribe al menos 2 letras..."
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-app)] px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
                  />
                  <div className="no-scrollbar mt-2.5 max-h-60 space-y-1.5 overflow-y-auto pr-0.5">
                    {readerSearching && (
                      <div className="rounded-lg border border-dashed border-[var(--border)] p-3 text-center text-[var(--text-muted)]">
                        Buscando en el libro...
                      </div>
                    )}
                    {!readerSearching &&
                      readerSearch.trim().length >= 2 &&
                      searchHits.length === 0 && (
                        <div className="rounded-lg border border-dashed border-[var(--border)] p-3 text-center text-[var(--text-muted)]">
                          Sin coincidencias en este libro.
                        </div>
                      )}
                    {searchHits.map((h, i) => (
                      <button
                        key={`${h.cfi}-${i}`}
                        type="button"
                        onClick={async () => {
                          await readerStageRef.current?.goTo(h.cfi);
                          setShowSearchPopover(false);
                        }}
                        className="block w-full rounded-lg border border-[var(--border)]/70 bg-[var(--bg-card)]/80 p-2.5 text-left transition hover:border-[var(--accent)]/60 hover:bg-[var(--bg-card)]"
                      >
                        <div className="font-semibold text-[var(--accent)]">
                          {h.label || 'Resultado'}
                        </div>
                        <div className="mt-0.5 line-clamp-2 text-[var(--text-muted)]">
                          "{h.excerpt}"
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {showDrawer && !focusMode && (
                <aside
                  ref={drawerAsideRef}
                  onPointerDown={(e) => e.stopPropagation()}
                  className={`${MENU_SURFACE_CLASS} absolute top-3 right-4 z-40 flex max-h-[calc(100vh-5.5rem)] w-[350px] flex-col overflow-hidden text-sm`}
                >
                  <div className="flex items-center gap-2 border-b border-[var(--border)]/70 px-3 py-2.5">
                    <div className="grid flex-1 grid-cols-3 gap-1 rounded-lg bg-white/5 p-1 text-xs">
                      {(
                        [
                          ['toc', 'Índice'],
                          ['notes', `Notas (${activeAnnotations.length})`],
                          ['bookmarks', `Marc. (${activeBookmarks.length})`],
                        ] as Array<[ReaderDrawerTab, string]>
                      ).map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => {
                            setDrawerTab(k);
                            if (k === 'notes') {
                              setNoteTargetCfi('');
                              setQuoteDraft('');
                              setNoteDraft('');
                            }
                          }}
                          className={`rounded-md py-1.5 font-medium transition ${
                            drawerTab === k
                              ? 'bg-[var(--accent)] font-semibold text-black shadow-sm'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                    <MenuCloseButton onClick={() => setShowDrawer(false)} label="Cerrar índice" />
                  </div>

                  <div className="no-scrollbar flex-1 overflow-y-auto p-3">
                    {drawerTab === 'toc' && (
                      <div className="space-y-1">
                        {namedChaptersToc.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-[var(--border)] p-4 text-center text-xs text-[var(--text-muted)]">
                            No se detectaron capítulos nombrados en el índice.
                          </div>
                        ) : (
                          namedChaptersToc.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={async () => {
                                await readerStageRef.current?.goTo(item.href);
                                setShowDrawer(false);
                              }}
                              className="block w-full rounded-lg px-3 py-2 text-left text-[13px] transition hover:bg-white/10"
                            >
                              {item.label}
                            </button>
                          ))
                        )}
                      </div>
                    )}

                    {drawerTab === 'notes' && (
                      <div className="space-y-3">
                        <div className="space-y-2 rounded-xl border border-[var(--border)]/70 bg-[var(--bg-card)]/80 p-3">
                          <input
                            type="text"
                            value={quoteDraft}
                            onChange={(e) => setQuoteDraft(e.target.value)}
                            placeholder="Cita..."
                            className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-app)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
                          />
                          <textarea
                            rows={2}
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            placeholder="Escribe una nota..."
                            className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-app)] p-2 text-xs outline-none focus:border-[var(--accent)]"
                          />
                          <div className="flex items-center justify-between pt-0.5">
                            <div className="flex items-center gap-1.5">
                              {(Object.keys(HIGHLIGHT_PALETTE) as HighlightColor[]).map((c) => (
                                <button
                                  key={c}
                                  type="button"
                                  onClick={() => setNoteColor(c)}
                                  className={`h-4 w-4 rounded-full border border-black/40 transition ${
                                    noteColor === c
                                      ? 'scale-110 ring-2 ring-white'
                                      : 'opacity-80 hover:opacity-100'
                                  }`}
                                  style={{ backgroundColor: HIGHLIGHT_PALETTE[c].hex }}
                                />
                              ))}
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!quoteDraft.trim() && !noteDraft.trim()) return;
                                const now = new Date().toISOString();
                                const cfi =
                                  noteTargetCfi.trim();
                                const ann: AnnotationRecord = {
                                  id: `ann-${Date.now()}`,
                                  bookHash: activeBook.bookHash,
                                  chapterIndex: activeBook.chapterIndex,
                                  cfi,
                                  quote: quoteDraft.trim() || `Sección ${activeBook.chapterIndex + 1}`,
                                  note: noteDraft.trim(),
                                  color: noteColor,
                                  kind: 'note',
                                  createdAt: now,
                                  updatedAt: now,
                                };
                                setAnnotations((prev) => [ann, ...prev]);
                                if (
                                  cfi &&
                                  cfi.startsWith('epubcfi(') &&
                                  cfi.includes(',')
                                ) {
                                  void readerStageRef.current?.addAnnotation({
                                    value: cfi,
                                    color: noteColor,
                                    note: ann.note,
                                  });
                                }
                                setQuoteDraft('');
                                setNoteDraft('');
                                setNoteTargetCfi('');
                                notify('Nota guardada.');
                              }}
                              className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-black"
                            >
                              Guardar
                            </button>
                          </div>
                        </div>

                        {activeAnnotations.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-[var(--border)] p-4 text-center text-xs text-[var(--text-muted)]">
                            Aún no hay notas en este libro.
                          </div>
                        ) : (
                          activeAnnotations.map((a) => (
                            <div
                              key={a.id}
                              className="rounded-xl border border-[var(--border)]/70 bg-[var(--bg-card)]/70 p-3 text-xs"
                            >
                              {a.quote && (
                                <p className="border-l-2 border-[var(--accent)] pl-2 text-[var(--text-muted)] italic">
                                  "{a.quote}"
                                </p>
                              )}
                              {a.note && <p className="mt-1.5 font-medium">{a.note}</p>}
                              <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                                <button
                                  type="button"
                                  className="hover:text-[var(--accent)]"
                                  onClick={async () => {
                                    if (a.cfi) {
                                      await readerStageRef.current?.goTo(a.cfi);
                                      setShowDrawer(false);
                                    } else {
                                      await readerStageRef.current?.goTo(a.chapterIndex);
                                      setShowDrawer(false);
                                    }
                                  }}
                                >
                                  Ir
                                </button>
                                <button
                                  type="button"
                                  className="hover:text-red-400"
                                  onClick={() => {
                                    setAnnotations((prev) =>
                                      prev.map((x) =>
                                        x.id === a.id
                                          ? { ...x, deletedAt: new Date().toISOString() }
                                          : x
                                      )
                                    );
                                    if (a.cfi) void readerStageRef.current?.removeAnnotation(a.cfi);
                                  }}
                                >
                                  Borrar
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    )}

                    {drawerTab === 'bookmarks' && (
                      <div className="space-y-1.5">
                        {activeBookmarks.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-[var(--border)] p-4 text-center text-xs text-[var(--text-muted)]">
                            Aún no hay marcadores guardados.
                          </div>
                        ) : (
                          activeBookmarks.map((bm) => (
                            <div
                              key={bm.id}
                              className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)]/70 bg-[var(--bg-card)]/80 p-3 text-left text-xs transition hover:border-[var(--accent)]/60"
                            >
                              <button
                                type="button"
                                onClick={async () => {
                                  if (bm.cfi) {
                                    await readerStageRef.current?.goTo(bm.cfi);
                                  } else {
                                    setBooks((prev) =>
                                      prev.map((b) =>
                                        b.id === activeBook.id
                                          ? { ...b, chapterIndex: bm.chapterIndex }
                                          : b
                                      )
                                    );
                                  }
                                  setShowDrawer(false);
                                }}
                                className="flex-1 truncate text-left"
                              >
                                {bm.label}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const now = new Date().toISOString();
                                  setBookmarks((prev) =>
                                    prev.map((x) =>
                                      x.id === bm.id ? { ...x, deletedAt: now, updatedAt: now } : x
                                    )
                                  );
                                }}
                                className="text-[11px] text-[var(--text-muted)] hover:text-red-400"
                              >
                                Borrar
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                </aside>
              )}

              {loadingEpub || !activeEpubData ? (
                <div className="p-8 text-base text-[var(--text-muted)]">
                  {loadingEpub
                    ? 'Abriendo libro...'
                    : 'No se encontró el archivo del libro en este dispositivo.'}
                </div>
              ) : (
                <FoliateReaderStage
                  key={activeBook.id}
                  ref={readerStageRef}
                  epubData={activeEpubData}
                  fileName={`${activeBook.title}.epub`}
                  initialLocation={activeBook.locatorCfi ?? ''}
                  initialChapterIndex={activeBook.chapterIndex ?? 0}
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
                  onToggleFocusMode={handleToggleFocusMode}
                  onReady={handleReaderReady}
                  onStagePointerDown={closeReaderMenus}
                  onReaderDocumentInteract={closeReaderMenus}
                  onContextMenuRequest={handleReaderContextMenu}
                  onLocationChange={handleReaderLocationChange}
                />
              )}
            </div>
          ) : tab === 'settings' ? (
            <div className="grid min-h-full grid-cols-1 md:grid-cols-[230px_1fr]">
              <aside className="no-scrollbar border-r border-[var(--border)] bg-[var(--bg-surface)] p-3 text-sm">
                <div className="mb-2 px-2.5 text-base font-semibold">Configuración</div>
                {(
                  [
                    ['reader', 'Lector'],
                    ['general', 'General'],
                    ['folders', 'Sincronizar carpetas'],
                    ['personalization', 'Personalización'],
                    ['backup', 'Respaldo y restauración'],
                    ['cloud', 'Sincronización en la nube'],
                    ['experimental', 'Experimental'],
                  ] as Array<[SettingsSection, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSettingsSection(key)}
                    className={`mb-1 block w-full rounded-lg px-3 py-2 text-left transition ${
                      settingsSection === key
                        ? 'bg-white/10 font-semibold text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)] hover:bg-white/5'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </aside>
              <section className="max-w-3xl p-6">
                {settingsSection === 'reader' && (
                  <>
                    <h1 className="mb-4 text-xl font-semibold">Configuración del lector</h1>
                    <ToggleRow
                      title="Estandarizar márgenes"
                      description="Aplica márgenes consistentes en todo el libro."
                      checked={settings.overrideMargins}
                      onChange={(v) => setSettings((s) => ({ ...s, overrideMargins: v }))}
                    />
                    <ToggleRow
                      title="Anular alineación de texto"
                      description="Fuerza la alineación elegida en el diseño del lector."
                      checked={settings.overrideAlignment}
                      onChange={(v) => setSettings((s) => ({ ...s, overrideAlignment: v }))}
                    />
                    <ToggleRow
                      title="Cambio automático a diseño de 1 columna"
                      description="En modo vertical cambia automáticamente a 1 columna."
                      checked={settings.autoSingleColumnPortrait}
                      onChange={(v) =>
                        setSettings((s) => ({ ...s, autoSingleColumnPortrait: v }))
                      }
                    />
                    <ToggleRow
                      title="Desplazamiento automático de lectura en voz alta"
                      description="Sigue la oración activa mientras se lee en voz alta."
                      checked={settings.ttsAutoScroll}
                      onChange={(v) => setSettings((s) => ({ ...s, ttsAutoScroll: v }))}
                    />
                    <div className="flex items-center justify-between border-b border-[var(--border)]/70 py-4 text-[15px]">
                      <div>
                        <div className="font-medium">Velocidad de lectura en voz alta (TTS)</div>
                        <div className="text-sm text-[var(--text-muted)]">
                          Velocidad base usada al sintetizar voz.
                        </div>
                      </div>
                      <select
                        value={settings.ttsRate}
                        onChange={(e) =>
                          setSettings((s) => ({ ...s, ttsRate: Number(e.target.value) }))
                        }
                        className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-sm"
                      >
                        <option value={0.75}>0.75x</option>
                        <option value={1}>1.0x</option>
                        <option value={1.25}>1.25x</option>
                        <option value={1.5}>1.5x</option>
                      </select>
                    </div>
                    <ToggleRow
                      title="Mostrar botones de página anterior y siguiente"
                      description="Muestra los botones laterales para cambiar de página o capítulo con clic."
                      checked={settings.showPageNavButtons}
                      onChange={(v) => setSettings((s) => ({ ...s, showPageNavButtons: v }))}
                    />
                    <div className="flex items-center justify-between border-b border-[var(--border)]/70 py-4 text-[15px]">
                      <div>
                        <div className="font-medium">Dato principal en la barra inferior</div>
                        <div className="text-sm text-[var(--text-muted)]">
                          Elige qué indicador aparece primero en el pie del lector.
                        </div>
                      </div>
                      <select
                        value={settings.footerPrimaryMode}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            footerPrimaryMode: e.target.value as FooterStatusMode,
                          }))
                        }
                        className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-sm"
                      >
                        <option value="pageOfTotal">Página actual / total</option>
                        <option value="pagesLeft">Páginas restantes del capítulo (actual)</option>
                        <option value="bookPercent">Porcentaje del libro</option>
                        <option value="chapter">Capítulo actual / total</option>
                        <option value="chapterPercent">Porcentaje del capítulo</option>
                        <option value="bookTitle">Título del libro</option>
                      </select>
                    </div>
                    <ToggleRow
                      title="Barra inferior: página actual / total"
                      description="Muestra Pág. X / Y en el modo paginado."
                      checked={settings.footerShowPageOfTotal}
                      onChange={(v) => setSettings((s) => ({ ...s, footerShowPageOfTotal: v }))}
                    />
                    <ToggleRow
                      title="Barra inferior: páginas restantes del capítulo"
                      description="Muestra cuántas páginas faltan para terminar el capítulo."
                      checked={settings.footerShowPagesLeft}
                      onChange={(v) => setSettings((s) => ({ ...s, footerShowPagesLeft: v }))}
                    />
                    <ToggleRow
                      title="Barra inferior: porcentaje del libro"
                      description="Muestra el avance porcentual total del EPUB."
                      checked={settings.footerShowBookPercent}
                      onChange={(v) => setSettings((s) => ({ ...s, footerShowBookPercent: v }))}
                    />
                    <ToggleRow
                      title="Barra inferior: capítulo actual / total"
                      description="Muestra Cap. X / Y."
                      checked={settings.footerShowChapter}
                      onChange={(v) => setSettings((s) => ({ ...s, footerShowChapter: v }))}
                    />
                    <ToggleRow
                      title="Barra inferior: porcentaje del capítulo"
                      description="Muestra el avance dentro del capítulo activo."
                      checked={settings.footerShowChapterPercent}
                      onChange={(v) => setSettings((s) => ({ ...s, footerShowChapterPercent: v }))}
                    />
                    <ToggleRow
                      title="Barra inferior: título del libro"
                      description="Muestra el título del libro en la barra inferior."
                      checked={settings.footerShowBookTitle}
                      onChange={(v) => setSettings((s) => ({ ...s, footerShowBookTitle: v }))}
                    />
                    <div className="flex items-center justify-between border-b border-[var(--border)]/70 py-4 text-[15px]">
                      <div>
                        <div className="font-medium">Motor de búsqueda</div>
                        <div className="text-sm text-[var(--text-muted)]">
                          Motor usado al buscar selecciones externas.
                        </div>
                      </div>
                      <select
                        value={settings.searchEngine}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            searchEngine: e.target.value as SearchEngineId,
                          }))
                        }
                        className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-sm"
                      >
                        <option value="google">Google</option>
                        <option value="duckduckgo">DuckDuckGo</option>
                        <option value="wikipedia">Wikipedia</option>
                      </select>
                    </div>
                    <div className="flex items-center justify-between border-b border-[var(--border)]/70 py-4 text-[15px]">
                      <div>
                        <div className="font-medium">Estilo de transición de página</div>
                        <div className="text-sm text-[var(--text-muted)]">
                          Animación al avanzar o retroceder.
                        </div>
                      </div>
                      <select
                        value={settings.pageTransition}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            pageTransition: e.target.value as PageTransitionMode,
                          }))
                        }
                        className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-sm"
                      >
                        <option value="none">Ninguno</option>
                        <option value="slide">Deslizar</option>
                        <option value="fade">Fundido</option>
                      </select>
                    </div>
                  </>
                )}
                {settingsSection === 'general' && (
                  <>
                    <h1 className="mb-4 text-xl font-semibold">General</h1>
                    <ToggleRow
                      title="Recordar último libro abierto"
                      description="Abre automáticamente el último libro al iniciar la app."
                      checked={settings.rememberLastBook}
                      onChange={(v) => setSettings((s) => ({ ...s, rememberLastBook: v }))}
                    />
                    <ToggleRow
                      title="Confirmar antes de eliminar"
                      description="Pide confirmación antes de borrar un EPUB y su portada."
                      checked={settings.confirmDeleteBook}
                      onChange={(v) => setSettings((s) => ({ ...s, confirmDeleteBook: v }))}
                    />
                  </>
                )}
                {settingsSection === 'folders' && (
                  <>
                    <h1 className="mb-4 text-xl font-semibold">Sincronizar carpetas</h1>
                    <div className="mb-4 flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-sm">
                      <div>
                        <div className="font-medium">Etiqueta de carpeta local</div>
                        <div className="text-xs text-[var(--text-muted)]">
                          Referencia visual de origen de EPUBs.
                        </div>
                      </div>
                      <input
                        type="text"
                        value={settings.syncFolderLabel}
                        onChange={(e) =>
                          setSettings((s) => ({ ...s, syncFolderLabel: e.target.value }))
                        }
                        className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-black"
                    >
                      Importar EPUBs
                    </button>
                  </>
                )}
                {settingsSection === 'personalization' && (
                  <>
                    <div className="mb-4 flex items-center justify-between gap-4">
                      <h1 className="text-xl font-semibold">Personalización</h1>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomThemeDraft({
                            id: '',
                            name: '',
                            bg: '#141312',
                            surface: '#1c1a18',
                            card: '#24211e',
                            text: '#efe9df',
                            muted: '#a89f91',
                            accent: '#e2b15d',
                            border: '#342f2a',
                          });
                          setShowCustomThemeModal(true);
                        }}
                        className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-black"
                      >
                        + Tema personalizado
                      </button>
                    </div>
                    <div className="mb-6 flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-sm">
                      <div>
                        <div className="font-medium">Tamaño de carátulas</div>
                        <div className="text-xs text-[var(--text-muted)]">
                          Ajusta qué tan grandes se ven las portadas en la biblioteca.
                        </div>
                      </div>
                      <select
                        value={coverSize}
                        onChange={(e) => setCoverSize(e.target.value as CoverSize)}
                        className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-1.5"
                      >
                        <option value="compact">Compacto (S)</option>
                        <option value="normal">Normal (M)</option>
                        <option value="large">Grande (L)</option>
                        <option value="xl">Extra grande (XL)</option>
                      </select>
                    </div>

                    {customThemes.length > 0 && (
                      <div className="mb-6 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-xs">
                        <div className="mb-2 text-sm font-semibold">Temas personalizados</div>
                        <div className="space-y-2">
                          {customThemes.map((ct) => (
                            <div
                              key={ct.id}
                              className="flex items-center justify-between rounded-lg border border-[var(--border)]/70 bg-[var(--bg-surface)] px-3 py-2"
                            >
                              <span className="font-medium">{ct.name}</span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCustomThemeDraft(ct);
                                    setShowCustomThemeModal(true);
                                  }}
                                  className="hover:text-[var(--accent)]"
                                >
                                  Editar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteCustomTheme(ct.id)}
                                  className="text-red-400 hover:underline"
                                >
                                  Borrar
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="mb-8">
                      <div className="mb-3 flex items-center justify-between gap-4">
                        <div>
                          <h2 className="text-base font-semibold">Tema de la biblioteca</h2>
                          <p className="text-xs text-[var(--text-muted)]">
                            Se usa en inicio, estanterías y ajustes.
                          </p>
                        </div>
                        <div className="rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1 text-xs text-[var(--text-muted)]">
                          Actual:{' '}
                          <span className="font-medium text-[var(--text-primary)]">
                            {libraryThemeOption.name}
                          </span>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        {themeOptions.map((t) => (
                          <button
                            key={`lib-${t.id}`}
                            type="button"
                            data-theme-swatch={t.id}
                            onClick={() => setLibraryTheme(t.id)}
                            className={`theme-swatch-card rounded-xl border p-3.5 text-left text-sm transition hover:-translate-y-0.5 ${
                              libraryThemeOption.id === t.id
                                ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                                : 'border-[var(--border)]/80'
                            }`}
                          >
                            <div className="font-semibold">{t.name}</div>
                            <div className="theme-swatch-bar mt-2 h-2 w-14 rounded" />
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="mb-3 flex items-center justify-between gap-4">
                        <div>
                          <h2 className="text-base font-semibold">Tema del lector</h2>
                          <p className="text-xs text-[var(--text-muted)]">
                            Se aplica solo al abrir un libro (recomendado: tonos claros/papel para
                            lectura).
                          </p>
                        </div>
                        <label className="flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-xs text-[var(--text-muted)]">
                          <input
                            type="checkbox"
                            checked={readerFollowLibrary}
                            onChange={(e) => setReaderFollowLibrary(e.target.checked)}
                            className="accent-[var(--accent)]"
                          />
                          Usar mismo que biblioteca
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        {themeOptions.map((t) => (
                          <button
                            key={`reader-${t.id}`}
                            type="button"
                            data-theme-swatch={t.id}
                            onClick={() => {
                              setReaderFollowLibrary(false);
                              setReaderTheme(t.id);
                            }}
                            className={`theme-swatch-card rounded-xl border p-3.5 text-left text-sm transition hover:-translate-y-0.5 ${
                              readerThemeOption.id === t.id && !readerFollowLibrary
                                ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                                : 'border-[var(--border)]/80'
                            }`}
                          >
                            <div className="font-semibold">{t.name}</div>
                            <div className="theme-swatch-bar mt-2 h-2 w-14 rounded" />
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}
                {settingsSection === 'backup' && (
                  <>
                    <h1 className="mb-4 text-xl font-semibold">Respaldo y restauración</h1>
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={exportBackup}
                        className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-black"
                      >
                        Exportar JSON
                      </button>
                      <button
                        type="button"
                        onClick={() => backupInputRef.current?.click()}
                        className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm"
                      >
                        Restaurar
                      </button>
                    </div>
                  </>
                )}
                {settingsSection === 'cloud' && (
                  <>
                    <h1 className="mb-4 text-xl font-semibold">Sincronización en la nube</h1>
                    <ToggleRow
                      title="Google Drive (manifest.json + updatedAt)"
                      description="Sincronización incremental por bookHash."
                      checked={settings.driveEnabled}
                      onChange={(v) => setSettings((s) => ({ ...s, driveEnabled: v }))}
                    />
                    <div className="mt-4 flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-sm">
                      <div>
                        <div className="font-medium">Carpeta en Google Drive</div>
                        <div className="text-xs text-[var(--text-muted)]">
                          Dispositivo: {deviceId}
                          {lastSyncAt ? ` · Última sync: ${lastSyncAt}` : ''}
                        </div>
                      </div>
                      <input
                        type="text"
                        value={settings.driveFolderName}
                        onChange={(e) =>
                          setSettings((s) => ({ ...s, driveFolderName: e.target.value }))
                        }
                        className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs"
                      />
                    </div>
                    <div className="mt-4 flex gap-3">
                      <button
                        type="button"
                        disabled={syncing}
                        onClick={() => void syncWithDrive()}
                        className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-black disabled:opacity-50"
                      >
                        {syncing ? 'Sincronizando...' : 'Sincronizar ahora'}
                      </button>
                    </div>
                  </>
                )}
                {settingsSection === 'experimental' && (
                  <>
                    <h1 className="mb-4 text-xl font-semibold">Experimental</h1>
                    <ToggleRow
                      title="Renderizado mejorado"
                      description="Aislamiento en Shadow DOM, subrayados en línea y TTS."
                      checked={settings.enhancedRendering}
                      onChange={(v) => setSettings((s) => ({ ...s, enhancedRendering: v }))}
                    />
                    <ToggleRow
                      title="Partición silábica"
                      description="Mejora el corte de palabras largas."
                      checked={settings.hyphenation}
                      onChange={(v) => setSettings((s) => ({ ...s, hyphenation: v }))}
                    />
                  </>
                )}
              </section>
            </div>
          ) : tab === 'home' ? (
            <main className="grid grid-cols-1 gap-6 p-5 lg:grid-cols-[1.08fr_1fr]">
              <section>
                <div className="mb-2.5 flex items-center justify-between">
                  <h2 className="text-[15px] font-medium text-[var(--text-muted)]">
                    Lecturas recientes
                  </h2>
                  <button
                    type="button"
                    onClick={() => setTab('all')}
                    className="text-sm text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    Biblioteca abierta ›
                  </button>
                </div>
                {recentBooks.length === 0 ? (
                  <div className="grid grid-cols-[1.25fr_1fr] gap-3">
                    <div
                      aria-hidden="true"
                      className="aspect-[2/3] min-h-[320px] rounded-md border border-dashed border-[var(--border)]/60 bg-white/[0.02]"
                    />
                    <div className="grid grid-cols-2 gap-3">
                      {Array.from({ length: 4 }).map((_, i) => (
                        <div
                          key={i}
                          aria-hidden="true"
                          className="aspect-[2/3] rounded-md border border-dashed border-[var(--border)]/60 bg-white/[0.02]"
                        />
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-[1.25fr_1fr] gap-3">
                    <button
                      type="button"
                      onClick={() => void openBook(recentBooks[0]!)}
                      onContextMenu={(e) => openLibraryContextMenu(e, recentBooks[0]!)}
                      className="overflow-hidden border border-[var(--border)] text-left"
                    >
                      <BookCover
                        bookHash={recentBooks[0]!.bookHash}
                        title={recentBooks[0]!.title}
                        author={recentBooks[0]!.author}
                        coverUrl={covers[recentBooks[0]!.bookHash]}
                        className="h-full min-h-[320px] w-full"
                      />
                    </button>
                    <div className="grid grid-cols-2 gap-3">
                      {Array.from({ length: 4 }).map((_, i) => {
                        const b = recentBooks[i + 1];
                        if (!b) {
                          return (
                            <div
                              key={`recent-slot-${i}`}
                              aria-hidden="true"
                              className="aspect-[2/3] rounded-md border border-dashed border-[var(--border)]/60 bg-white/[0.02]"
                            />
                          );
                        }
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => void openBook(b)}
                            onContextMenu={(e) => openLibraryContextMenu(e, b)}
                            className="overflow-hidden border border-[var(--border)]"
                          >
                            <BookCover
                              bookHash={b.bookHash}
                              title={b.title}
                              author={b.author}
                              coverUrl={covers[b.bookHash]}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>

              <section className="space-y-5">
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h2 className="text-[15px] font-medium text-[var(--text-muted)]">
                      Libros favoritos
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setFavoritesOnly(true);
                        setTab('all');
                      }}
                      className="text-sm text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      Ver más ›
                    </button>
                  </div>
                  {favoriteBooks.length === 0 ? (
                    <div className="grid grid-cols-3 gap-2.5">
                      {Array.from({ length: 3 }).map((_, i) => (
                        <div
                          key={`fav-slot-${i}`}
                          aria-hidden="true"
                          className="aspect-[2/3] w-full rounded-md border border-dashed border-[var(--border)]/60 bg-white/[0.02]"
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2.5">
                      {favoriteBooks.slice(0, 3).map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => void openBook(b)}
                          onContextMenu={(e) => openLibraryContextMenu(e, b)}
                          className="flex aspect-[2/3] w-full items-center justify-center overflow-hidden rounded-md border border-[var(--border)] bg-black/20"
                        >
                          <BookCover
                            bookHash={b.bookHash}
                            title={b.title}
                            author={b.author}
                            coverUrl={covers[b.bookHash]}
                            className="h-full w-full object-contain"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h2 className="text-[15px] font-medium text-[var(--text-muted)]">
                      Libros agregados recientemente
                    </h2>
                    <button
                      type="button"
                      onClick={() => setTab('all')}
                      className="text-sm text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      Ver más ›
                    </button>
                  </div>
                  {recentlyAddedBooks.length === 0 ? (
                    <div className="grid grid-cols-3 gap-2.5">
                      {Array.from({ length: 3 }).map((_, i) => (
                        <div
                          key={`added-slot-${i}`}
                          aria-hidden="true"
                          className="aspect-[2/3] w-full rounded-md border border-dashed border-[var(--border)]/60 bg-white/[0.02]"
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2.5">
                      {recentlyAddedBooks.slice(0, 3).map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => void openBook(b)}
                          onContextMenu={(e) => openLibraryContextMenu(e, b)}
                          className="flex aspect-[2/3] w-full items-center justify-center overflow-hidden rounded-md border border-[var(--border)] bg-black/20"
                        >
                          <BookCover
                            bookHash={b.bookHash}
                            title={b.title}
                            author={b.author}
                            coverUrl={covers[b.bookHash]}
                            className="h-full w-full object-contain"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            </main>
          ) : tab === 'completed' ? (
            <main className="p-6">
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
                renderBookGrid(visibleBooks)
              )}
            </main>
          ) : tab === 'shelves' ? (
            <main className="p-6">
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
                          renderBookGrid(group.books)
                        )}
                      </section>
                    ))
                  )}
                </div>
              ) : (
                renderBookGrid(visibleBooks)
              )}
            </main>
          ) : (
            <main className="p-6">{renderBookGrid(visibleBooks)}</main>
          )}
        </div>
      </div>

      {selectionMode && selectedBookIds.length > 0 && !activeBook && (
        <div
          className={`${MENU_SURFACE_CLASS} fixed right-6 bottom-5 left-20 z-40 flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[var(--accent)]">
              {selectedBookIds.length} seleccionado(s)
            </span>

            <button
              type="button"
              onClick={() => setSelectedBookIds(visibleBooks.map((b) => b.id))}
              className="rounded-md border border-[var(--border)] px-2.5 py-1 hover:bg-white/10"
            >
              Todos visibles
            </button>

            {allShelves.map((shelf) => (
              <div
                key={shelf}
                className="inline-flex items-center overflow-hidden rounded-full border border-[var(--border)] bg-[var(--bg-card)]"
              >
                <button
                  type="button"
                  onClick={() => applyBulkShelf(shelf, 'add')}
                  className="px-2.5 py-1 hover:bg-white/10 hover:text-[var(--accent)]"
                  title={`Agregar a ${shelf}`}
                >
                  + {shelf}
                </button>
                <button
                  type="button"
                  onClick={() => applyBulkShelf(shelf, 'remove')}
                  className="border-l border-[var(--border)]/70 px-1.5 py-1 text-[10px] text-[var(--text-muted)] hover:bg-white/10 hover:text-red-400"
                  title={`Quitar de ${shelf}`}
                >
                  −
                </button>
              </div>
            ))}

            <div className="flex items-center gap-1">
              <input
                type="text"
                value={bulkShelfName}
                onChange={(e) => setBulkShelfName(e.target.value)}
                placeholder="Estantería nueva..."
                className="w-36 rounded-md border border-[var(--border)] bg-[var(--bg-app)] px-2 py-1 outline-none focus:border-[var(--accent)]"
              />
              <button
                type="button"
                onClick={() => {
                  applyBulkShelf(bulkShelfName, 'add');
                  setBulkShelfName('');
                }}
                className="rounded-md bg-[var(--accent)] px-2.5 py-1 font-semibold text-black"
              >
                Asignar
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => applyBulkFavorite(true)}
              className="rounded-md border border-[var(--border)] px-2.5 py-1 hover:bg-white/10"
            >
              Favoritos
            </button>
            <button
              type="button"
              onClick={() => applyBulkFavorite(false)}
              className="rounded-md border border-[var(--border)] px-2.5 py-1 hover:bg-white/10"
            >
              Quitar fav.
            </button>
            <button
              type="button"
              onClick={() => applyBulkCompleted(true)}
              className="rounded-md border border-[var(--border)] px-2.5 py-1 hover:bg-white/10"
            >
              Completados
            </button>
            {tab === 'completed' && (
              <button
                type="button"
                onClick={() => applyBulkCompleted(false)}
                className="rounded-md border border-[var(--border)] px-2.5 py-1 hover:bg-white/10"
              >
                No completados
              </button>
            )}
            <button
              type="button"
              onClick={() => void applyBulkDelete()}
              className="rounded-md border border-red-500/40 px-2.5 py-1 text-red-300 hover:bg-red-500/15"
            >
              Eliminar
            </button>
            <button
              type="button"
              onClick={clearSelection}
              className="rounded-md border border-[var(--border)] px-2.5 py-1 text-[var(--text-muted)] hover:bg-white/10 hover:text-[var(--text-primary)]"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {libraryContextMenu.open &&
        (() => {
          const targetBook = activeBooks.find((b) => b.id === libraryContextMenu.bookId);
          if (!targetBook) return null;
          return (
            <div
              ref={libraryContextMenuRef}
              onPointerDown={(e) => e.stopPropagation()}
              style={{ left: libraryContextMenu.x, top: libraryContextMenu.y }}
              className={`${MENU_SURFACE_CLASS} fixed z-50 w-64 p-1.5 text-xs shadow-2xl`}
            >
              <button
                type="button"
                onClick={() => {
                  setLibraryContextMenu((m) => ({ ...m, open: false }));
                  void openBook(targetBook);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition hover:bg-white/10"
              >
                <SimpleIcon name="books" className="h-4 w-4 text-[var(--text-muted)]" />
                <span className="font-medium">Abrir libro</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setLibraryContextMenu((m) => ({ ...m, open: false }));
                  toggleFavorite(targetBook);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition hover:bg-white/10"
              >
                <SimpleIcon name="heart" className="h-4 w-4 text-[var(--text-muted)]" />
                <span>{targetBook.favorite ? 'Quitar de favoritos' : 'Agregar a favoritos'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setLibraryContextMenu((m) => ({ ...m, open: false }));
                  toggleCompleted(targetBook);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition hover:bg-white/10"
              >
                <SimpleIcon name="check" className="h-4 w-4 text-[var(--text-muted)]" />
                <span>
                  {targetBook.completed ? 'Marcar como no completado' : 'Marcar como completado'}
                </span>
              </button>

              {allShelves.length > 0 && (
                <div className="my-1 rounded-lg border border-[var(--border)]/60 bg-[var(--bg-card)]/60 px-2.5 py-2">
                  <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    Estanterías
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {allShelves.map((shelf) => {
                      const active = targetBook.shelves.includes(shelf);
                      return (
                        <button
                          key={shelf}
                          type="button"
                          onClick={() => toggleBookShelf(targetBook, shelf)}
                          className={`rounded-full border px-2 py-0.5 text-[11px] transition ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent)]/20 text-[var(--accent)]'
                              : 'border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {shelf}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setLibraryContextMenu((m) => ({ ...m, open: false }));
                  setInfoBook(targetBook);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition hover:bg-white/10"
              >
                <SimpleIcon name="settings" className="h-4 w-4 text-[var(--text-muted)]" />
                <span>Información del libro</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setLibraryContextMenu((m) => ({ ...m, open: false }));
                  openEditModal(targetBook);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition hover:bg-white/10"
              >
                <SimpleIcon name="edit" className="h-4 w-4 text-[var(--text-muted)]" />
                <span>Editar información del libro</span>
              </button>

              <div className="my-1 border-t border-[var(--border)]/70" />

              <button
                type="button"
                onClick={() => {
                  setLibraryContextMenu((m) => ({ ...m, open: false }));
                  void removeBook(targetBook);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition hover:bg-white/10"
              >
                <SimpleIcon name="trash" className="h-4 w-4 text-[var(--text-muted)]" />
                <span>Remover</span>
              </button>

              <div className="my-1 border-t border-[var(--border)]/70" />

              <button
                type="button"
                onClick={() => {
                  setLibraryContextMenu((m) => ({ ...m, open: false }));
                  void syncWithDrive(targetBook);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition hover:bg-white/10"
              >
                <SimpleIcon name="cloud" className="h-4 w-4 text-[var(--text-muted)]" />
                <span>Sincronizar libro ahora</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  setLibraryContextMenu((m) => ({ ...m, open: false }));
                  notify(`Preparando archivo de "${targetBook.title}"...`);
                  try {
                    const bin = await getEpubBinary(targetBook.bookHash);
                    if (bin) {
                      const blob = new Blob([bin], { type: 'application/epub+zip' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `${targetBook.title.replace(/[/\\?%*:|"<>]/g, '_')}.epub`;
                      a.click();
                      URL.revokeObjectURL(url);
                      notify(`"${targetBook.title}" descargado.`);
                    } else {
                      notify(`No hay EPUB local para "${targetBook.title}".`);
                    }
                  } catch {
                    notify('No se pudo exportar el archivo EPUB.');
                  }
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition hover:bg-white/10"
              >
                <SimpleIcon name="download" className="h-4 w-4 text-[var(--text-muted)]" />
                <span>Descargar archivo EPUB</span>
              </button>
            </div>
          );
        })()}
    </div>
  );
}

export default App;