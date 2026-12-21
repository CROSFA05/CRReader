export type ThemeId =
  | 'aquila-turquoise'
  | 'aquila-white'
  | 'aquila-silver'
  | 'aquila-sepia'
  | 'aquila-amber'
  | 'aquila-black'
  | 'aquila-nord'
  | 'aquila-obsidian'
  | 'aquila-matcha'
  | 'aquila-parchment'
  | (string & {});

export type FooterStatusMode =
  | 'pageOfTotal'
  | 'pagesLeft'
  | 'bookPercent'
  | 'chapter'
  | 'chapterPercent'
  | 'bookTitle';

export type LibraryTab = 'home' | 'all' | 'shelves' | 'completed' | 'settings';
export type SortField = 'updatedAt' | 'title' | 'author' | 'progress';
export type FlowMode = 'paginated' | 'scrolled';
export type HighlightColor = 'amber' | 'rose' | 'mint' | 'sky';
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
}

export interface BookRecord {
  id: string;
  bookHash: string;
  title: string;
  author: string;
  shelves: string[];
  favorite: boolean;
  progress: number;
  chapterIndex: number;
  locatorCfi: string;
  completed: boolean;
  updatedAt: string;
  deletedAt?: string;
  sampleText?: string;
  addedAt?: string;
  lastOpenedAt?: string;
}

export interface BookmarkRecord {
  id: string;
  bookHash: string;
  chapterIndex: number;
  cfi: string;
  label: string;
  createdAt: string;
  updatedAt?: string;
  deletedAt?: string;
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
}

export interface ReaderTypography {
  fontFamily: string;
  fontSizePx: number;
  lineHeight: number;
  marginPx: number;
  horizontalMarginPx: number;
  verticalMarginPx: number;
  paragraphGapPx: number;
  maxWidthPx: number;
  textIndentPx: number;
  textAlign: 'left' | 'justify';
  flowMode: FlowMode;
  columns: 1 | 2;
  allowCopy: boolean;
}

export interface AquilaSettings {
  overrideMargins: boolean;
  overrideAlignment: boolean;
  autoSingleColumnPortrait: boolean;
  ttsAutoScroll: boolean;
  ttsRate: number;
  searchEngine: SearchEngineId;
  dictionaryLang: string;
  pageTransition: PageTransitionMode;
  rememberLastBook: boolean;
  confirmDeleteBook: boolean;
  enhancedRendering: boolean;
  hyphenation: boolean;
  syncFolderLabel: string;
  driveEnabled: boolean;
  driveFolderName: string;
  showPageNavButtons: boolean;
  footerPrimaryMode: FooterStatusMode;
  footerShowPagesLeft: boolean;
  footerShowBookPercent: boolean;
  footerShowPageOfTotal: boolean;
  footerShowChapter: boolean;
  footerShowChapterPercent: boolean;
  footerShowBookTitle: boolean;
}