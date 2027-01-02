import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { RefObject } from 'react';
import type {
  AnnotationRecord,
  CRReaderSettings,
  HighlightColor,
  ReaderTypography,
  ThemeId,
} from './types';
import * as CFI from './foliate-js/epubcfi.js';
import './foliate-js/view.js';
import { makeBook } from './foliate-js/view.js';
import { Overlayer } from './foliate-js/overlayer.js';
import { HIGHLIGHT_PALETTE, READER_HIGHLIGHT_CSS, normalizeHighlightColor, resolveHighlightColorName } from './readerHighlightStyles';
import { cfiToOffset, getDocTextRoot, getRangeTextOffset, getTextOffsetRangeInRoot, isExactRangeCfi, offsetToCfi, quoteMatchesAtOffsets } from './readerAnnotationDom';
import { enrichTocWithIndex } from './readerToc';
import { ScrolledReader, type ScrolledReaderHandle } from './ScrolledReader';
import { openExternalLink } from './externalLinks';

export interface TocEntry {
  label: string;
  href: string;
  index?: number;
  page?: number;
  subitems?: TocEntry[];
}

export interface ReaderSearchHit {
  cfi: string;
  sectionIndex?: number;
  excerpt: string;
  label?: string;
  offsetStart?: number;
  offsetEnd?: number;
}

export interface FoliateReaderStageHandle {
  goTo: (target: string | number) => Promise<void>;
  prev: () => Promise<void>;
  next: () => Promise<void>;
  getCurrentCfi: () => string;
  search: (query: string) => Promise<ReaderSearchHit[]>;
  clearSearch: () => void;
  showSearchHit: (hit: ReaderSearchHit) => Promise<void>;
  clearSelection: () => void;
  addAnnotation: (ann: {
    value: string;
    annotationId?: string;
    color?: HighlightColor;
    note?: string;
    offsetStart?: number;
    offsetEnd?: number;
    chapterIndex?: number;
  }) => Promise<void>;
  removeAnnotation: (value: string, annotationId?: string) => Promise<void>;
}

export interface FoliateReaderStageProps {
  epubData: ArrayBuffer;
  fileName: string;
  initialLocation?: string;
  initialChapterIndex?: number;
  initialProgress?: number;
  isMobile: boolean;
  isAndroid?: boolean;
  typography: ReaderTypography;
  settings: CRReaderSettings;
  themeId: ThemeId;
  themeBg: string;
  themeSurface: string;
  themeFg: string;
  themeAccent: string;
  themeBorder: string;
  highlights: AnnotationRecord[];
  focusMode: boolean;
  hideProgressBar?: boolean;
  mobileChromeVisible?: boolean;
  suppressTapUntilRef?: RefObject<number>;
  doubleClickFocusMode?: boolean;
  onToggleFocusMode: () => void;
  onReady?: (payload: { toc: TocEntry[]; sectionsCount: number }) => void;
  onStagePointerDown?: (centerRatio: number) => void;
  onReaderDocumentInteract?: (centerRatio: number) => void;
  onAnnotationClick?: (payload: { cfi?: string; annotationId?: string; clientX: number; clientY: number }) => void;
  onContextMenuRequest: (payload: {
    clientX: number;
    clientY: number;
    quote: string;
    cfi: string;
    sectionIndex: number;
    offsetStart?: number;
    offsetEnd?: number;
    selectionTop?: number;
    selectionBottom?: number;
  }) => void;
  onSelectionClear?: () => void;
  onLocationChange: (chapterIndex: number, progressPct: number, cfi: string) => void;
  onError?: (message: string) => void;
}

interface FoliateSection {
  href?: string;
  createDocument?: () => Promise<Document>;
}

interface FoliateBookLike {
  toc?: TocEntry[];
  sections?: FoliateSection[];
  getCfiFromRange?: (range: Range, sectionIndex?: number) => string | undefined;
  resolveCFI?: (cfi: string) => { index?: number } | null;
  resolveHref?: (href: string) => { index?: number; anchor?: unknown } | null;
}

type FoliateViewLike = HTMLElement & {
  lastLocation?: {
    cfi?: string;
    index?: number;
    page?: number;
    pages?: number;
  };
  getCFI?: (sectionIndex: number, range: Range) => string | undefined;
  open?: (book: unknown) => Promise<void>;
  init?: (options: { lastLocation?: string; showTextStart?: boolean }) => Promise<void>;
  goToFraction?: (frac: number) => Promise<void>;
  goLeft?: () => Promise<void>;
  goRight?: () => Promise<void>;
  search?: (options: { query: string }) => AsyncIterable<unknown>;
  clearSearch?: () => void;
  book?: FoliateBookLike;
  renderer?: {
    tagName?: string;
    setStyles?: (styles: string) => void;
    render?: () => void;
    getContents?: () => Array<{ doc?: Document; index?: number; overlayer?: unknown }>;
    scrollBy?: (dx: number, dy: number) => void;
    setAttribute?: (name: string, value: string) => void;
    goTo?: (target: { index: number; anchor?: unknown }) => Promise<void> | void;
  };
  addAnnotation?: (ann: { value: string; color?: string; note?: string; annotationId?: string; offsetStart?: number; offsetEnd?: number; chapterIndex?: number; quote?: string }) => Promise<void> | void;
  deleteAnnotation?: (ann: { value: string }) => Promise<void> | void;
  goTo?: (target: string | number) => Promise<void> | void;
  next?: () => Promise<void> | void;
  prev?: (distance?: number) => Promise<void> | void;
  close?: () => void;
};

const VALID_HIGHLIGHT_COLORS: HighlightColor[] = ['amber', 'rose', 'mint', 'sky', 'violet'];
const MAX_SEARCH_HITS = 40;

interface CssHighlightLike {
  add: (range: Range) => void;
  delete: (range: Range) => void;
}

interface CssHighlightRegistryLike {
  get: (key: string) => CssHighlightLike | undefined;
  set: (key: string, value: CssHighlightLike) => void;
  delete: (key: string) => void;
}

interface CssHighlightRecord {
  doc: Document;
  key: string;
  range: Range;
  highlight: CssHighlightLike;
}

type CssHighlightWindow = Window & {
  Highlight?: new (...ranges: Range[]) => CssHighlightLike;
  CSS?: { highlights?: CssHighlightRegistryLike };
};

function getCssHighlightRegistry(doc: Document | null | undefined): {
  registry: CssHighlightRegistryLike;
  HighlightCtor: new (...ranges: Range[]) => CssHighlightLike;
} | null {
  const win = doc?.defaultView as CssHighlightWindow | null;
  const registry = win?.CSS?.highlights;
  const HighlightCtor = win?.Highlight;
  if (!win || !registry || typeof HighlightCtor !== 'function') return null;
  return { registry, HighlightCtor };
}

function removeCssHighlightRecord(
  records: Map<string, CssHighlightRecord>,
  value: string
) {
  const record = records.get(value);
  if (!record) return;
  records.delete(value);
  try {
    record.highlight.delete(record.range);
    const stillUsed = Array.from(records.values()).some(
      (item) => item.doc === record.doc && item.key === record.key
    );
    if (!stillUsed) {
      getCssHighlightRegistry(record.doc)?.registry.delete(record.key);
    }
  } catch {
    // The document may already be detached; nothing else to clean up.
  }
}

function resolveHighlightColor(color?: HighlightColor | string): HighlightColor {
  if (color && (VALID_HIGHLIGHT_COLORS as string[]).includes(color)) {
    return color as HighlightColor;
  }
  return 'amber';
}

function getPaletteEntry(color?: HighlightColor | string) {
  const safe = resolveHighlightColor(color);
  const entry = HIGHLIGHT_PALETTE[safe];
  return {
    safe,
    hex: entry.hex,
    rgba: entry.rgba,
    fg: entry.fg,
    fillOpacity: entry.fillOpacity,
  };
}

function clampVerticalMarginPx(typography: ReaderTypography, overrideMargins: boolean): number {
  if (!overrideMargins) return 0;
  const value = Number(typography.verticalMarginPx);
  return Number.isFinite(value) ? Math.max(0, Math.min(60, value)) : 24;
}

function getReaderLayoutMetrics({
  typography,
  overrideMargins,
  effectiveColumns,
  isMobile,
  containerWidth,
}: {
  typography: ReaderTypography;
  overrideMargins: boolean;
  effectiveColumns: 1 | 2;
  isMobile: boolean;
  containerWidth: number;
}): { horizontalPercent: number; maxInlineSize: number } {
  const readerWidth =
    containerWidth > 0 ? containerWidth : isMobile ? window.innerWidth : 1000;
  const horizontalPercent = overrideMargins
    ? Math.min(40, Math.max(-20, (typography.horizontalMarginPx / readerWidth) * 100))
    : 0;
  const maxInlineSize = isMobile
    ? Math.max(200, readerWidth - 2)
    : effectiveColumns === 2
      ? Math.max(200, Math.min(typography.maxWidthPx, Math.floor(readerWidth / 2) - 20))
      : typography.maxWidthPx;
  return { horizontalPercent, maxInlineSize };
}

function applyReaderLayoutToRenderer(
  renderer: { setAttribute?: (name: string, value: string) => void },
  metrics: { horizontalPercent: number; maxInlineSize: number },
  effectiveColumns: 1 | 2
) {
  renderer.setAttribute?.('flow', 'paginated');
  renderer.setAttribute?.('margin', '2.5rem');
  renderer.setAttribute?.('gap', `${metrics.horizontalPercent}%`);
  renderer.setAttribute?.('max-inline-size', String(metrics.maxInlineSize));
  renderer.setAttribute?.('max-column-count', String(effectiveColumns));
}

function buildReaderDocumentCss({
  typography,
  overrideMargins,
  overrideAlignment,
  hyphenation,
  bg,
  fg,
  accent,
}: {
  typography: ReaderTypography;
  overrideMargins: boolean;
  overrideAlignment: boolean;
  hyphenation: boolean;
  bg: string;
  fg: string;
  accent: string;
}): string {
  return `
    :root {
      font-family: ${typography.fontFamily} !important;
      font-size: ${typography.fontSizePx}px !important;
      line-height: ${typography.lineHeight} !important;
      color: ${fg} !important;
      background: ${bg} !important;
    }
    body {
      color: ${fg} !important;
      background: ${bg} !important;
      ${overrideAlignment ? `text-align: ${typography.textAlign ?? 'justify'} !important;` : ''}
      overflow-wrap: break-word !important;
      word-break: normal !important;
      hyphens: ${hyphenation ? 'auto' : 'none'} !important;
      ${
        overrideMargins && typography.horizontalMarginPx < 0
          ? `margin-left: ${typography.horizontalMarginPx}px !important;
             margin-right: ${typography.horizontalMarginPx}px !important;
             width: calc(100% - ${typography.horizontalMarginPx * 2}px) !important;
             padding: 0 !important;
             padding-top: ${clampVerticalMarginPx(typography, overrideMargins)}px !important;
             padding-bottom: ${clampVerticalMarginPx(typography, overrideMargins)}px !important;`
          : `margin: 0 !important;
             padding: ${overrideMargins ? `${clampVerticalMarginPx(typography, overrideMargins)}px ${typography.horizontalMarginPx}px` : '0'} !important;`
      }
      box-sizing: border-box !important;
    }
    body, body * {
      color: ${fg} !important;
      line-height: ${typography.lineHeight} !important;
    }
    h1, h2, h3, h4, h5, h6 {
      text-align: center !important;
      text-indent: 0 !important;
      font-weight: 700 !important;
    }
    ${overrideAlignment ? `
    body p, body li, body blockquote, body dd, body dt, body div {
      text-align: ${typography.textAlign ?? 'justify'} !important;
    }` : ''}
    body *:not(mark):not([data-cr-highlight="true"]) {
      background-color: transparent !important;
    }
    a, a * {
      color: ${accent} !important;
    }
    mark, mark *, [data-cr-highlight="true"], [data-cr-highlight="true"] * {
      color: inherit !important;
    }
    p {
      margin-bottom: ${typography.paragraphGapPx}px !important;
      text-indent: ${typography.textIndentPx}px !important;
    }
    img, svg, video, canvas {
      max-width: 100% !important;
      height: auto !important;
      max-height: 100% !important;
      object-fit: contain;
    }
  `;
}

function applyTocPagesByHref(
  items: TocEntry[],
  pagesByHref: Map<string, number>
): TocEntry[] {
  return items.map((item) => {
    const page = item.href ? pagesByHref.get(item.href) : undefined;
    const next: TocEntry = page ? { ...item, page } : { ...item };
    if (Array.isArray(item.subitems) && item.subitems.length) {
      next.subitems = applyTocPagesByHref(item.subitems, pagesByHref);
    }
    return next;
  });
}

interface TocMeasureEntry {
  book: FoliateBookLike;
  view: FoliateViewLike;
  ready: Promise<void>;
}

interface TocTarget {
  item: TocEntry;
  index: number;
  anchor: unknown;
}

function resolveCssValue(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  if (!trimmed.startsWith('var(')) return trimmed;
  const match = trimmed.match(/var\(\s*([^,)]+)/);
  const variableName = match?.[1]?.trim();
  if (!variableName) return fallback;
  const resolved = getComputedStyle(document.documentElement)
    .getPropertyValue(variableName)
    .trim();
  return resolved || fallback;
}

function resolveThemeColorsAfterPaint(
  themeBg: string,
  themeFg: string,
  themeAccent: string
): Promise<{ bg: string; fg: string; accent: string }> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => {
      resolve({
        bg: resolveCssValue(themeBg, '#111215'),
        fg: resolveCssValue(themeFg, '#f0ece4'),
        accent: resolveCssValue(themeAccent, '#e3b362'),
      });
    });
  });
}

function isDarkColor(color: string): boolean {
  const hex = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)?.[1];
  if (!hex) return false;
  const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return r * 299 + g * 587 + b * 114 < 128000;
}

function formatSearchExcerpt(excerpt: unknown): string {
  if (typeof excerpt === 'string') return excerpt.replace(/\s+/g, ' ').trim();
  if (excerpt && typeof excerpt === 'object') {
    const obj = excerpt as { pre?: string; match?: string; post?: string };
    return `${obj.pre ?? ''}${obj.match ?? ''}${obj.post ?? ''}`.replace(/\s+/g, ' ').trim();
  }
  return '';
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.floor(value)));
}

function injectHighlightStylesIntoDoc(doc: Document | ShadowRoot | null | undefined) {
  if (!doc) return;
  const styleId = 'cr-reader-highlight-css';
  const existing = doc.querySelector?.(`#${styleId}`) as HTMLStyleElement | null;
  if (existing) {
    if (existing.textContent !== READER_HIGHLIGHT_CSS) {
      existing.textContent = READER_HIGHLIGHT_CSS;
    }
    return;
  }
  const style = document.createElement('style');
  style.id = styleId;
  style.textContent = READER_HIGHLIGHT_CSS;
  if ('head' in doc && doc.head) {
    doc.head.appendChild(style);
  } else {
    doc.appendChild(style);
  }
}

function applyOverlayOpacity(target: Document | SVGElement | null | undefined) {
  if (!target) return;
  const svgs: SVGSVGElement[] = [];
  if (target instanceof SVGElement) {
    if (target.tagName.toLowerCase() === 'svg') svgs.push(target as unknown as SVGSVGElement);
  } else {
    target
      .querySelectorAll('svg[data-cr-overlay], svg.foliate-overlayer, svg[part="overlayer"]')
      .forEach((node) => svgs.push(node as SVGSVGElement));
  }
  svgs.forEach((svg) => {
    svg.setAttribute('data-cr-overlay', 'true');
    svg.style.mixBlendMode = 'normal';
    svg.style.opacity = '1';
    svg.style.setProperty('--overlayer-highlight-opacity', '1');
    svg.style.setProperty('--overlayer-highlight-blend-mode', 'normal');
    svg.querySelectorAll('g').forEach((gNode) => {
      const g = gNode as SVGGElement;
      g.style.opacity = '1';
      g.style.mixBlendMode = 'normal';
    });
    svg.querySelectorAll('rect, path, polygon').forEach((el) => {
      const shape = el as SVGElement;
      shape.style.mixBlendMode = 'normal';
      shape.style.fillOpacity = '1';
    });
  });
}

function applyReaderThemeToDoc(
  doc: Document | null | undefined,
  bg: string,
  fg: string,
  accent: string,
  typography: ReaderTypography,
  overrideMargins: boolean
) {
  if (!doc) return;
  const styleId = 'cr-reader-theme-css';
  const css = `
    :root, html, body {
      background: ${bg} !important;
      color: ${fg} !important;
      color-scheme: ${isDarkColor(bg) ? 'dark' : 'light'} !important;
      font-family: ${typography.fontFamily} !important;
      font-size: ${typography.fontSizePx}px !important;
      line-height: ${typography.lineHeight} !important;
      -webkit-touch-callout: none !important;
      -webkit-user-select: text !important;
      user-select: text !important;
    }
    body, body * {
      color: ${fg} !important;
      -webkit-text-fill-color: ${fg} !important;
      text-shadow: none !important;
    }
    body *:not(mark):not([data-cr-highlight="true"]) {
      background-color: transparent !important;
    }
    h1, h2, h3, h4, h5, h6 {
      font-weight: 700 !important;
      text-align: center !important;
      text-indent: 0 !important;
    }
    a, a * {
      color: ${accent} !important;
      -webkit-text-fill-color: ${accent} !important;
    }
    mark, mark *, [data-cr-highlight="true"], [data-cr-highlight="true"] * {
      -webkit-text-fill-color: inherit !important;
    }
    p {
      margin-bottom: ${typography.paragraphGapPx}px !important;
      text-indent: ${typography.textIndentPx}px !important;
    }
    body {
      ${
        overrideMargins && typography.horizontalMarginPx < 0
          ? `margin-left: ${typography.horizontalMarginPx}px !important;
             margin-right: ${typography.horizontalMarginPx}px !important;
             width: calc(100% - ${typography.horizontalMarginPx * 2}px) !important;
             padding: 0 !important;
             padding-top: ${clampVerticalMarginPx(typography, overrideMargins)}px !important;
             padding-bottom: ${clampVerticalMarginPx(typography, overrideMargins)}px !important;`
          : `margin: 0 !important;
             padding: ${overrideMargins ? `${clampVerticalMarginPx(typography, overrideMargins)}px ${typography.horizontalMarginPx}px` : '0'} !important;`
      }
      box-sizing: border-box !important;
    }
    img, svg, video, canvas {
      max-width: 100% !important;
      height: auto !important;
      max-height: 100% !important;
      object-fit: contain;
    }
  `;
  let style = doc.querySelector?.(`#${styleId}`) as HTMLStyleElement | null;
  if (!style) {
    style = doc.createElement('style');
    style.id = styleId;
    (doc.head ?? doc.documentElement).appendChild(style);
  }
  if (style.textContent !== css) style.textContent = css;

  doc.documentElement.style.setProperty('background', bg, 'important');
  doc.documentElement.style.setProperty('color', fg, 'important');
  doc.documentElement.style.setProperty('font-family', typography.fontFamily, 'important');
  doc.documentElement.style.setProperty('font-size', `${typography.fontSizePx}px`, 'important');
  doc.documentElement.style.setProperty('line-height', String(typography.lineHeight), 'important');
  if (doc.body) {
    doc.body.style.setProperty('background', bg, 'important');
    doc.body.style.setProperty('color', fg, 'important');
    doc.body.style.setProperty('font-family', typography.fontFamily, 'important');
    doc.body.style.setProperty('font-size', `${typography.fontSizePx}px`, 'important');
    doc.body.style.setProperty('line-height', String(typography.lineHeight), 'important');
    if (overrideMargins && typography.horizontalMarginPx < 0) {
      doc.body.style.setProperty('margin-left', `${typography.horizontalMarginPx}px`, 'important');
      doc.body.style.setProperty('margin-right', `${typography.horizontalMarginPx}px`, 'important');
      doc.body.style.setProperty(
        'width',
        `calc(100% - ${typography.horizontalMarginPx * 2}px)`,
        'important'
      );
      doc.body.style.setProperty('padding', '0', 'important');
      doc.body.style.setProperty(
        'padding-top',
        `${clampVerticalMarginPx(typography, overrideMargins)}px`,
        'important'
      );
      doc.body.style.setProperty(
        'padding-bottom',
        `${clampVerticalMarginPx(typography, overrideMargins)}px`,
        'important'
      );
    } else {
      doc.body.style.setProperty('margin', '0', 'important');
      doc.body.style.setProperty(
        'padding',
        overrideMargins
          ? `${clampVerticalMarginPx(typography, overrideMargins)}px ${typography.horizontalMarginPx}px`
          : '0',
        'important'
      );
      doc.body.style.removeProperty('width');
    }
  }

  const TEXT_SELECTOR =
    'p, li, blockquote, h1, h2, h3, h4, h5, h6, dt, dd, figcaption, caption, td, th, em, strong, i, b, u, s, small, sub, sup, span, div';
  const SKIP_SELECTOR =
    'mark, [data-cr-highlight="true"], a, img, svg, video, canvas, table, pre, code, figure, math';

  doc.querySelectorAll<HTMLElement>(TEXT_SELECTOR).forEach((element) => {
    if (element.closest(SKIP_SELECTOR)) return;
    element.style.setProperty('color', fg, 'important');
    element.style.setProperty('-webkit-text-fill-color', fg, 'important');
  });
  doc.querySelectorAll<HTMLElement>('a').forEach((element) => {
    element.style.setProperty('color', accent, 'important');
    element.style.setProperty('-webkit-text-fill-color', accent, 'important');
  });
  doc.querySelectorAll<HTMLElement>('p').forEach((element) => {
    element.style.setProperty('margin-bottom', `${typography.paragraphGapPx}px`, 'important');
  });
  doc.querySelectorAll<HTMLElement>('mark, [data-cr-highlight="true"]').forEach((element) => {
    element.style.removeProperty('color');
    element.style.removeProperty('-webkit-text-fill-color');
  });
}

function extractExactSelectionCfi(
  view: FoliateViewLike | null,
  doc: Document,
  sectionIndex: number,
  explicitCfi?: string
): string {
  const trimmed = (explicitCfi ?? '').trim();
  if (isExactRangeCfi(trimmed)) return trimmed;
  const sel = doc.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return '';
  const range = sel.getRangeAt(0).cloneRange();
  if (range.collapsed) return '';
  const cfi =
    view?.getCFI?.(sectionIndex, range)?.trim() ??
    view?.book?.getCfiFromRange?.(range, sectionIndex)?.trim() ??
    CFI.joinIndir(CFI.fake.fromIndex(sectionIndex), CFI.fromRange(range)).trim();
  return isExactRangeCfi(cfi) ? cfi : '';
}

export const FoliateReaderStage = forwardRef<FoliateReaderStageHandle, FoliateReaderStageProps>(
  function FoliateReaderStage(
    {
      epubData,
      fileName,
      initialLocation = '',
      initialChapterIndex = 0,
      initialProgress = 0,
      isMobile,
      isAndroid = false,
      typography,
      settings,
      themeId,
      themeBg,
      themeSurface,
      themeFg,
      themeAccent,
      themeBorder,
      highlights,
      focusMode,
      hideProgressBar = false,
      mobileChromeVisible,
      suppressTapUntilRef,
      doubleClickFocusMode = false,
      onToggleFocusMode,
      onReady,
      onStagePointerDown,
      onReaderDocumentInteract,
      onAnnotationClick,
      onContextMenuRequest,
      onSelectionClear,
      onLocationChange,
      onError,
    },
    ref
  ) {
    const [chapterIndex, setChapterIndex] = useState<number>(initialChapterIndex);
    const [totalSections, setTotalSections] = useState<number>(1);
    const [chapterPage, setChapterPage] = useState<number>(1);
    const [chapterTotalPages, setChapterTotalPages] = useState<number>(1);
    const [overallProgress, setOverallProgress] = useState<number>(clampPct(initialProgress));
    const [progressDragRatio, setProgressDragRatio] = useState<number | null>(null);
    const progressDragActiveRef = useRef(false);
    const [knownCfi, setKnownCfi] = useState<string>(initialLocation || '');
    const [currentTocLabel, setCurrentTocLabel] = useState<string>('');
    const [loadedDocsVersion, setLoadedDocsVersion] = useState<number>(0);
    const [layoutVersion, setLayoutVersion] = useState<number>(0);
    const [isPortrait, setIsPortrait] = useState<boolean>(() =>
      typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false
    );
    const [foliateBook, setFoliateBook] = useState<FoliateBookLike | null>(null);

    const viewRef = useRef<FoliateViewLike | null>(null);
    const viewElementRef = useRef<HTMLElement | null>(null);
    const foliateBookRef = useRef<FoliateBookLike | null>(null);
    const scrollContainerRef = useRef<HTMLDivElement | null>(null);
    const transitionTargetRef = useRef<HTMLDivElement | null>(null);
    const transitionTimerRef = useRef<number | null>(null);
    const transitionRafRef = useRef<number | null>(null);
    const transitionClassRef = useRef<string>('');
    const applyTransitionClass = useCallback((next: string) => {
      const el = transitionTargetRef.current;
      if (!el) return;
      const prev = transitionClassRef.current;
      if (prev) prev.split(/\s+/).filter(Boolean).forEach((c) => el.classList.remove(c));
      transitionClassRef.current = next;
      if (next) {
        // force reflow so the animation restarts reliably
        void el.offsetWidth;
        next.split(/\s+/).filter(Boolean).forEach((c) => el.classList.add(c));
      }
    }, []);
    const stagePointerRef = useRef<{
      id: number;
      x: number;
      y: number;
      ratio: number;
    } | null>(null);
    const docCleanupsRef = useRef<Array<() => void>>([]);
    const appliedHighlightsRef = useRef<Set<string>>(new Set());
    const highlightsRef = useRef(highlights);
    useEffect(() => {
      highlightsRef.current = highlights;
    }, [highlights]);
    const paginatedCssHighlightsRef = useRef<Map<string, CssHighlightRecord>>(new Map());
    const searchRunIdRef = useRef<number>(0);
    const searchHitRef = useRef<{ value: string; annotationId: string } | null>(null);
    const scrolledReaderRef = useRef<ScrolledReaderHandle | null>(null);
    const tocMeasureRef = useRef<TocMeasureEntry | null>(null);
    const tocMeasureRunIdRef = useRef<number>(0);
    const tocPagesByHrefRef = useRef<Map<string, number>>(new Map());

    const currentCfiRef = useRef<string>(initialLocation || '');
    const initialLocationRef = useRef<string>(initialLocation || '');
    const initialChapterIndexRef = useRef<number>(initialChapterIndex);
    const chapterIndexRef = useRef<number>(initialChapterIndex);
    const totalSectionsRef = useRef<number>(1);
    const overallProgressRef = useRef<number>(clampPct(initialProgress));
    const isScrollModeRef = useRef(false);
    const wasScrollModeRef = useRef(false);
    const isMobileUiRef = useRef(isMobile);
    const lastAnnotationTapAtRef = useRef(0);

    const onReadyRef = useRef(onReady);
    const onLocationChangeRef = useRef(onLocationChange);
    const onContextMenuRequestRef = useRef(onContextMenuRequest);
    const onSelectionClearRef = useRef(onSelectionClear);
    const onReaderDocumentInteractRef = useRef(onReaderDocumentInteract);
    const onAnnotationClickRef = useRef(onAnnotationClick);
    const onToggleFocusModeRef = useRef(onToggleFocusMode);
    const onErrorRef = useRef(onError);

    useEffect(() => {
      onErrorRef.current = onError;
    }, [onError]);

    useEffect(() => {
      isMobileUiRef.current = isMobile;
    }, [isMobile]);

    useEffect(() => {
      onReadyRef.current = onReady;
    }, [onReady]);
    useEffect(() => {
      onLocationChangeRef.current = onLocationChange;
    }, [onLocationChange]);
    useEffect(() => {
      onContextMenuRequestRef.current = onContextMenuRequest;
    }, [onContextMenuRequest]);
    useEffect(() => {
      onSelectionClearRef.current = onSelectionClear;
    }, [onSelectionClear]);
    useEffect(() => {
      onReaderDocumentInteractRef.current = onReaderDocumentInteract;
    }, [onReaderDocumentInteract]);

    useEffect(() => {
      onAnnotationClickRef.current = onAnnotationClick;
    }, [onAnnotationClick]);
    useEffect(() => {
      onToggleFocusModeRef.current = onToggleFocusMode;
    }, [onToggleFocusMode]);
    useEffect(() => {
      chapterIndexRef.current = chapterIndex;
    }, [chapterIndex]);
    useEffect(() => {
      totalSectionsRef.current = totalSections;
    }, [totalSections]);
    useEffect(() => {
      overallProgressRef.current = overallProgress;
    }, [overallProgress]);

    useEffect(() => {
      const updateOrientation = () => {
        setIsPortrait(window.innerHeight > window.innerWidth);
      };
      window.addEventListener('resize', updateOrientation);
      return () => window.removeEventListener('resize', updateOrientation);
    }, []);

    const { overrideMargins, overrideAlignment, hyphenation, pageTransition, autoSingleColumnPortrait } =
      settings;
    const effectiveColumns: 1 | 2 = isMobile
      ? 1
      : autoSingleColumnPortrait && isPortrait
        ? 1
        : typography.columns;

    const isScrollMode = typography.flowMode === 'scroll';

    useEffect(() => {
      isScrollModeRef.current = isScrollMode;
    }, [isScrollMode]);

    const handleScrolledReady = useCallback(
      (payload: { toc: TocEntry[]; sectionsCount: number }) => {
        onReadyRef.current?.({
          toc: applyTocPagesByHref(payload.toc, tocPagesByHrefRef.current),
          sectionsCount: payload.sectionsCount,
        });
      },
      []
    );

    const handleScrolledLocationChange = useCallback(
      (nextChapter: number, progressPct: number, cfi: string) => {
        const total = Math.max(1, totalSectionsRef.current);
        const safeChapter = Math.max(
          0,
          Math.min(total - 1, Math.floor(Number(nextChapter)) || 0)
        );
        const safePct = clampPct(progressPct);
        if (chapterIndexRef.current !== safeChapter) {
          chapterIndexRef.current = safeChapter;
          setChapterIndex(safeChapter);
        }
        const cleanCfi = (cfi || '').trim();
        if (cleanCfi) {
          currentCfiRef.current = cleanCfi;
          setKnownCfi((prev) => (prev === cleanCfi ? prev : cleanCfi));
        }
        overallProgressRef.current = safePct;
        setOverallProgress(safePct);
        onLocationChangeRef.current(safeChapter, safePct, cleanCfi || currentCfiRef.current);
      },
      []
    );

    const currentChapterLabel = useMemo(() => {
      const clean = currentTocLabel.replace(/\s+/g, ' ').trim();
      if (
        clean &&
        clean.length >= 2 &&
        !/^(xhtml|text|ops|oebps|chapter|section)?[-_ ]?\d{1,3}\.(x?html?|xml)$/i.test(clean) &&
        !/^cap(?:ítulo)?\s+\d+/i.test(clean)
      ) {
        return clean;
      }
      return '';
    }, [currentTocLabel]);

    const syncAllLoadedDocs = useCallback(() => {
      const contents = viewRef.current?.renderer?.getContents?.() ?? [];
      for (const item of contents) {
        injectHighlightStylesIntoDoc(item.doc);
        const overlayerSvg = (item as any)?.overlayer?.element as SVGElement | undefined;
        if (overlayerSvg) applyOverlayOpacity(overlayerSvg);
        applyOverlayOpacity(item.doc);
      }
    }, []);

    const clearSelectionNow = useCallback(() => {
      window.getSelection()?.removeAllRanges();
      const contents = viewRef.current?.renderer?.getContents?.() ?? [];
      for (const item of contents) {
        item.doc?.getSelection()?.removeAllRanges();
      }
    }, []);

    const lastTransitionAtRef = useRef(0);
    const triggerPageTransition = useCallback((direction: 1 | -1 = 1) => {
      if (pageTransition === 'none') {
        applyTransitionClass('');
        return;
      }
      const now = Date.now();
      // When flipping quickly, drop animation so pages never blend/ghost.
      if (now - lastTransitionAtRef.current < 180) {
        if (transitionRafRef.current !== null) {
          window.cancelAnimationFrame(transitionRafRef.current);
          transitionRafRef.current = null;
        }
        if (transitionTimerRef.current !== null) {
          window.clearTimeout(transitionTimerRef.current);
          transitionTimerRef.current = null;
        }
        applyTransitionClass('');
        return;
      }
      lastTransitionAtRef.current = now;
      const next =
        isAndroid || pageTransition === 'fade'
          ? 'chapter-transition-fade'
          : pageTransition === 'slide'
            ? (direction > 0 ? 'chapter-transition-slide-next' : 'chapter-transition-slide-prev')
            : 'chapter-transition-fade';

      if (transitionRafRef.current !== null) {
        window.cancelAnimationFrame(transitionRafRef.current);
        transitionRafRef.current = null;
      }
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
        transitionTimerRef.current = null;
      }
      // Restart cleanly without a React render gap (prevents flicker).
      applyTransitionClass('');
      transitionRafRef.current = window.requestAnimationFrame(() => {
        transitionRafRef.current = null;
        applyTransitionClass(next);
        transitionTimerRef.current = window.setTimeout(() => {
          applyTransitionClass('');
          transitionTimerRef.current = null;
        }, isAndroid ? 220 : 320);
      });
    }, [pageTransition, applyTransitionClass, isAndroid]);

    useEffect(
      () => () => {
        if (transitionRafRef.current !== null) {
          window.cancelAnimationFrame(transitionRafRef.current);
          transitionRafRef.current = null;
        }
        if (transitionTimerRef.current !== null) {
          window.clearTimeout(transitionTimerRef.current);
          transitionTimerRef.current = null;
        }
      },
      []
    );

    const prevPageRef = useRef<{ chapter: number; page: number } | null>(null);
    useEffect(() => {
      if (isScrollMode) {
        prevPageRef.current = { chapter: chapterIndex, page: chapterPage };
        return;
      }
      const prev = prevPageRef.current;
      prevPageRef.current = { chapter: chapterIndex, page: chapterPage };
      if (!prev) return;
      if (prev.chapter === chapterIndex && prev.page === chapterPage) return;
      const dir =
        chapterIndex !== prev.chapter
          ? (chapterIndex > prev.chapter ? 1 : -1)
          : (chapterPage > prev.page ? 1 : -1);
      triggerPageTransition(dir);
    }, [chapterIndex, chapterPage, isScrollMode, triggerPageTransition]);

    const goToChapter = useCallback(
      async (nextIdx: number, targetCfi = '') => {
        const count = Math.max(1, totalSectionsRef.current);
        const clamped = Math.max(0, Math.min(count - 1, nextIdx));
        clearSelectionNow();
        setChapterIndex(clamped);
        chapterIndexRef.current = clamped;
        setChapterPage(1);

        if (targetCfi && viewRef.current?.goTo) {
          await viewRef.current.goTo(targetCfi);
        } else if (viewRef.current?.goTo) {
          await viewRef.current.goTo(clamped);
        }

        if (scrollContainerRef.current) {
          scrollContainerRef.current.scrollTop = 0;
          scrollContainerRef.current.scrollLeft = 0;
        }
        window.requestAnimationFrame(() => syncAllLoadedDocs());
      },
      [clearSelectionNow, syncAllLoadedDocs]
    );

    const handlePrev = useCallback(async () => {
      (window as any).__crreaderLastSwipeAt = Date.now();
      if (isScrollMode && scrolledReaderRef.current) {
        await scrolledReaderRef.current.prev();
        return;
      }
      if (viewRef.current?.prev) {
        await viewRef.current.prev();
        return;
      }
      if (viewRef.current?.goLeft) {
        await viewRef.current.goLeft();
        return;
      }
      await goToChapter(chapterIndexRef.current - 1);
    }, [goToChapter, isScrollMode]);

    const handleNext = useCallback(async () => {
      (window as any).__crreaderLastSwipeAt = Date.now();
      if (isScrollMode && scrolledReaderRef.current) {
        await scrolledReaderRef.current.next();
        return;
      }
      if (viewRef.current?.next) {
        await viewRef.current.next();
        return;
      }
      if (viewRef.current?.goRight) {
        await viewRef.current.goRight();
        return;
      }
      await goToChapter(chapterIndexRef.current + 1);
    }, [goToChapter, isScrollMode]);

    useEffect(() => {
      const onHostKeyDown = (event: KeyboardEvent) => {
        const target = event.target as HTMLElement | null;
        if (
          target?.closest('input, textarea, select, [contenteditable="true"]') ||
          event.ctrlKey ||
          event.metaKey ||
          event.altKey
        ) {
          return;
        }
        if (target?.closest('foliate-view')) return;
        if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
          event.preventDefault();
          void handlePrev();
        } else if (event.key === 'ArrowRight' || event.key === 'PageDown' || event.key === ' ') {
          event.preventDefault();
          void handleNext();
        }
      };
      window.addEventListener('keydown', onHostKeyDown, true);
      return () => window.removeEventListener('keydown', onHostKeyDown, true);
    }, [handlePrev, handleNext]);

    useImperativeHandle(
      ref,
      () => ({
        goTo: async (target) => {
          if (isScrollMode && scrolledReaderRef.current) {
            await scrolledReaderRef.current.goTo(target);
            return;
          }
          const bookSections = foliateBookRef.current?.sections ?? [];
          if (typeof target === 'number') {
            await goToChapter(target);
            return;
          }
          const clean = target.trim();
          if (!clean) return;

          if (clean.startsWith('epubcfi(') && viewRef.current?.goTo) {
            try {
              await viewRef.current.goTo(clean);
              window.requestAnimationFrame(() => syncAllLoadedDocs());
            } catch (error) {
              console.warn('No se pudo navegar al CFI', error);
              await viewRef.current.goTo(chapterIndexRef.current);
            }
            return;
          }

          const hrefBase = clean.split('#')[0]?.toLowerCase() ?? '';
          const idx = bookSections.findIndex((s) => {
            const href = s?.href ?? '';
            return (
              href.toLowerCase() === clean.toLowerCase() ||
              Boolean(hrefBase && href.toLowerCase().endsWith(hrefBase))
            );
          });
          if (idx >= 0 && viewRef.current?.goTo) {
            await viewRef.current.goTo(clean);
            window.requestAnimationFrame(() => syncAllLoadedDocs());
            return;
          }

          if (viewRef.current?.goTo) {
            try {
              await viewRef.current.goTo(clean);
            } catch {
              const fallbackIdx = bookSections.findIndex((sec) =>
                String(sec?.href ?? '').includes(clean)
              );
              if (fallbackIdx >= 0) await viewRef.current.goTo(fallbackIdx);
            }
            window.requestAnimationFrame(() => syncAllLoadedDocs());
          }
        },
        getCurrentCfi: () => {
          if (isScrollMode && scrolledReaderRef.current) {
            return scrolledReaderRef.current.getCurrentCfi();
          }
          const current = currentCfiRef.current.trim();
          if (current) return current;
          const last = viewRef.current?.lastLocation?.cfi?.trim() ?? '';
          if (last) return last;
          const activeSec = foliateBookRef.current?.sections?.[chapterIndexRef.current];
          return activeSec?.href?.trim() ?? '';
        },
        prev: async () => {
          if (isScrollMode && scrolledReaderRef.current) {
            await scrolledReaderRef.current.prev();
            return;
          }
          await handlePrev();
        },
        next: async () => {
          if (isScrollMode && scrolledReaderRef.current) {
            await scrolledReaderRef.current.next();
            return;
          }
          await handleNext();
        },
        search: async (query) => {
          if (isScrollMode && scrolledReaderRef.current) {
            const hits = await scrolledReaderRef.current.search(query);
            return hits.map((h) => ({
              cfi: h.cfi,
              sectionIndex: h.sectionIndex,
              excerpt: h.excerpt,
              offsetStart: h.offsetStart,
              offsetEnd: h.offsetEnd,
            }));
          }
          const q = query.trim();
          const view = viewRef.current;
          if (q.length < 2 || !view?.search) return [];

          const runId = ++searchRunIdRef.current;
          const hits: ReaderSearchHit[] = [];

          try {
            for await (const result of view.search({ query: q })) {
              if (runId !== searchRunIdRef.current) return [];
              if (result === 'done' || !result || typeof result !== 'object') continue;
              const entry = result as {
                label?: string;
                cfi?: string;
                excerpt?: unknown;
                subitems?: Array<{ cfi?: string; excerpt?: unknown }>;
              };
              if (Array.isArray(entry.subitems)) {
                for (const sub of entry.subitems) {
                  if (hits.length >= MAX_SEARCH_HITS) break;
                  hits.push({
                    cfi: typeof sub.cfi === 'string' ? sub.cfi : '',
                    label: entry.label?.trim() || undefined,
                    excerpt: formatSearchExcerpt(sub.excerpt),
                  });
                }
              } else if (entry.cfi) {
                hits.push({
                  cfi: entry.cfi,
                  label: entry.label?.trim() || undefined,
                  excerpt: formatSearchExcerpt(entry.excerpt),
                });
              }
              if (hits.length >= MAX_SEARCH_HITS) break;
            }
          } catch (error) {
            console.warn('Error al buscar en el libro', error);
          }

          return hits;
        },
        clearSearch: () => {
          if (isScrollMode && scrolledReaderRef.current) {
            scrolledReaderRef.current.clearSearch();
            searchHitRef.current = null;
            return;
          }
          const prev = searchHitRef.current;
          if (prev?.value) {
            try {
              removeCssHighlightRecord(paginatedCssHighlightsRef.current, prev.value);
              if (viewRef.current?.deleteAnnotation) {
                void viewRef.current.deleteAnnotation({ value: prev.value });
              }
              for (const key of Array.from(appliedHighlightsRef.current)) {
                if (key.startsWith(`${prev.value}::`)) appliedHighlightsRef.current.delete(key);
              }
            } catch { /* noop */ }
          }
          searchHitRef.current = null;
          searchRunIdRef.current += 1;
          viewRef.current?.clearSearch?.();
        },
        showSearchHit: async (hit) => {
          if (isScrollMode && scrolledReaderRef.current) {
            await scrolledReaderRef.current.showSearchHit(hit);
            return;
          }
          const prev = searchHitRef.current;
          if (prev?.value && prev.value !== hit.cfi) {
            try {
              removeCssHighlightRecord(paginatedCssHighlightsRef.current, prev.value);
              if (viewRef.current?.deleteAnnotation) {
                await viewRef.current.deleteAnnotation({ value: prev.value });
              }
              for (const key of Array.from(appliedHighlightsRef.current)) {
                if (key.startsWith(`${prev.value}::`)) appliedHighlightsRef.current.delete(key);
              }
            } catch { /* noop */ }
          }
          const cfi = (hit.cfi ?? '').trim();
          if (!isExactRangeCfi(cfi)) return;
          const palette = getPaletteEntry('sky');
          const view = viewRef.current;
          syncAllLoadedDocs();
          if (view?.addAnnotation) {
            await view.addAnnotation({
              value: cfi,
              color: palette.rgba,
              note: '',
              annotationId: '__search-hit__',
              offsetStart: hit.offsetStart,
              offsetEnd: hit.offsetEnd,
              chapterIndex: hit.sectionIndex,
            });
          }
          searchHitRef.current = { value: cfi, annotationId: '__search-hit__' };
          appliedHighlightsRef.current.add(`${cfi}::${palette.safe}`);
          syncAllLoadedDocs();
        },
        clearSelection: () => {
          if (isScrollMode && scrolledReaderRef.current) {
            scrolledReaderRef.current.clearSelection();
            return;
          }
          clearSelectionNow();
        },
        addAnnotation: async ({
          value,
          annotationId,
          color,
          note,
          offsetStart,
          offsetEnd,
          chapterIndex,
        }) => {
          if (isScrollMode && scrolledReaderRef.current) {
            await scrolledReaderRef.current.addAnnotation({
              value,
              annotationId,
              color,
              note,
              offsetStart,
              offsetEnd,
              chapterIndex,
            });
            return;
          }
          const cfi = (value ?? '').trim();
          if (!isExactRangeCfi(cfi)) return;
          const palette = getPaletteEntry(color);
          const view = viewRef.current;

          syncAllLoadedDocs();

          if (view?.addAnnotation) {
            await view.addAnnotation({
              value: cfi,
              color: palette.rgba,
              note: note ?? '',
              annotationId,
              offsetStart,
              offsetEnd,
              chapterIndex,
            });
          }

          appliedHighlightsRef.current.add(`${cfi}::${palette.safe}`);
          syncAllLoadedDocs();
        },
        removeAnnotation: async (value, annotationId) => {
          if (isScrollMode && scrolledReaderRef.current) {
            await scrolledReaderRef.current.removeAnnotation(value, annotationId);
            return;
          }
          const cfi = (value ?? '').trim();
          removeCssHighlightRecord(paginatedCssHighlightsRef.current, cfi || value || '');
          if (!isExactRangeCfi(cfi)) return;
          if (viewRef.current?.deleteAnnotation) {
            await viewRef.current.deleteAnnotation({ value: cfi });
          }
          for (const key of Array.from(appliedHighlightsRef.current)) {
            if (key.startsWith(`${cfi}::`)) {
              appliedHighlightsRef.current.delete(key);
            }
          }
        },
      }),
      [goToChapter, handlePrev, handleNext, clearSelectionNow, syncAllLoadedDocs, isScrollMode]
    );

    useEffect(() => {
      let cancelled = false;
      const cssHighlights = paginatedCssHighlightsRef.current;
      appliedHighlightsRef.current.clear();

      const viewElement = viewElementRef.current as FoliateViewLike | null;
      if (!viewElement) return;
      viewRef.current = viewElement;

      const onDrawAnnotation: EventListener = (event) => {
        const detail = (event as CustomEvent).detail as {
          draw: (func: unknown, opts: unknown) => void;
          annotation: { value?: string; color?: string; annotationId?: string; offsetStart?: number; offsetEnd?: number; chapterIndex?: number; quote?: string };
          doc?: Document;
          range?: Range;
        };
        const contents = viewRef.current?.renderer?.getContents?.() ?? [];
        for (const item of contents) {
          const overlayerSvg = (item as any)?.overlayer?.element as SVGElement | undefined;
          if (overlayerSvg) applyOverlayOpacity(overlayerSvg);
        }

        const cfi = String(detail.annotation?.value ?? '');
        const doc = detail.doc ?? null;
        let range = detail.range ?? null;

        // Prefer canonical offsets (same walker as scroll mode) to avoid CFI drift.
        const ann = highlightsRef.current.find((h) => {
          if (h.deletedAt) return false;
          if (detail.annotation?.annotationId && h.id === detail.annotation.annotationId) return true;
          return cfi && h.cfi === cfi;
        }) ?? null;
        const root = doc ? (getDocTextRoot(doc) ?? doc.body ?? doc.documentElement) : null;
        if (doc && root) {
          const fromOffsets = (typeof ann?.offsetStart === 'number' && typeof ann?.offsetEnd === 'number')
            ? { start: ann.offsetStart, end: ann.offsetEnd }
            : (typeof detail.annotation?.offsetStart === 'number' && typeof detail.annotation?.offsetEnd === 'number')
              ? { start: detail.annotation.offsetStart, end: detail.annotation.offsetEnd }
              : null;
          const fromCfi = (!fromOffsets && cfi) ? cfiToOffset(cfi, doc) : null;
          const candidate = fromOffsets ?? fromCfi;
          if (candidate) {
            const quote = ann?.quote ?? detail.annotation?.quote;
            const canonicalRange = getTextOffsetRangeInRoot(root, candidate.start, candidate.end);
            if (canonicalRange && (!quote || quoteMatchesAtOffsets(root, candidate, quote) || !range)) {
              range = canonicalRange;
            }
          }
        }

        const registryInfo = getCssHighlightRegistry(doc);
        if (
          registryInfo &&
          doc &&
          range &&
          typeof (range as Range).getClientRects === 'function'
        ) {
          try {
            if (cfi) removeCssHighlightRecord(paginatedCssHighlightsRef.current, cfi);
            const key = `cr-${resolveHighlightColorName(detail.annotation.color)}`;
            let highlight = registryInfo.registry.get(key);
            if (!highlight) {
              highlight = new registryInfo.HighlightCtor();
              registryInfo.registry.set(key, highlight);
            }
            highlight.add(range);
            if (cfi) {
              paginatedCssHighlightsRef.current.set(cfi, {
                doc,
                key,
                range,
                highlight,
              });
            }
            // Keep an empty overlay group so foliate's overlay hit-testing
            // still detects taps on highlights and opens the annotation menu.
            detail.draw(
              () => doc.createElementNS('http://www.w3.org/2000/svg', 'g'),
              {}
            );
            return;
          } catch {
            // Fall back to the SVG overlay below.
          }
        }

        // Fallback: draw canonical range if available.
        if (range && doc) {
          try {
            detail.draw(Overlayer.highlight, { color: normalizeHighlightColor(detail.annotation.color) });
            return;
          } catch {}
        }
        detail.draw(Overlayer.highlight, {
          color: normalizeHighlightColor(detail.annotation.color),
        });
      };

      const onShowAnnotation: EventListener = (event) => {
        const detail = (event as CustomEvent).detail as {
          value?: string;
          range?: Range;
          index?: number;
        };
        const frameEl = (viewElement as any)?.renderer?.getContents?.()?.[0]?.doc?.defaultView?.frameElement as HTMLElement | null
          ?? ((viewElement as any)?.shadowRoot?.querySelector?.('iframe') as HTMLIFrameElement | null)
          ?? ((viewElement as any)?.querySelector?.('iframe') as HTMLIFrameElement | null);
        const frameRect = frameEl?.getBoundingClientRect();
        let clientX = (frameRect?.left ?? 0) + 80;
        let clientY = (frameRect?.top ?? 0) + 80;
        if (detail.range) {
          const r = detail.range.getBoundingClientRect();
          if (r && (r.width || r.height)) {
            clientX = (frameRect?.left ?? 0) + r.left + Math.min(r.width / 2, 120);
            clientY = (frameRect?.top ?? 0) + r.bottom + 8;
          }
        }
        if (detail.value && onAnnotationClickRef.current) {
          lastAnnotationTapAtRef.current = Date.now();
          onAnnotationClickRef.current({ cfi: detail.value, clientX, clientY });
          return;
        }
        if (detail.value) {
          void viewElement.goTo?.(detail.value);
        } else if (detail.range) {
          detail.range.commonAncestorContainer.parentElement?.scrollIntoView({
            block: 'center',
            inline: 'center',
          });
        }
      };

      const onViewDocumentLoaded = () => {
        window.requestAnimationFrame(() => setLoadedDocsVersion((v) => v + 1));
      };

      const onExternalLink: EventListener = (event) => {
        const detail = (event as CustomEvent).detail as
          | { href_?: string; href?: string; a?: HTMLAnchorElement }
          | undefined;
        const raw = (
          detail?.href_ ??
          detail?.href ??
          detail?.a?.getAttribute('href') ??
          ''
        ).trim();
        event.preventDefault();
        if (raw) openExternalLink(raw);
      };

      const onRelocate: EventListener = (event) => {
        if (isScrollModeRef.current) return;
        const detail = (event as CustomEvent).detail as {
          index?: number;
          fraction?: number;
          cfi?: string;
          page?: number;
          pages?: number;
          globalFraction?: number;
          tocItem?: { label?: string };
        };

        const nextIndex = typeof detail.index === 'number' ? detail.index : chapterIndexRef.current;
        const nextPage = typeof detail.page === 'number' ? Math.max(1, detail.page) : 1;
        const nextPages = typeof detail.pages === 'number' ? Math.max(1, detail.pages) : 1;

        if (typeof detail.cfi === 'string' && detail.cfi) {
          currentCfiRef.current = detail.cfi;
          const nextCfi = detail.cfi;
          setKnownCfi((prev) => (prev === nextCfi ? prev : nextCfi));
        }
        if (typeof detail.index === 'number') {
          chapterIndexRef.current = detail.index;
          setChapterIndex(detail.index);
        }
        if (typeof detail.page === 'number') setChapterPage(nextPage);
        if (typeof detail.pages === 'number') setChapterTotalPages(nextPages);
        if (typeof detail.tocItem?.label === 'string') {
          setCurrentTocLabel(detail.tocItem.label.trim());
        }

        const hasGlobalFraction =
          typeof detail.globalFraction === 'number' && Number.isFinite(detail.globalFraction);
        const sectionFraction =
          typeof detail.fraction === 'number' && Number.isFinite(detail.fraction)
            ? Math.max(0, Math.min(1, detail.fraction))
            : null;
        const computedPct = hasGlobalFraction
          ? clampPct(detail.globalFraction! * 100)
          : clampPct(
              ((nextIndex + (sectionFraction ?? (nextPage / Math.max(1, nextPages)))) /
                Math.max(1, totalSectionsRef.current)) *
                100
            );

        overallProgressRef.current = computedPct;
        setOverallProgress(computedPct);

        if (typeof detail.cfi === 'string') {
          onLocationChangeRef.current(nextIndex, computedPct, detail.cfi);
        }
      };

      viewElement.addEventListener('draw-annotation', onDrawAnnotation);
      viewElement.addEventListener('show-annotation', onShowAnnotation);
      viewElement.addEventListener('load', onViewDocumentLoaded);
      viewElement.addEventListener('create-overlay', onViewDocumentLoaded);
      viewElement.addEventListener('relocate', onRelocate);
      viewElement.addEventListener('external-link', onExternalLink);

      void (async () => {
        try {
          const file = new File([epubData], fileName, { type: 'application/epub+zip' });
          const foliateBook = (await makeBook(file)) as FoliateBookLike;
          if (cancelled) return;
          tocPagesByHrefRef.current = new Map();
          foliateBookRef.current = foliateBook;
          setFoliateBook(foliateBook);

          const sectionsCount = Math.max(1, foliateBook.sections?.length ?? 1);
          totalSectionsRef.current = sectionsCount;
          setTotalSections(sectionsCount);

          await viewElement.open?.(foliateBook);
          if (cancelled) return;

          const rawLocation = initialLocationRef.current.trim();
          let lastLocation = '';
          let resolvedLocationIndex: number | null = null;
          if (rawLocation) {
            try {
              if (rawLocation.startsWith('epubcfi(')) {
                const resolved = foliateBook.resolveCFI?.(rawLocation);
                if (
                  resolved &&
                  typeof resolved.index === 'number' &&
                  resolved.index >= 0 &&
                  resolved.index < sectionsCount
                ) {
                  lastLocation = rawLocation;
                  resolvedLocationIndex = resolved.index;
                }
              } else if (foliateBook.resolveHref) {
                const resolved = foliateBook.resolveHref(rawLocation);
                if (
                  resolved &&
                  typeof resolved.index === 'number' &&
                  resolved.index >= 0 &&
                  resolved.index < sectionsCount
                ) {
                  lastLocation = rawLocation;
                  resolvedLocationIndex = resolved.index;
                }
              }
            } catch {
              lastLocation = '';
            }
          }

          if (!lastLocation && rawLocation) {
            if (currentCfiRef.current === rawLocation) currentCfiRef.current = '';
            setKnownCfi((prev) => (prev === rawLocation ? '' : prev));
          }

          const fallbackChapter = Math.max(
            0,
            Math.min(
              sectionsCount - 1,
              resolvedLocationIndex ??
                (Number.isFinite(Number(initialChapterIndexRef.current))
                  ? Math.trunc(Number(initialChapterIndexRef.current))
                  : 0)
            )
          );

          try {
            await viewElement.init?.({
              lastLocation: lastLocation || '',
              showTextStart: !lastLocation,
            });
            if (cancelled) return;
            if (!lastLocation && fallbackChapter > 0) {
              await viewElement.goTo?.(fallbackChapter);
              if (cancelled) return;
            }
          } catch (initError) {
            console.warn('Ubicación guardada inválida; abriendo desde el inicio', initError);
            currentCfiRef.current = '';
            if (cancelled) return;
            setKnownCfi('');
            await viewElement.init?.({ showTextStart: true });
            if (cancelled) return;
            if (fallbackChapter > 0) {
              await viewElement.goTo?.(fallbackChapter);
              if (cancelled) return;
            }
          }

          const foliateToc = Array.isArray(foliateBook.toc)
            ? enrichTocWithIndex(foliateBook.toc as TocEntry[], foliateBook)
            : [];
          onReadyRef.current?.({
            toc: applyTocPagesByHref(foliateToc, tocPagesByHrefRef.current),
            sectionsCount,
          });
        } catch (error) {
          console.error('No se pudo inicializar el visor Foliate', error);
          if (!cancelled) {
            onErrorRef.current?.(
              `No se pudo abrir el EPUB: ${
                error instanceof Error ? error.message : 'archivo no válido o dañado'
              }`
            );
          }
        }
      })();

      return () => {
        cancelled = true;
        cssHighlights.clear();
        searchRunIdRef.current += 1;
        viewElement.removeEventListener('draw-annotation', onDrawAnnotation);
        viewElement.removeEventListener('show-annotation', onShowAnnotation);
        viewElement.removeEventListener('load', onViewDocumentLoaded);
        viewElement.removeEventListener('create-overlay', onViewDocumentLoaded);
        viewElement.removeEventListener('relocate', onRelocate);
        viewElement.removeEventListener('external-link', onExternalLink);
        viewElement.close?.();
      };
    }, [epubData, fileName]);

    useEffect(() => {
      const view = viewRef.current;
      const element = viewElementRef.current;
      if (!view || !element) return;

      let cancelled = false;

      void resolveThemeColorsAfterPaint(themeBg, themeFg, themeAccent).then(
        ({ bg: resolvedBg, fg: resolvedFg, accent: resolvedAccent }) => {
          if (cancelled) return;

          const metrics = getReaderLayoutMetrics({
            typography,
            overrideMargins,
            effectiveColumns,
            isMobile,
            containerWidth: scrollContainerRef.current?.clientWidth ?? 0,
          });
          element.style.backgroundColor = resolvedBg;
          element.style.color = resolvedFg;
          element.style.overflow = 'hidden';

          const renderer = view.renderer as HTMLElement | undefined;
          if (renderer) {
            applyReaderLayoutToRenderer(renderer, metrics, effectiveColumns);
          }

          view.renderer?.setStyles?.(
            buildReaderDocumentCss({
              typography,
              overrideMargins,
              overrideAlignment,
              hyphenation,
              bg: resolvedBg,
              fg: resolvedFg,
              accent: resolvedAccent,
            })
          );

          for (const item of view.renderer?.getContents?.() ?? []) {
            applyReaderThemeToDoc(
              item.doc,
              resolvedBg,
              resolvedFg,
              resolvedAccent,
              typography,
              overrideMargins
            );
          }

          const iframes = element.querySelectorAll('iframe');
          iframes.forEach((iframe) => {
            const doc = iframe.contentDocument;
            if (!doc) return;
            applyReaderThemeToDoc(
              doc,
              resolvedBg,
              resolvedFg,
              resolvedAccent,
              typography,
              overrideMargins
            );
          });

          window.requestAnimationFrame(() => {
            view.renderer?.render?.();
          });
        }
      );

      return () => {
        cancelled = true;
      };
    }, [
      typography,
      overrideMargins,
      overrideAlignment,
      hyphenation,
      effectiveColumns,
      themeId,
      themeBg,
      themeFg,
      themeAccent,
      loadedDocsVersion,
      isMobile,
    ]);

    useEffect(() => {
      if (!foliateBook) return;
      const scrollElement = scrollContainerRef.current;
      const viewElement = viewElementRef.current;
      if (!scrollElement || !viewElement) return;

      const runId = ++tocMeasureRunIdRef.current;
      let cancelled = false;
      const isStale = () =>
        cancelled || tocMeasureRunIdRef.current !== runId;

      void (async () => {
        try {
          const rect = viewElement.getBoundingClientRect();
          if (rect.width < 40 || rect.height < 40) return;

          let entry = tocMeasureRef.current;
          if (!entry || entry.book !== foliateBook) {
            if (entry) {
              try {
                entry.view.close?.();
              } catch {
              }
              entry.view.remove();
              tocMeasureRef.current = null;
            }
            const measureView = document.createElement(
              'foliate-view'
            ) as FoliateViewLike;
            measureView.setAttribute('aria-hidden', 'true');
            Object.assign(measureView.style, {
              position: 'fixed',
              left: '-200000px',
              top: '0',
              display: 'block',
              overflow: 'hidden',
              visibility: 'hidden',
              pointerEvents: 'none',
              zIndex: '-1',
            });
            document.body.appendChild(measureView);
            const ready = Promise.resolve(measureView.open?.(foliateBook)).then(
              () => undefined
            );
            entry = { book: foliateBook, view: measureView, ready };
            tocMeasureRef.current = entry;
          }

          await entry.ready;
          if (isStale()) return;

          const measureView = entry.view;
          measureView.style.width = `${rect.width}px`;
          measureView.style.height = `${rect.height}px`;

          const toc = Array.isArray(foliateBook.toc)
            ? enrichTocWithIndex(foliateBook.toc as TocEntry[], foliateBook)
            : [];
          const sectionsCount = Math.max(1, foliateBook.sections?.length ?? 1);
          const renderer = measureView.renderer;
          if (
            toc.length === 0 ||
            !renderer ||
            !renderer.goTo ||
            renderer.tagName?.toLowerCase() !== 'foliate-paginator' ||
            typeof foliateBook.resolveHref !== 'function'
          ) {
            onReadyRef.current?.({
              toc: applyTocPagesByHref(toc, tocPagesByHrefRef.current),
              sectionsCount,
            });
            return;
          }

          const metrics = getReaderLayoutMetrics({
            typography,
            overrideMargins,
            effectiveColumns,
            isMobile,
            containerWidth: scrollElement.clientWidth || rect.width,
          });
          applyReaderLayoutToRenderer(renderer, metrics, effectiveColumns);
          renderer.setStyles?.(
            buildReaderDocumentCss({
              typography,
              overrideMargins,
              overrideAlignment,
              hyphenation,
              bg: '#ffffff',
              fg: '#000000',
              accent: '#000000',
            })
          );

          const measureAt = async (
            index: number,
            anchor: unknown,
            waitForFonts: boolean
          ): Promise<{ page: number; pages: number } | null> => {
            if (isStale()) return null;
            await renderer.goTo!({ index, anchor });
            if (isStale()) return null;
            if (waitForFonts) {
              const doc = renderer.getContents?.()?.[0]?.doc;
              const ready = doc?.fonts?.ready;
              if (ready) {
                await Promise.race([
                  Promise.resolve(ready).catch(() => undefined),
                  new Promise<void>((resolve) => {
                    window.setTimeout(resolve, 1200);
                  }),
                ]);
                if (isStale()) return null;
                await renderer.goTo!({ index, anchor });
                if (isStale()) return null;
              }
            }
            const loc = measureView.lastLocation;
            if (
              !loc ||
              loc.index !== index ||
              typeof loc.page !== 'number' ||
              typeof loc.pages !== 'number'
            ) {
              return null;
            }
            return {
              page: Math.max(1, loc.page),
              pages: Math.max(1, loc.pages),
            };
          };

          const targets: TocTarget[] = [];
          const collect = (items: TocEntry[]) => {
            for (const item of items) {
              if (item && typeof item.href === 'string') {
                const resolved = foliateBook.resolveHref?.(item.href);
                if (resolved && typeof resolved.index === 'number') {
                  targets.push({
                    item,
                    index: resolved.index,
                    anchor: resolved.anchor ?? 0,
                  });
                }
              }
              if (Array.isArray(item?.subitems) && item.subitems.length) {
                collect(item.subitems);
              }
            }
          };
          collect(toc);
          if (targets.length === 0) {
            onReadyRef.current?.({
              toc: applyTocPagesByHref(toc, tocPagesByHrefRef.current),
              sectionsCount,
            });
            return;
          }

          const bySection = new Map<number, TocTarget[]>();
          for (const target of targets) {
            if (target.index < 0 || target.index >= sectionsCount) continue;
            const list = bySection.get(target.index);
            if (list) list.push(target);
            else bySection.set(target.index, [target]);
          }
          const sortedSections = Array.from(bySection.keys()).sort(
            (a, b) => a - b
          );
          const pagesByHref = new Map<string, number>();
          let nextSectionToMeasure = 0;
          let nextStartPage = 1;

          for (const sectionIndex of sortedSections) {
            const sectionStarts = new Map<number, number>();
            for (let idx = nextSectionToMeasure; idx <= sectionIndex; idx++) {
              const measured = await measureAt(idx, 0, true);
              if (isStale()) return;
              if (!measured) return;
              sectionStarts.set(idx, nextStartPage);
              nextStartPage += measured.pages;
              nextSectionToMeasure = idx + 1;
            }
            const startPage = sectionStarts.get(sectionIndex);
            if (typeof startPage !== 'number') continue;
            for (const target of bySection.get(sectionIndex) ?? []) {
              const measured = await measureAt(
                sectionIndex,
                target.anchor,
                false
              );
              if (isStale()) return;
              if (!measured) continue;
              if (target.item.href) {
                pagesByHref.set(
                  target.item.href,
                  startPage + measured.page - 1
                );
              }
            }
          }

          if (isStale()) return;
          tocPagesByHrefRef.current = pagesByHref;
          onReadyRef.current?.({
            toc: applyTocPagesByHref(toc, pagesByHref),
            sectionsCount,
          });
        } catch (error) {
          console.warn(
            'No se pudieron calcular las páginas exactas del índice',
            error
          );
        }
      })();

      return () => {
        cancelled = true;
      };
    }, [
      foliateBook,
      typography,
      overrideMargins,
      overrideAlignment,
      hyphenation,
      effectiveColumns,
      isMobile,
      layoutVersion,
    ]);

    useEffect(() => {
      return () => {
        tocMeasureRunIdRef.current += 1;
        const entry = tocMeasureRef.current;
        tocMeasureRef.current = null;
        if (!entry) return;
        try {
          entry.view.close?.();
        } catch {
        }
        entry.view.remove();
      };
    }, []);

    useEffect(() => {
      if (!isScrollMode && viewRef.current?.renderer?.render) {
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            viewRef.current?.renderer?.render?.();
          });
        });
      }
    }, [isScrollMode]);

    useEffect(() => {
      const wasScrollMode = wasScrollModeRef.current;
      wasScrollModeRef.current = isScrollMode;
      if (!wasScrollMode || isScrollMode) return;
      const view = viewRef.current;
      if (!view?.goTo) return;
      const navigateView = view.goTo.bind(view);
      const targetCfi = currentCfiRef.current.trim();
      const fallbackChapter = Math.max(
        0,
        Math.min(
          Math.max(1, totalSectionsRef.current) - 1,
          Math.trunc(Number(chapterIndexRef.current)) || 0
        )
      );
      void (async () => {
        try {
          if (targetCfi) await navigateView(targetCfi);
          else await navigateView(fallbackChapter);
        } catch (error) {
          console.warn('No se pudo restaurar la ubicación en modo paginado', error);
          try {
            await navigateView(fallbackChapter);
          } catch {
          }
        }
        window.requestAnimationFrame(() => {
          view.renderer?.render?.();
          syncAllLoadedDocs();
        });
      })();
    }, [isScrollMode, syncAllLoadedDocs]);

    useEffect(() => {
      const el = scrollContainerRef.current;
      if (!el || typeof ResizeObserver === 'undefined') return;
      let frame = 0;
      const ro = new ResizeObserver(() => {
        if (!isScrollMode) {
          window.requestAnimationFrame(() => {
            viewRef.current?.renderer?.render?.();
          });
        }
        window.cancelAnimationFrame(frame);
        frame = window.requestAnimationFrame(() => {
          setLayoutVersion((v) => v + 1);
        });
      });
      ro.observe(el);
      return () => {
        window.cancelAnimationFrame(frame);
        ro.disconnect();
      };
    }, [isScrollMode]);

    useEffect(() => {
      const cleanups: Array<() => void> = [];
      const contents = viewRef.current?.renderer?.getContents?.() ?? [];
      for (const item of contents) {
        const doc = item.doc;
        if (!doc) continue;
        const onKeyDown = (event: KeyboardEvent) => {
          const target = event.target as HTMLElement | null;
          if (
            target?.closest('input, textarea, select, [contenteditable="true"]') ||
            event.ctrlKey ||
            event.metaKey ||
            event.altKey
          ) {
            return;
          }
          if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
            event.preventDefault();
            event.stopPropagation();
            void handlePrev();
          } else if (event.key === 'ArrowRight' || event.key === 'PageDown' || event.key === ' ') {
            event.preventDefault();
            event.stopPropagation();
            void handleNext();
          }
        };
        doc.addEventListener('keydown', onKeyDown, true);
        cleanups.push(() => doc.removeEventListener('keydown', onKeyDown, true));
      }
      return () => {
        for (const cleanup of cleanups) cleanup();
      };
    }, [chapterIndex, loadedDocsVersion, handlePrev, handleNext]);

    useEffect(() => {
      const view = viewRef.current;
      const element = viewElementRef.current;
      if (!view || !element) return;

      let cancelled = false;

      void resolveThemeColorsAfterPaint(themeBg, themeFg, themeAccent).then(
        ({ bg: resolvedBg, fg: resolvedFg, accent: resolvedAccent }) => {
          if (cancelled) return;

          for (const cleanup of docCleanupsRef.current) cleanup();
          docCleanupsRef.current = [];

          const contents = view.renderer?.getContents?.() ?? [];
          for (const item of contents) {
            const doc = item.doc;
            if (!doc) continue;
            injectHighlightStylesIntoDoc(doc);
            const overlayerSvg = (item as any)?.overlayer?.element as SVGElement | undefined;
            if (overlayerSvg) applyOverlayOpacity(overlayerSvg);
            applyOverlayOpacity(doc);
            applyReaderThemeToDoc(
              doc,
              resolvedBg,
              resolvedFg,
              resolvedAccent,
              typography,
              overrideMargins
            );

            const secIdx = item.index ?? chapterIndexRef.current;
            let selectionTimer: number | null = null;
            let touchActive = false;
            let activePointerType: string | null = null;
            let lastSelectionOpenAt = 0;
            const clearSelectionTimer = () => {
              if (selectionTimer !== null) {
                window.clearTimeout(selectionTimer);
                selectionTimer = null;
              }
            };
            let lastContextMenuPoint: { x: number; y: number } | null = null;
            const openSelectionMenuNow = () => {
              clearSelectionTimer();
              const point = lastContextMenuPoint;
              lastContextMenuPoint = null;
              const now = Date.now();
              if (now - lastSelectionOpenAt < 250) return;
              const sel = doc.getSelection();
              const quote = sel && !sel.isCollapsed ? sel.toString().trim() : '';
              if (!quote) return;
              lastSelectionOpenAt = now;
              const exactCfi = extractExactSelectionCfi(viewRef.current, doc, secIdx);
              const range = sel!.rangeCount > 0 ? sel!.getRangeAt(0) : null;
              const r = range?.getBoundingClientRect();
              const frameEl = doc.defaultView?.frameElement as HTMLElement | null;
              const fr = frameEl?.getBoundingClientRect();
              const rects = range
                ? Array.from(range.getClientRects()).filter((rr) => rr.width > 0 && rr.height > 0)
                : [];
              const pickRect = (): DOMRect | null => {
                if (rects.length === 0) return r ?? null;
                if (point) {
                  const localX = point.x - (fr?.left ?? 0);
                  const localY = point.y - (fr?.top ?? 0);
                  let best = rects[0]!;
                  let bestDist = Infinity;
                  for (const rr of rects) {
                    const dx = localX < rr.left ? rr.left - localX : localX > rr.right ? localX - rr.right : 0;
                    const dy = localY < rr.top ? rr.top - localY : localY > rr.bottom ? localY - rr.bottom : 0;
                    const d = dx * dx + dy * dy;
                    if (d < bestDist) { bestDist = d; best = rr; }
                  }
                  return best;
                }
                // No explicit click point (touch selection): prefer the last rect (selection end).
                return rects[rects.length - 1] ?? r ?? null;
              };
              const anchorRect = pickRect();
              const rangeX = anchorRect ? (fr?.left ?? 0) + anchorRect.left + anchorRect.width / 2 : (fr?.left ?? 0) + 80;
              const rangeY = anchorRect ? (fr?.top ?? 0) + anchorRect.top : (fr?.top ?? 0) + 80;
              const clientX = point?.x ?? rangeX;
              const clientY = point?.y ?? rangeY;
              const selectionTop = anchorRect ? (fr?.top ?? 0) + anchorRect.top : clientY;
              const selectionBottom = anchorRect ? (fr?.top ?? 0) + anchorRect.bottom : clientY;
              const selOffsets = range ? getRangeTextOffset(getDocTextRoot(doc) ?? doc.body ?? doc.documentElement, range) : null;
              const sec = (foliateBookRef.current?.sections ?? [])[secIdx] as any;
              const secCfi = sec?.cfi ?? CFI.fake.fromIndex(secIdx);
              const canonicalCfi = (selOffsets && doc)
                ? (offsetToCfi(selOffsets.start, selOffsets.end, doc, secCfi) ?? exactCfi)
                : exactCfi;
              onContextMenuRequestRef.current({
                clientX,
                clientY,
                quote,
                cfi: canonicalCfi,
                sectionIndex: secIdx,
                offsetStart: selOffsets?.start,
                offsetEnd: selOffsets?.end,
                selectionTop,
                selectionBottom,
              });
            };
            const scheduleSelectionMenu = (delay = 450) => {
              clearSelectionTimer();
              selectionTimer = window.setTimeout(() => {
                selectionTimer = null;
                openSelectionMenuNow();
              }, delay);
            };
            const onContextMenu = (ev: MouseEvent) => {
              ev.preventDefault();
              // Touch selection should open on release, not while the finger is still held.
              if (touchActive || activePointerType === 'touch' || activePointerType === 'pen') return;
              const frameEl = doc.defaultView?.frameElement as HTMLElement | null;
              const fr = frameEl?.getBoundingClientRect();
              lastContextMenuPoint = { x: (fr?.left ?? 0) + ev.clientX, y: (fr?.top ?? 0) + ev.clientY };
              if (isAndroid) {
                scheduleSelectionMenu(280);
                return;
              }
              scheduleSelectionMenu(0);
            };
            const onSelectionChange = () => {
              const sel = doc.getSelection();
              const quote = sel && !sel.isCollapsed ? sel.toString().trim() : '';
              if (!quote) {
                clearSelectionTimer();
                onSelectionClearRef.current?.();
                return;
              }
              // While selecting/adjusting selection, hide menus until selection settles.
              clearSelectionTimer();
              onSelectionClearRef.current?.();
              if (touchActive || activePointerType === 'touch' || activePointerType === 'pen') {
                return;
              }
              // Android fallback: long-press selection can settle without a clean touchend/contextmenu.
              if (isAndroid) scheduleSelectionMenu(280);
            };
            let pointerStart: { id: number; x: number; y: number; type: string } | null = null;
            const onPointerDown = (ev: PointerEvent) => {
              if (ev.pointerType === 'mouse' && ev.button !== 0) return;
              activePointerType = ev.pointerType;
              if (ev.pointerType === 'touch' || ev.pointerType === 'pen') clearSelectionTimer();
              pointerStart = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, type: ev.pointerType };
            };
            let suppressClickUntil = 0;
            const onPointerUp = (ev: PointerEvent) => {
              const start = pointerStart;
              if (!start || start.id !== ev.pointerId) return;
              pointerStart = null;
              const pointerType = activePointerType;
              activePointerType = null;
              if (isScrollModeRef.current) return;
              const sel = doc.getSelection();
              const hasSelection = !!(sel && !sel.isCollapsed && sel.toString().trim());
              if (hasSelection) {
                if (pointerType === 'touch' || pointerType === 'pen') {
                  window.setTimeout(() => openSelectionMenuNow(), 0);
                }
                // On desktop/Windows, selection menu is opened via context menu (right click).
                return;
              }
              const moved =
                Math.abs(ev.clientX - start.x) + Math.abs(ev.clientY - start.y);
              if (moved >= 14) return;
              if (Date.now() - lastSwipeAt < 450) return;
              if (Date.now() - lastAnnotationTapAtRef.current < 700) return;
              if (Date.now() < (suppressTapUntilRef?.current ?? 0)) {
                ev.preventDefault();
                ev.stopPropagation();
                return;
              }
              const frameEl = doc.defaultView?.frameElement as HTMLElement | null;
              const frameRect = frameEl?.getBoundingClientRect();
              const stageRect = element.getBoundingClientRect();
              const absoluteX = (frameRect?.left ?? stageRect.left) + ev.clientX;
              const ratio =
                stageRect.width > 0 ? (absoluteX - stageRect.left) / stageRect.width : 0.5;
              const inCenterZone = ratio >= 0.25 && ratio <= 0.75;
              if (inCenterZone && isMobileUiRef.current) {
                suppressClickUntil = Date.now() + 700;
                ev.preventDefault();
                ev.stopPropagation();
              }
              onReaderDocumentInteractRef.current?.(ratio);
            };
            const onClickCapture = (ev: MouseEvent) => {
              if (Date.now() > suppressClickUntil) return;
              ev.preventDefault();
              ev.stopPropagation();
            };
            const onPointerCancel = () => {
              pointerStart = null;
              activePointerType = null;
            };

            let touchStartX = 0;
            let touchStartY = 0;
            let hadMultiTouch = false;
            let touchStarted = false;
            let touchMoved = false;
            let lastSwipeAt = 0;
            const onTouchStart = (ev: TouchEvent) => {
              if (ev.touches.length !== 1) {
                hadMultiTouch = true;
                touchStarted = false;
                touchMoved = false;
                touchActive = false;
                return;
              }
              hadMultiTouch = false;
              touchStarted = true;
              touchMoved = false;
              touchActive = true;
              clearSelectionTimer();
              touchStartX = ev.touches[0]!.clientX;
              touchStartY = ev.touches[0]!.clientY;
            };
            const onTouchMove = (ev: TouchEvent) => {
              if (!touchStarted || ev.touches.length !== 1) return;
              const dx = ev.touches[0]!.clientX - touchStartX;
              const dy = ev.touches[0]!.clientY - touchStartY;
              if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
                touchMoved = true;
                lastSwipeAt = Date.now();
                (window as any).__crreaderLastSwipeAt = lastSwipeAt;
              }
            };
            const onTouchEnd = (ev: TouchEvent) => {
              touchActive = false;
              activePointerType = null;
              if (!touchStarted || hadMultiTouch || ev.changedTouches.length !== 1) {
                touchStarted = false;
                touchMoved = false;
                return;
              }
              touchStarted = false;
              const wasMoved = touchMoved;
              touchMoved = false;
              const sel = doc.getSelection();
              if (sel && !sel.isCollapsed && sel.toString().trim()) {
                // User released finger after selecting/adjusting selection: show menu now.
                window.setTimeout(() => openSelectionMenuNow(), 0);
                return;
              }
              // Android long-press may create the selection just after touchend.
              if (isAndroid && !wasMoved) {
                scheduleSelectionMenu(320);
                return;
              }
              if (!wasMoved) return;
              lastSwipeAt = Date.now();
              (window as any).__crreaderLastSwipeAt = lastSwipeAt;
            };

            const onDblClick = (ev: MouseEvent) => {
              if (!doubleClickFocusMode || isAndroid) return;
              const target = ev.target as HTMLElement | null;
              if (target?.closest('a, button, input, select, textarea, [role="button"]')) return;
              ev.preventDefault();
              ev.stopPropagation();
              try { doc.defaultView?.getSelection?.()?.removeAllRanges?.(); } catch {}
              onToggleFocusModeRef.current?.();
            };
            doc.addEventListener('contextmenu', onContextMenu, true);
            doc.addEventListener('pointerdown', onPointerDown, true);
            doc.addEventListener('pointerup', onPointerUp, true);
            doc.addEventListener('click', onClickCapture, true);
            doc.addEventListener('dblclick', onDblClick, true);
            doc.addEventListener('pointercancel', onPointerCancel, true);
            doc.addEventListener('touchstart', onTouchStart, { passive: true });
            doc.addEventListener('touchmove', onTouchMove, { passive: true });
            doc.addEventListener('touchend', onTouchEnd, { passive: true });
            const onTouchCancel = () => { touchStarted = false; touchMoved = false; hadMultiTouch = false; touchActive = false; activePointerType = null; };
            doc.addEventListener('touchcancel', onTouchCancel, { passive: true });
            doc.addEventListener('selectionchange', onSelectionChange);
            docCleanupsRef.current.push(() => {
              if (selectionTimer !== null) window.clearTimeout(selectionTimer);
              doc.removeEventListener('contextmenu', onContextMenu, true);
              doc.removeEventListener('pointerdown', onPointerDown, true);
              doc.removeEventListener('pointerup', onPointerUp, true);
              doc.removeEventListener('click', onClickCapture, true);
              doc.removeEventListener('dblclick', onDblClick, true);
              doc.removeEventListener('pointercancel', onPointerCancel, true);
              doc.removeEventListener('touchstart', onTouchStart);
              doc.removeEventListener('touchmove', onTouchMove);
              doc.removeEventListener('touchend', onTouchEnd);
              doc.removeEventListener('touchcancel', onTouchCancel);
              doc.removeEventListener('selectionchange', onSelectionChange);
            });
          }
        }
      );

      return () => {
        cancelled = true;
        for (const cleanup of docCleanupsRef.current) cleanup();
        docCleanupsRef.current = [];
      };
    }, [
      chapterIndex,
      themeId,
      themeBg,
      themeFg,
      themeAccent,
      typography,
      overrideMargins,
      loadedDocsVersion,
      goToChapter,
      handlePrev,
      handleNext,
      suppressTapUntilRef,
      doubleClickFocusMode,
      isAndroid,
    ]);

    useEffect(() => {
      if (isScrollMode) return;
      if (!viewRef.current?.addAnnotation) return;
      const contents = viewRef.current.renderer?.getContents?.() ?? [];
      const loadedIndexes = new Set(
        contents.map((c) => c.index).filter((i): i is number => typeof i === 'number')
      );
      let addedAny = false;
      appliedHighlightsRef.current.clear();
      for (const ann of highlights) {
        const cfi = (ann.cfi ?? '').trim();
        if (!isExactRangeCfi(cfi)) continue;
        const isLegacyNote =
          !ann.kind &&
          (/^sección\s+\d+/i.test((ann.quote ?? '').trim()) || (!ann.quote && Boolean(ann.note)));
        if (isLegacyNote) continue;
        if (!loadedIndexes.has(ann.chapterIndex) && ann.chapterIndex !== chapterIndex) continue;
        const palette = getPaletteEntry(ann.color);
        const key = `${cfi}::${palette.safe}`;
        if (appliedHighlightsRef.current.has(key)) continue;
        appliedHighlightsRef.current.add(key);
        addedAny = true;
        void Promise.resolve(
          viewRef.current.addAnnotation({
            value: cfi,
            color: palette.rgba,
            note: ann.note ?? '',
            annotationId: ann.id,
            offsetStart: ann.offsetStart,
            offsetEnd: ann.offsetEnd,
            chapterIndex: ann.chapterIndex,
            quote: ann.quote ?? '',
          })
        ).catch((err) => {
          console.warn('No se pudo aplicar la anotación', cfi, err);
          appliedHighlightsRef.current.delete(key);
        });
      }
      if (addedAny) syncAllLoadedDocs();
    }, [
      isScrollMode,
      highlights,
      chapterIndex,
      themeId,
      themeBg,
      themeFg,
      loadedDocsVersion,
      syncAllLoadedDocs,
    ]);

    const chapterPercent = clampPct((chapterPage / Math.max(1, chapterTotalPages)) * 100);
    const bookPercent = overallProgress;
    const pagesLeft = Math.max(0, chapterTotalPages - chapterPage);

        const footerParts = useMemo(() => {
      const items: string[] = [];
      if (settings.footerShowPageOfTotal) items.push(`Pág. ${chapterPage} / ${chapterTotalPages}`);
      if (settings.footerShowPagesLeft) items.push(`${pagesLeft} pág. restantes`);
      if (settings.footerShowBookPercent) items.push(`${bookPercent}%`);
      if (settings.footerShowChapter) items.push(`Cap. ${chapterIndex + 1} / ${totalSections}`);
      if (settings.footerShowChapterPercent) items.push(`Cap. ${chapterPercent}%`);
      if (settings.footerShowBookTitle) items.push(fileName.replace(/\.epub$/i, ''));
      return items;
    }, [
      settings.footerShowPageOfTotal,
      settings.footerShowPagesLeft,
      settings.footerShowBookPercent,
      settings.footerShowChapter,
      settings.footerShowChapterPercent,
      settings.footerShowBookTitle,
      chapterPage,
      chapterTotalPages,
      pagesLeft,
      bookPercent,
      chapterIndex,
      totalSections,
      chapterPercent,
      fileName,
    ]);

    return (
      <div
        onPointerDown={(e) => {
          if (isScrollMode) {
            stagePointerRef.current = null;
            return;
          }
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          const target = e.target as Element | null;
          if (
            target?.closest(
              'button, a, input, select, textarea, label, [role="button"], [role="slider"], [data-scroll-reader="true"]'
            )
          ) {
            stagePointerRef.current = null;
            return;
          }
          const rect = e.currentTarget.getBoundingClientRect();
          stagePointerRef.current = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            ratio: rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5,
          };
        }}
        onPointerUp={(e) => {
          const start = stagePointerRef.current;
          if (!start || start.id !== e.pointerId) return;
          stagePointerRef.current = null;
          if (isScrollMode) return;
          const moved = Math.abs(e.clientX - start.x) + Math.abs(e.clientY - start.y);
          if (moved >= 14) return;
          if (Date.now() - (window as any).__crreaderLastSwipeAt < 450) return;
          if (Date.now() < (suppressTapUntilRef?.current ?? 0)) return;
          const sel = window.getSelection?.();
          if (sel && !sel.isCollapsed && sel.toString().trim()) return;
          onStagePointerDown?.(start.ratio);
        }}
        onPointerCancel={() => {
          stagePointerRef.current = null;
        }}
        style={{
          backgroundColor: themeBg || 'var(--bg-app)',
          color: themeFg || 'var(--text-primary)',
          ...(themeAccent.trim().startsWith('var(') ? {} : { ['--accent' as string]: themeAccent }),
          ...(themeBorder.trim().startsWith('var(') ? {} : { ['--border' as string]: themeBorder }),
        }}
        className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <style>{`${READER_HIGHLIGHT_CSS}
          .chapter-transition-fade {
            animation: cr-reader-fade 180ms ease-out both;
          }
          .chapter-transition-slide-next {
            animation: cr-reader-slide-next 220ms ease-out both;
          }
          .chapter-transition-slide-prev {
            animation: cr-reader-slide-prev 220ms ease-out both;
          }
          .chapter-transition-slidefade-next,
          .chapter-transition-slidefade-prev {
            animation: cr-reader-fade 180ms ease-out both;
          }
          @keyframes cr-reader-fade { from { opacity: 0.72; } to { opacity: 1; } }
          @keyframes cr-reader-slide-next { from { opacity: 0.88; transform: translate3d(10px,0,0); } to { opacity: 1; transform: none; } }
          @keyframes cr-reader-slide-prev { from { opacity: 0.88; transform: translate3d(-10px,0,0); } to { opacity: 1; transform: none; } }
          @media (prefers-reduced-motion: reduce) {
            .chapter-transition-fade,
            .chapter-transition-slide-next,
            .chapter-transition-slide-prev,
            .chapter-transition-slidefade-next,
            .chapter-transition-slidefade-prev {
              animation: none !important;
            }
          }
        `}</style>

        <div
          ref={scrollContainerRef}
          className={`no-scrollbar min-h-0 flex-1 overflow-hidden ${
            isScrollMode ? 'pointer-events-none absolute inset-0 opacity-0' : ''
          }`}
        >
          <div
            ref={transitionTargetRef}
            className="h-full w-full" style={{ position: 'relative', overflow: 'clip' }}
            onAnimationEnd={(e) => {
              if (e.target !== e.currentTarget) return;
              if (transitionTimerRef.current !== null) {
                window.clearTimeout(transitionTimerRef.current);
                transitionTimerRef.current = null;
              }
              applyTransitionClass('');
            }}
          >
            <foliate-view
              ref={(element: HTMLElement | null) => {
                viewElementRef.current = element;
              }}
              style={{
                width: '100%',
                height: '100%',
                display: 'block',
              }}
            />
          </div>
        </div>

        {isScrollMode && (
          <ScrolledReader
            ref={scrolledReaderRef}
            book={foliateBook}
            initialChapterIndex={chapterIndex}
            initialLocation={knownCfi}
            initialProgress={overallProgress}
            isMobile={isMobile}
            isAndroid={isAndroid}
            typography={typography}
            settings={settings}
            themeId={themeId}
            themeBg={themeBg}
            themeSurface={themeSurface}
            themeFg={themeFg}
            themeAccent={themeAccent}
            themeBorder={themeBorder}
            highlights={highlights}
            focusMode={focusMode}
            hideProgressBar={hideProgressBar}
            mobileChromeVisible={mobileChromeVisible}
            suppressTapUntilRef={suppressTapUntilRef}
            onToggleFocusMode={onToggleFocusMode}
            onReady={handleScrolledReady}
            onLocationChange={handleScrolledLocationChange}
            onContextMenuRequest={onContextMenuRequest}
            onSelectionClear={onSelectionClear}
            onAnnotationClick={onAnnotationClick}
            onStagePointerDown={onStagePointerDown}
            onReaderDocumentInteract={onReaderDocumentInteract}
          />
        )}

        {!isScrollMode && settings.readerShowProgressBar && (
          <div
            className={focusMode && isMobile
              ? `absolute inset-x-0 ${settings.readerShowFooter ? 'bottom-7' : 'bottom-0'} z-20 overflow-hidden transition-opacity duration-200 ease-out ${mobileChromeVisible ? 'opacity-100' : 'pointer-events-none opacity-0'}`
              : `shrink-0 overflow-hidden transition-all duration-200 ease-out ${
                  (!hideProgressBar || mobileChromeVisible) && (!focusMode || mobileChromeVisible)
                    ? 'max-h-12 translate-y-0 opacity-100'
                    : 'pointer-events-none max-h-0 translate-y-2 opacity-0'
                }`}
          >
            <div
              aria-label="Progreso del libro"
              role="slider"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressDragRatio !== null ? Math.round(progressDragRatio * 100) : overallProgress}
              tabIndex={(!hideProgressBar || mobileChromeVisible) && (!focusMode || mobileChromeVisible) ? 0 : -1}
              className="reader-progress group relative cursor-pointer px-3 py-3 sm:py-2 touch-none select-none"
              title={`Progreso: ${progressDragRatio !== null ? Math.round(progressDragRatio * 100) : overallProgress}% · Desliza o haz clic para saltar`}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                progressDragActiveRef.current = true;
                setProgressDragRatio(ratio);
                try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
              }}
              onPointerMove={(e) => {
                if (!progressDragActiveRef.current) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                setProgressDragRatio(ratio);
              }}
              onPointerUp={(e) => {
                if (!progressDragActiveRef.current) return;
                progressDragActiveRef.current = false;
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                setProgressDragRatio(null);
                const view = viewRef.current;
                if (view?.goToFraction) {
                  void Promise.resolve(view.goToFraction(ratio)).catch(() => {
                    const targetSection = Math.floor(ratio * Math.max(1, totalSectionsRef.current));
                    const clamped = Math.max(0, Math.min(totalSectionsRef.current - 1, targetSection));
                    void goToChapter(clamped);
                  });
                  return;
                }
                const targetSection = Math.floor(ratio * Math.max(1, totalSectionsRef.current));
                const clamped = Math.max(0, Math.min(totalSectionsRef.current - 1, targetSection));
                void goToChapter(clamped);
              }}
              onPointerCancel={() => {
                progressDragActiveRef.current = false;
                setProgressDragRatio(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  void handlePrev();
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  void handleNext();
                }
              }}
            >
              <div className="reader-progress-track relative h-1.5 w-full rounded-full bg-[color-mix(in_srgb,var(--text-primary)_14%,transparent)]">
                <div
                  className={`reader-progress-fill h-full rounded-full ${progressDragRatio !== null ? '' : 'transition-[width] duration-200 ease-out'}`}
                  style={{ width: `${progressDragRatio !== null ? progressDragRatio * 100 : overallProgress}%`, backgroundColor: themeAccent || 'var(--accent)' }}
                />
                <div
                  className={`reader-progress-thumb absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 shadow-sm ${progressDragRatio !== null ? '' : 'transition-[left] duration-200 ease-out'}`}
                  style={{
                    left: `${progressDragRatio !== null ? progressDragRatio * 100 : overallProgress}%`,
                    backgroundColor: themeAccent || 'var(--accent)',
                    borderColor: themeSurface || 'var(--bg-surface)',
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {!isScrollMode &&
          (focusMode ? (
            <>
              {isMobile && settings.readerShowFooter && footerParts.length > 0 ? (
                <footer
                  className={`reader-footer relative flex h-7 shrink-0 items-center px-3 text-[11px] text-[var(--text-muted)] ${
                    footerParts.slice(0, 3).length >= 3 ? 'justify-between' : footerParts.slice(0, 3).length === 2 ? 'justify-center gap-6' : 'justify-center'
                  }`}
                  style={{
                    backgroundColor: 'transparent',
                    borderTop: '1px solid color-mix(in srgb, var(--text-primary) 10%, transparent)',
                  }}
                >
                  {footerParts.slice(0, 3).map((part, index) => (
                    <span key={`${part}-${index}`} className="truncate font-mono">
                      {part}
                    </span>
                  ))}
                </footer>
              ) : null}
            </>
          ) : settings.readerShowFooter ? (
            <footer
              style={{
                backgroundColor: isAndroid ? 'color-mix(in srgb, var(--bg-surface) 40%, transparent)' : (themeSurface || 'var(--bg-surface)'),
                borderColor: isAndroid ? 'color-mix(in srgb, var(--text-primary) 10%, transparent)' : (themeBorder || 'var(--border)'),
                ...(isAndroid ? { borderTop: '1px solid color-mix(in srgb, var(--text-primary) 10%, transparent)' } : {}),
              }}
              className={`reader-footer relative flex h-9 shrink-0 items-center justify-between border-t px-5 text-xs ${isAndroid ? 'text-[color-mix(in_srgb,var(--text-muted)_75%,transparent)]' : 'text-[var(--text-muted)]'}`}
            >
              <div className="truncate">
                {settings.readerShowChapterLabel ? currentChapterLabel : ''}
              </div>
              <div className="flex items-center gap-3 font-mono">
                {footerParts.map((part) => (
                  <span key={part}>{part}</span>
                ))}
                {initialLocation && (
                  <span className="hidden opacity-60 sm:inline" title="Ubicación">
                    •
                  </span>
                )}
              </div>
            </footer>
          ) : null)}
      </div>
    );
  }
);

export default FoliateReaderStage;

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    window.location.reload();
  });
}