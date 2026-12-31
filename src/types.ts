export type ThemeId =
  | 'crreader-obsidian'
  | 'crreader-slate'
  | 'crreader-nord'
  | 'crreader-forest'
  | 'crreader-lavender'
  | 'crreader-ember'
  | 'crreader-night'
  | 'crreader-paper'
  | 'crreader-ivory'
  | 'crreader-sepia'
  | (string & {});

export type FooterStatusMode =
  | 'pageOfTotal'
  | 'pagesLeft'
  | 'bookPercent'
  | 'chapter'
  | 'chapterPercent'
  | 'bookTitle';

export type LibraryTab = 'home' | 'all' | 'shelves' | 'completed' | 'settings';
export type SortField =
  | 'updatedAt'
  | 'addedAt'
  | 'lastOpenedAt'
  | 'title'
  | 'author'
  | 'progress';
export type SortDirection = 'asc' | 'desc';
export type LibraryViewMode = 'grid' | 'list';
export type FlowMode = 'paginated' | 'scroll';
export type AppearanceMode = 'classic' | 'editorial';
export type HighlightColor = 'amber' | 'rose' | 'mint' | 'sky' | 'violet';
export type SearchEngineId = 'google' | 'duckduckgo' | 'wikipedia';
export type PageTransitionMode = 'none' | 'slide' | 'fade';

export interface CustomTheme {
  id: string;
  name: string;
  bg: string;
  surface: string;
  card: string;
  text: string;
  muted: string;
  accent: string;
  border: string;
  updatedAt?: string;
  deletedAt?: string;
}

export interface ShelfRecord {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export interface SyncedThemePrefs {
  libraryTheme: ThemeId;
  readerTheme: ThemeId;
  readerFollowLibrary: boolean;
  updatedAt: string;
}

export interface BookRecord {
  id: string;
  bookHash: string;
  title: string;
  author: string;
  description?: string;
  subjects?: string[];
  shelves: string[];
  favorite: boolean;
  progress: number;
  chapterIndex: number;
  locatorCfi: string;
  completed: boolean;
  pinned?: boolean;
  updatedAt: string;
  deletedAt?: string;
  addedAt?: string;
  lastOpenedAt?: string;
}

export interface AnnotationRecord {
  id: string;
  bookHash: string;
  chapterIndex: number;
  cfi: string;
  quote: string;
  note: string;
  color: HighlightColor;
  kind?: 'highlight' | 'note';
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
  offsetStart?: number;
  offsetEnd?: number;
}

export interface ReaderTypography {
  fontFamily: string;
  fontSizePx: number;
  lineHeight: number;
  horizontalMarginPx: number;
  verticalMarginPx: number;
  paragraphGapPx: number;
  maxWidthPx: number;
  textIndentPx: number;
  textAlign: 'left' | 'right' | 'justify';
  flowMode: FlowMode;
  columns: 1 | 2;
  allowCopy: boolean;
}

export interface CRReaderSettings {
  appearanceMode: AppearanceMode;
  dictionaryEnabled: boolean;
  overrideMargins: boolean;
  overrideAlignment: boolean;
  autoSingleColumnPortrait: boolean;
  searchEngine: SearchEngineId;
  pageTransition: PageTransitionMode;
  rememberLastBook: boolean;
  confirmDeleteBook: boolean;
  hyphenation: boolean;
  syncFolderLabel: string;
  footerPrimaryMode: FooterStatusMode;
  footerShowPagesLeft: boolean;
  footerShowBookPercent: boolean;
  footerShowPageOfTotal: boolean;
  footerShowChapter: boolean;
  footerShowChapterPercent: boolean;
  footerShowBookTitle: boolean;
  ttsAutoScroll: boolean;
  ttsRate: number;
  enhancedRendering: boolean;
  readerShowProgressBar: boolean;
  readerShowFooter: boolean;
  readerShowChapterLabel: boolean;
  hideCompletedBooks: boolean;
  doubleClickFocusMode: boolean;
  descriptiveSelectionMenu: boolean;
}

