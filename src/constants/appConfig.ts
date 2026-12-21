import type {
  AquilaSettings,
  BookRecord,
  CustomTheme,
  LibraryTab,
  ReaderTypography,
  ThemeId,
} from '../types';

export type SettingsSection =
  | 'reader'
  | 'general'
  | 'folders'
  | 'personalization'
  | 'backup'
  | 'cloud'
  | 'experimental';

export type ReaderDrawerTab = 'toc' | 'notes';
export type NavKey = LibraryTab | 'favorites';
export type CoverSize = 'compact' | 'normal' | 'large' | 'xl';

export interface ThemeOption {
  id: ThemeId;
  name: string;
  custom?: CustomTheme;
}

export const SETTINGS_STORAGE_KEY = 'crreader.aquila.settings.v1';
export const SETTINGS_VERSION = 2;
export const LAST_BOOK_KEY = 'crreader.aquila.lastBookId.v1';

export const COVER_GRID_CLASS: Record<CoverSize, string> = {
  compact: 'grid-cols-3 gap-x-4 gap-y-5 sm:grid-cols-5 md:grid-cols-7 lg:grid-cols-9',
  normal: 'grid-cols-2 gap-x-5 gap-y-6 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-7',
  large: 'grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5',
  xl: 'grid-cols-1 gap-x-7 gap-y-8 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4',
};

export const DEFAULT_SETTINGS: AquilaSettings = {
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

export const FONT_OPTIONS = [
  { label: 'Georgia', value: 'Georgia, "Times New Roman", serif' },
  { label: 'Palatino', value: '"Palatino Linotype", "Book Antiqua", Palatino, serif' },
  { label: 'Inter', value: 'Inter, system-ui, -apple-system, sans-serif' },
  { label: 'Consolas', value: 'Consolas, "Courier New", monospace' },
];

export const DEFAULT_TYPOGRAPHY: ReaderTypography = {
  fontFamily: FONT_OPTIONS[0].value,
  fontSizePx: 20,
  lineHeight: 1.8,
  marginPx: 44,
  horizontalMarginPx: 20,
  paragraphGapPx: 18,
  maxWidthPx: 820,
  textIndentPx: 0,
  textAlign: 'justify',
  flowMode: 'paginated',
  columns: 2,
  allowCopy: true,
};

export const BUILT_IN_THEME_META = [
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

export const LEGACY_THEME_MAP: Record<string, ThemeId> = {
  'aquila-turquoise': 'aquila-slate',
  'aquila-black': 'aquila-night',
  'aquila-white': 'aquila-ivory',
  'aquila-silver': 'aquila-paper',
  'aquila-amber': 'aquila-ember',
  'aquila-matcha': 'aquila-forest',
  'aquila-parchment': 'aquila-sepia',
};

export const NON_CHAPTER_LABELS = new Set([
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

export const MENU_SURFACE_CLASS =
  'rounded-xl border border-[var(--border)]/80 bg-[var(--bg-surface)]/95 backdrop-blur-md shadow-[0_18px_44px_rgba(0,0,0,0.42)]';

export const DEFAULT_CUSTOM_THEME_DRAFT: CustomTheme = {
  id: '',
  name: '',
  bg: '#141312',
  surface: '#1c1a18',
  card: '#24211e',
  text: '#efe9df',
  muted: '#a89f91',
  accent: '#e2b15d',
  border: '#342f2a',
};

export const INITIAL_BOOKS: BookRecord[] = [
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

export const withTimeout = async <T,>(
  promise: Promise<T>,
  ms: number,
  fallback: T
): Promise<T> => {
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
