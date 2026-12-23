export type ThemeId =
  | 'aquila-obsidian'
  | 'aquila-slate'
  | 'aquila-nord'
  | 'aquila-forest'
  | 'aquila-lavender'
  | 'aquila-ember'
  | 'aquila-night'
  | 'aquila-paper'
  | 'aquila-ivory'
  | 'aquila-sepia'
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
export type FlowMode = 'paginated' | 'scroll';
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
  shelves: string[];
  favorite: boolean;
  progress: number;
  chapterIndex: number;
  locatorCfi: string;
  completed: boolean;
  pinned?: boolean;
  cloudSyncDisabled?: boolean;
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
  searchEngine: SearchEngineId;
  pageTransition: PageTransitionMode;
  rememberLastBook: boolean;
  confirmDeleteBook: boolean;
  hyphenation: boolean;
  syncFolderLabel: string;
  driveEnabled: boolean;
  driveFolderName: string;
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
}

export interface DriveSyncManifest {
  version: 1 | 2;
  deviceId: string;
  updatedAt: string;
  folderName: string;
  books: BookRecord[];
  annotations: AnnotationRecord[];
  customShelves?: string[];
  shelves?: ShelfRecord[];
  customThemes: CustomTheme[];
  themePrefs?: SyncedThemePrefs;
}

export interface DriveSyncAdapter {
  isConnected(): boolean;
  connect?(): Promise<void>;
  disconnect?(): Promise<void>;
  pullManifest(folderName: string): Promise<DriveSyncManifest | null>;
  pushManifest(folderName: string, manifest: DriveSyncManifest): Promise<void>;
  listEpubs?(folderName: string): Promise<string[]>;
  uploadEpub?(folderName: string, bookHash: string, data: ArrayBuffer): Promise<void>;
  downloadEpub?(folderName: string, bookHash: string): Promise<ArrayBuffer | null>;
  deleteEpub?(folderName: string, bookHash: string): Promise<void>;
  uploadCover?(folderName: string, bookHash: string, dataUrl: string): Promise<void>;
  downloadCover?(folderName: string, bookHash: string): Promise<string | null>;
}