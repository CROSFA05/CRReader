import type {
  AppearanceMode,
  CRReaderSettings,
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
  | 'about';

export type ReaderDrawerTab = 'toc' | 'notes';
export type NavKey = LibraryTab | 'favorites';
export type CoverSize = 'compact' | 'normal' | 'large' | 'xl';

export interface ThemeOption {
  id: ThemeId;
  name: string;
  custom?: CustomTheme;
}

export const SETTINGS_STORAGE_KEY = 'crreader.crreader.settings.v1';
export const SETTINGS_VERSION = 2;
export const LAST_BOOK_KEY = 'crreader.crreader.lastBookId.v1';

export const COVER_GRID_CLASS: Record<CoverSize, string> = {
  compact: 'grid-cols-3 gap-x-4 gap-y-5 sm:grid-cols-5 md:grid-cols-7 lg:grid-cols-9',
  normal: 'grid-cols-2 gap-x-5 gap-y-6 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-7',
  large: 'grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5',
  xl: 'grid-cols-1 gap-x-7 gap-y-8 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4',
};

export const APPEARANCE_OPTIONS: Array<{
  id: AppearanceMode;
  name: string;
  description: string;
}> = [
  {
    id: 'classic',
    name: 'Clásico',
    description: 'El aspecto de siempre, con profundidad, brillos y bordes suaves.',
  },
  {
    id: 'editorial',
    name: 'Editorial',
    description:
      'Inspirado en la revista impresa: tipografía serif, filetes, marcos rectos y composición tipográfica.',
  },
];

export const DEFAULT_SETTINGS: CRReaderSettings = {
  appearanceMode: 'classic',
  dictionaryEnabled: true,
  overrideMargins: true,
  overrideAlignment: false,
  autoSingleColumnPortrait: false,
  searchEngine: 'google',
  pageTransition: 'fade',
  rememberLastBook: false,
  confirmDeleteBook: true,
  hyphenation: true,
  footerPrimaryMode: 'pagesLeft',
  footerShowPageOfTotal: true,
  footerShowPagesLeft: true,
  footerShowBookPercent: true,
  footerShowChapter: false,
  footerShowChapterPercent: false,
  footerShowBookTitle: false,
  syncFolderLabel: 'Libros / EPUB',
  ttsAutoScroll: false,
  ttsRate: 1,
  enhancedRendering: false,
  readerShowProgressBar: true,
  readerShowFooter: true,
  readerShowChapterLabel: true,
  hideCompletedBooks: false,
  doubleClickFocusMode: false,
  descriptiveSelectionMenu: false,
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
  horizontalMarginPx: 20,
  verticalMarginPx: 24,
  paragraphGapPx: 18,
  maxWidthPx: 820,
  textIndentPx: 0,
  textAlign: 'justify',
  flowMode: 'paginated',
  columns: 2,
  allowCopy: true,
};

export const BUILT_IN_THEME_META = [
  { id: 'crreader-obsidian', name: 'Obsidiana' },
  { id: 'crreader-slate', name: 'Pizarra' },
  { id: 'crreader-nord', name: 'Nord' },
  { id: 'crreader-forest', name: 'Bosque' },
  { id: 'crreader-lavender', name: 'Lavanda' },
  { id: 'crreader-ember', name: 'Ámbar' },
  { id: 'crreader-night', name: 'Noche' },
  { id: 'crreader-paper', name: 'Papel' },
  { id: 'crreader-ivory', name: 'Marfil' },
  { id: 'crreader-sepia', name: 'Sepia' },
] as const satisfies readonly ThemeOption[];

export const LEGACY_THEME_MAP: Record<string, ThemeId> = {
  'crreader-turquoise': 'crreader-slate',
  'crreader-black': 'crreader-night',
  'crreader-white': 'crreader-ivory',
  'crreader-silver': 'crreader-paper',
  'crreader-amber': 'crreader-ember',
  'crreader-matcha': 'crreader-forest',
  'crreader-parchment': 'crreader-sepia',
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
  'cc-surface rounded-xl border border-[var(--border)]/80 bg-[var(--bg-surface)]/95 backdrop-blur-md shadow-[0_18px_44px_rgba(0,0,0,0.42)]';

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
