import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  AnnotationRecord,
  AquilaSettings,
  HighlightColor,
  ReaderTypography,
  ThemeId,
} from './types';
import { loadFullEpubBook } from './epubEngine';
import * as CFI from './foliate-js/epubcfi.js';
import './foliate-js/view.js';
import { makeBook } from './foliate-js/view.js';
import { Overlayer } from './foliate-js/overlayer.js';
import { HIGHLIGHT_PALETTE, READER_HIGHLIGHT_CSS } from './readerHighlightStyles';

export type ParsedEpubBook = Awaited<ReturnType<typeof loadFullEpubBook>>;
type EpubSection = ParsedEpubBook['sections'][number];

export interface TocEntry {
  label: string;
  href: string;
  subitems?: TocEntry[];
}

export interface ReaderSearchHit {
  cfi: string;
  excerpt: string;
  label?: string;
}

export interface FoliateReaderStageHandle {
  goTo: (target: string | number) => Promise<void>;
  prev: () => Promise<void>;
  next: () => Promise<void>;
  getCurrentCfi: () => string;
  search: (query: string) => Promise<ReaderSearchHit[]>;
  clearSearch: () => void;
  clearSelection: () => void;
  addAnnotation: (ann: {
    value: string;
    color?: HighlightColor;
    note?: string;
  }) => Promise<void>;
  removeAnnotation: (value: string) => Promise<void>;
}

export interface FoliateReaderStageProps {
  epubData: ArrayBuffer;
  fileName: string;
  initialLocation?: string;
  initialChapterIndex?: number;
  typography: ReaderTypography;
  settings: AquilaSettings;
  themeId: ThemeId;
  themeBg: string;
  themeSurface: string;
  themeFg: string;
  themeAccent: string;
  themeBorder: string;
  highlights: AnnotationRecord[];
  focusMode: boolean;
  onToggleFocusMode: () => void;
  onReady?: (payload: { toc: TocEntry[]; sectionsCount: number }) => void;
  onStagePointerDown?: () => void;
  onReaderDocumentInteract?: () => void;
  onContextMenuRequest: (payload: {
    clientX: number;
    clientY: number;
    quote: string;
    cfi: string;
    sectionIndex: number;
  }) => void;
  onLocationChange: (chapterIndex: number, progressPct: number, cfi: string) => void;
}

type FoliateViewLike = HTMLElement & {
  lastLocation?: { cfi?: string };
  getCFI?: (sectionIndex: number, range: Range) => string | undefined;
  open?: (book: unknown) => Promise<void>;
  init?: (options: { lastLocation?: string; showTextStart?: boolean }) => Promise<void>;
  goLeft?: () => Promise<void>;
  goRight?: () => Promise<void>;
  search?: (options: { query: string }) => AsyncIterable<any>;
  clearSearch?: () => void;
  book?: {
    getCfiFromRange?: (range: Range, sectionIndex?: number) => string | undefined;
  };
  renderer?: {
    getContents?: () => Array<{ doc?: Document; index?: number; overlayer?: unknown }>;
    scrollBy?: (dx: number, dy: number) => void;
  };
  addAnnotation?: (ann: { value: string; color?: string; note?: string }) => Promise<void> | void;
  deleteAnnotation?: (ann: { value: string }) => Promise<void> | void;
  goTo?: (target: string | number) => Promise<void> | void;
  next?: () => Promise<void> | void;
  prev?: (distance?: number) => Promise<void> | void;
  close?: () => void;
};

const VALID_HIGHLIGHT_COLORS: HighlightColor[] = ['amber', 'rose', 'mint', 'sky'];
const parsedBookCache = new WeakMap<ArrayBuffer, ParsedEpubBook>();

function resolveHighlightColor(color?: HighlightColor | string): HighlightColor {
  if (color && (VALID_HIGHLIGHT_COLORS as string[]).includes(color)) {
    return color as HighlightColor;
  }
  return 'amber';
}

function getPaletteEntry(color?: HighlightColor | string) {
  const safe = resolveHighlightColor(color);
  const entry = HIGHLIGHT_PALETTE[safe] as {
    hex: string;
    rgba?: string;
    fg?: string;
    fillOpacity?: number;
  };
  return {
    safe,
    hex: entry.hex,
    rgba: entry.rgba ?? `${entry.hex}55`,
    fg: entry.fg ?? 'inherit',
    fillOpacity: entry.fillOpacity ?? 0.9,
  };
}

function resolveCssValue(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  if (!trimmed.startsWith('var(')) return trimmed;
  const match = trimmed.match(/var\(\s*([^,\)]+)/);
  const variableName = match?.[1]?.trim();
  if (!variableName) return fallback;
  const resolved = getComputedStyle(document.documentElement)
    .getPropertyValue(variableName)
    .trim();
  return resolved || fallback;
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

function applyOverlayOpacity(doc: Document | null | undefined, fillOpacity = 0.9) {
  if (!doc) return;
  const svgs = doc.querySelectorAll(
    'svg[data-cr-overlay], svg.foliate-overlayer, svg[part="overlayer"]'
  );
  svgs.forEach((svgNode) => {
    const svg = svgNode as SVGSVGElement;
    svg.style.mixBlendMode = 'normal';
    svg.style.opacity = '1';
    svg.querySelectorAll('g').forEach((gNode) => {
      const g = gNode as SVGGElement;
      g.style.opacity = '1';
      g.style.mixBlendMode = 'normal';
    });
    svg.querySelectorAll('rect, path, polygon').forEach((el) => {
      const shape = el as SVGElement;
      shape.style.mixBlendMode = 'normal';
      shape.style.fillOpacity = String(fillOpacity);
    });
  });
}

function applyReaderThemeToDoc(
  doc: Document | null | undefined,
  bg: string,
  fg: string,
  accent: string,
  typography: ReaderTypography,
  settings?: AquilaSettings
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
    }
    body, body * {
      color: ${fg} !important;
      -webkit-text-fill-color: ${fg} !important;
      text-shadow: none !important;
    }
    body *:not(mark):not([data-cr-highlight="true"]) {
      background-color: transparent !important;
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
        settings?.overrideMargins && typography.horizontalMarginPx < 0
          ? `margin-left: ${typography.horizontalMarginPx}px !important;
             margin-right: ${typography.horizontalMarginPx}px !important;
             width: calc(100% - ${typography.horizontalMarginPx * 2}px) !important;
             padding: 0 !important;`
          : `margin: 0 !important;
             padding: ${settings?.overrideMargins ? `0 ${typography.horizontalMarginPx}px` : '0'} !important;`
      }
      box-sizing: border-box !important;
    }
    img, svg, video, canvas {
      max-width: 100% !important;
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
    if (settings?.overrideMargins && typography.horizontalMarginPx < 0) {
      doc.body.style.setProperty('margin-left', `${typography.horizontalMarginPx}px`, 'important');
      doc.body.style.setProperty('margin-right', `${typography.horizontalMarginPx}px`, 'important');
      doc.body.style.setProperty(
        'width',
        `calc(100% - ${typography.horizontalMarginPx * 2}px)`,
        'important'
      );
      doc.body.style.setProperty('padding', '0', 'important');
    } else {
      doc.body.style.setProperty('margin', '0', 'important');
      doc.body.style.setProperty(
        'padding',
        settings?.overrideMargins
          ? `0 ${typography.horizontalMarginPx}px`
          : '0',
        'important'
      );
      doc.body.style.removeProperty('width');
    }
  }
  doc.querySelectorAll<HTMLElement>(
    '*'
  ).forEach((element) => {
    if (element.closest('a')) return;
    if (element.closest('mark, [data-cr-highlight="true"]')) return;
    element.style.setProperty('color', fg, 'important');
    element.style.setProperty('-webkit-text-fill-color', fg, 'important');
    element.style.removeProperty('background');
    element.style.removeProperty('background-color');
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

function isExactRangeCfi(cfi: string): boolean {
  const trimmed = cfi.trim();
  return trimmed.startsWith('epubcfi(') && trimmed.includes(',');
}

function extractExactSelectionCfi(
  view: FoliateViewLike | null,
  doc: Document,
  sectionIndex: number,
  explicitCfi?: string
): string {
  const trimmed = (explicitCfi ?? '').trim();
  if (isExactRangeCfi(trimmed)) {
    return trimmed;
  }
  const sel = doc.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
    return '';
  }
  const range = sel.getRangeAt(0).cloneRange();
  if (range.collapsed) return '';
  const cfi =
    view?.getCFI?.(sectionIndex, range)?.trim() ??
    view?.book?.getCfiFromRange?.(range, sectionIndex)?.trim() ??
    CFI.joinIndir(
      CFI.fake.fromIndex(sectionIndex),
      CFI.fromRange(range)
    ).trim();
  return isExactRangeCfi(cfi) ? cfi : '';
}

function flattenToc(entries: TocEntry[]): Array<{ label: string; href: string }> {
  const out: Array<{ label: string; href: string }> = [];
  const walk = (list: TocEntry[]) => {
    for (const item of list) {
      if (item?.label && item?.href) out.push({ label: item.label, href: item.href });
      if (Array.isArray(item?.subitems)) walk(item.subitems);
    }
  };
  walk(entries);
  return out;
}

export const FoliateReaderStage = forwardRef<FoliateReaderStageHandle, FoliateReaderStageProps>(
  function FoliateReaderStage(
    {
      epubData,
      fileName,
      initialLocation = '',
      initialChapterIndex = 0,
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
      onToggleFocusMode,
      onReady,
      onStagePointerDown,
      onReaderDocumentInteract,
      onContextMenuRequest,
      onLocationChange,
    },
    ref
  ) {
    const [parsedBook, setParsedBook] = useState<ParsedEpubBook | null>(null);
    const [chapterIndex, setChapterIndex] = useState<number>(initialChapterIndex);
    const [chapterPage, setChapterPage] = useState<number>(1);
    const [chapterTotalPages, setChapterTotalPages] = useState<number>(1);
    const [overallProgress, setOverallProgress] = useState<number>(
      0
    );
    const [currentTocLabel, setCurrentTocLabel] = useState<string>('');
    const [transitionClass, setTransitionClass] = useState<string>('');
    const [loadedDocsVersion, setLoadedDocsVersion] = useState<number>(0);
    const currentCfiRef = useRef<string>(initialLocation || '');
    const totalSectionsRef = useRef<number>(1);
    const foliateTocAppliedRef = useRef(false);

    const viewRef = useRef<FoliateViewLike | null>(null);
    const viewElementRef = useRef<HTMLElement | null>(null);
    const foliateBookRef = useRef<unknown>(null);
    const scrollContainerRef = useRef<HTMLDivElement | null>(null);
    const docCleanupsRef = useRef<Array<() => void>>([]);
    const appliedHighlightsRef = useRef<Set<string>>(new Set());

    // Refs estables para evitar re-ejecuciones de useEffect si el padre re-renderiza
    const onReadyRef = useRef(onReady);
    const onLocationChangeRef = useRef(onLocationChange);
    const onContextMenuRequestRef = useRef(onContextMenuRequest);
    const onReaderDocumentInteractRef = useRef(onReaderDocumentInteract);
    const initialChapterRef = useRef(initialChapterIndex);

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
      onReaderDocumentInteractRef.current = onReaderDocumentInteract;
    }, [onReaderDocumentInteract]);

    const sections = useMemo<EpubSection[]>(
      () => (parsedBook?.sections ?? []) as EpubSection[],
      [parsedBook]
    );
    const totalSections = Math.max(1, sections.length);
    const activeSection = (sections[chapterIndex] ?? sections[0] ?? null) as
      | (EpubSection & { href?: string; title?: string; label?: string; html?: string })
      | null;
    const effectiveColumns = typography.columns;

    const flatToc = useMemo(
      () => flattenToc((parsedBook?.toc ?? []) as TocEntry[]),
      [parsedBook]
    );

    const currentChapterLabel = useMemo(() => {
      if (currentTocLabel) return currentTocLabel;
      if (!activeSection) return '';
      const href = activeSection.href ?? '';
      const match = href
        ? flatToc.find((t) => t.href.toLowerCase().includes(href.toLowerCase()))
        : undefined;
      return (
        match?.label ||
        activeSection.title ||
        activeSection.label ||
        `Capítulo ${chapterIndex + 1}`
      );
    }, [activeSection, flatToc, chapterIndex, currentTocLabel]);

    const syncAllLoadedDocs = useCallback((fillOpacity = 0.9) => {
      const view = viewRef.current;
      const contents = view?.renderer?.getContents?.() ?? [];
      for (const item of contents) {
        injectHighlightStylesIntoDoc(item.doc);
        applyOverlayOpacity(item.doc, fillOpacity);
      }
    }, []);

    const clearSelectionNow = useCallback(() => {
      window.getSelection()?.removeAllRanges();
      const contents = viewRef.current?.renderer?.getContents?.() ?? [];
      for (const item of contents) {
        item.doc?.getSelection()?.removeAllRanges();
      }
    }, []);

    const goToChapter = useCallback(
      async (nextIdx: number, targetCfi = '') => {
        if (!sections.length) return;
        const clamped = Math.max(0, Math.min(sections.length - 1, nextIdx));
        if (settings.pageTransition === 'fade') {
          setTransitionClass('opacity-40 transition-opacity duration-150');
          window.setTimeout(() => setTransitionClass(''), 180);
        } else if (settings.pageTransition === 'slide') {
          setTransitionClass('translate-x-1 transition-transform duration-150');
          window.setTimeout(() => setTransitionClass(''), 180);
        }

        clearSelectionNow();
        setChapterIndex(clamped);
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

        const pct = Math.round(((clamped + 1) / Math.max(1, sections.length)) * 100);
        onLocationChangeRef.current(clamped, pct, targetCfi);
        window.requestAnimationFrame(() => syncAllLoadedDocs());
      },
      [sections.length, settings.pageTransition, clearSelectionNow, syncAllLoadedDocs]
    );

    const handlePrev = useCallback(async () => {
      if (viewRef.current?.prev) {
        await viewRef.current.prev();
        return;
      }
      if (viewRef.current?.goLeft) {
        await viewRef.current.goLeft();
        return;
      }
      await goToChapter(chapterIndex - 1);
    }, [goToChapter, chapterIndex, chapterPage, typography.flowMode]);

    const handleNext = useCallback(async () => {
      if (viewRef.current?.next) {
        await viewRef.current.next();
        return;
      }
      if (viewRef.current?.goRight) {
        await viewRef.current.goRight();
        return;
      }
      await goToChapter(chapterIndex + 1);
    }, [goToChapter, chapterIndex]);

    useEffect(() => {
      const onKeyDown = (event: KeyboardEvent) => {
        const target = event.target as HTMLElement | null;
        if (
          target?.closest('input, textarea, select, [contenteditable="true"]') ||
          event.ctrlKey ||
          event.metaKey ||
          event.altKey
        ) return;

        if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
          event.preventDefault();
          void handlePrev();
        } else if (event.key === 'ArrowRight' || event.key === 'PageDown' || event.key === ' ') {
          event.preventDefault();
          void handleNext();
        }
      };
      window.addEventListener('keydown', onKeyDown, true);
      return () => window.removeEventListener('keydown', onKeyDown, true);
    }, [handlePrev, handleNext]);

    useImperativeHandle(
      ref,
      () => ({
        goTo: async (target) => {
          if (!sections.length) return;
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
              console.warn('No se pudo navegar al CFI de búsqueda', error);
            }
            return;
          }

          const hrefBase = clean.split('#')[0]?.toLowerCase() ?? '';
          const idx = sections.findIndex((s: EpubSection) => {
            const sec = s as { href?: string };
            const href = sec.href ?? '';
            return (
              href.toLowerCase() === clean.toLowerCase() ||
              Boolean(hrefBase && href.toLowerCase().endsWith(hrefBase))
            );
          });
          if (idx >= 0) {
            await goToChapter(idx, clean);
            return;
          }

          if (viewRef.current?.goTo) {
            await viewRef.current.goTo(clean);
            window.requestAnimationFrame(() => syncAllLoadedDocs());
          }
        },
        getCurrentCfi: () =>
          currentCfiRef.current.trim() ||
          (viewRef.current?.lastLocation?.cfi?.trim() ?? '') ||
          (activeSection?.href?.trim() ?? ''),
        prev: handlePrev,
        next: handleNext,
        search: async (query) => {
          if (!sections.length) return [];
          const q = query.trim().toLowerCase();
          if (q.length < 2) return [];
          if (viewRef.current?.search) {
            const hits: ReaderSearchHit[] = [];
            try {
              for await (const result of viewRef.current.search({ query: q })) {
                if (result && typeof result === 'object' && Array.isArray(result.subitems)) {
                  for (const item of result.subitems) {
                    if (hits.length >= 40) break;
                    hits.push({
                      cfi: item.cfi ?? '',
                      label: result.label ?? '',
                      excerpt: item.excerpt ?? '',
                    });
                  }
                }
              }
              if (hits.length > 0) return hits;
            } catch {
              // Usar búsqueda local de respaldo.
            }
          }
          const hits: ReaderSearchHit[] = [];
          for (let i = 0; i < sections.length; i++) {
            const sec = sections[i] as EpubSection & {
              href?: string;
              title?: string;
              plainText?: string;
              html?: string;
            };
            const html = sec.html ?? '';
            if (!html) continue;
            const doc = new DOMParser().parseFromString(html, 'text/html');
            const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
            let node = walker.nextNode() as Text | null;
            while (node && hits.length < 40) {
              const text = node.nodeValue ?? '';
              let from = 0;
              let idx = text.toLowerCase().indexOf(q, from);
              while (idx >= 0 && hits.length < 40) {
                const range = doc.createRange();
                range.setStart(node, idx);
                range.setEnd(node, idx + q.length);
                const exactCfi =
                  viewRef.current?.getCFI?.(i, range)?.trim() ||
                  CFI.joinIndir(
                    CFI.fake.fromIndex(i),
                    CFI.fromRange(range)
                  ).trim();
                const start = Math.max(0, idx - 45);
                const end = Math.min(text.length, idx + q.length + 65);
                hits.push({
                  cfi: isExactRangeCfi(exactCfi) ? exactCfi : sec.href ?? '',
                  label: sec.title || `Capítulo ${i + 1}`,
                  excerpt: text.slice(start, end).replace(/\s+/g, ' ').trim(),
                });
                from = idx + q.length;
                idx = text.toLowerCase().indexOf(q, from);
              }
              node = walker.nextNode() as Text | null;
            }
          }
          return hits;
        },
        clearSearch: () => viewRef.current?.clearSearch?.(),
        clearSelection: clearSelectionNow,
        addAnnotation: async ({ value, color, note }) => {
          const cfi = (value ?? '').trim();
          if (!isExactRangeCfi(cfi)) return;
          const palette = getPaletteEntry(color);
          const view = viewRef.current;

          syncAllLoadedDocs(palette.fillOpacity);

          if (view?.addAnnotation) {
            await view.addAnnotation({
              value: cfi,
              color: palette.hex,
              note: note ?? '',
            });
          }

          appliedHighlightsRef.current.add(`${cfi}::${palette.safe}`);
          syncAllLoadedDocs(palette.fillOpacity);
        },
        removeAnnotation: async (value) => {
          const cfi = (value ?? '').trim();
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
      [sections, goToChapter, handlePrev, handleNext, clearSelectionNow, syncAllLoadedDocs]
    );

    // Carga única por epubData (con caché y sin depender de onReady)
    useEffect(() => {
      let cancelled = false;
      appliedHighlightsRef.current.clear();

      (async () => {
        const viewElement = viewElementRef.current as FoliateViewLike | null;
        if (viewElement) {
          viewRef.current = viewElement;
          viewElement.addEventListener?.('draw-annotation', ((event: Event) => {
            const detail = (event as CustomEvent).detail as {
              draw: (func: unknown, opts: unknown) => void;
              annotation: { color?: string };
            };
            detail.draw(Overlayer.highlight, {
              color: detail.annotation.color ?? '#ffcc00',
            });
          }) as EventListener);
          viewElement.addEventListener?.('show-annotation', ((event: Event) => {
            const detail = (event as CustomEvent).detail as {
              value?: string;
              range?: Range;
            };
            if (detail.value) {
              void viewElement.goTo?.(detail.value);
            } else if (detail.range) {
              detail.range.commonAncestorContainer.parentElement?.scrollIntoView({
                block: 'center',
                inline: 'center',
              });
            }
          }) as EventListener);
          const onViewDocumentLoaded = () => {
            window.requestAnimationFrame(() => setLoadedDocsVersion((v) => v + 1));
          };
          viewElement.addEventListener?.('load', onViewDocumentLoaded);
          viewElement.addEventListener?.('create-overlayer', onViewDocumentLoaded);
          viewElement.addEventListener?.('relocate', ((event: Event) => {
            const detail = (event as CustomEvent).detail as {
              index?: number;
              fraction?: number;
              cfi?: string;
              page?: number;
              pages?: number;
              globalFraction?: number;
              tocItem?: { label?: string };
            };
            if (typeof detail.cfi === 'string' && detail.cfi) {
              currentCfiRef.current = detail.cfi;
            }
            if (typeof detail.index === 'number') setChapterIndex(detail.index);
            if (typeof detail.page === 'number') {
              setChapterPage(detail.page);
            }
            if (typeof detail.pages === 'number') {
              setChapterTotalPages(detail.pages);
            }
            if (typeof detail.tocItem?.label === 'string') {
              setCurrentTocLabel(detail.tocItem.label.trim());
            }
            if (typeof detail.globalFraction === 'number') {
              const globalProgress = Math.round(detail.globalFraction * 100);
              setOverallProgress(
                Math.max(0, Math.min(100, globalProgress))
              );
            } else if (
              typeof detail.index === 'number' &&
              typeof detail.fraction === 'number'
            ) {
              const fallbackProgress =
                (detail.index + detail.fraction) /
                Math.max(1, totalSectionsRef.current);
              setOverallProgress(
                Math.max(0, Math.min(100, Math.round(fallbackProgress * 100)))
              );
            }
            if (typeof detail.cfi === 'string') {
              onLocationChangeRef.current(
                detail.index ?? initialChapterRef.current,
                typeof detail.globalFraction === 'number'
                  ? Math.max(
                      0,
                      Math.min(
                        100,
                        Math.round(detail.globalFraction * 100)
                      )
                    )
                  : typeof detail.index === 'number' &&
                      typeof detail.fraction === 'number'
                    ? Math.max(
                        0,
                        Math.min(
                          100,
                          Math.round(
                            ((detail.index + detail.fraction) /
                              Math.max(1, totalSectionsRef.current)) *
                              100
                          )
                        )
                      )
                    : 0,
                detail.cfi
              );
            }
          }) as EventListener);

          try {
            const file = new File([epubData], fileName, { type: 'application/epub+zip' });
            const foliateBook = await makeBook(file);
            foliateBookRef.current = foliateBook;
            if (cancelled) return;
            await viewElement.open?.(foliateBook);
            await viewElement.init?.({
              lastLocation: initialLocation || '',
              showTextStart: !initialLocation,
            });
            const foliateToc = (foliateBook.toc ?? []) as TocEntry[];
            if (foliateToc.length > 0) {
              foliateTocAppliedRef.current = true;
              onReadyRef.current?.({
                toc: foliateToc,
                sectionsCount: foliateBook.sections?.length ?? totalSectionsRef.current,
              });
            }
          } catch (error) {
            console.error('No se pudo inicializar el visor Foliate', error);
          }
        }

        let book = parsedBookCache.get(epubData);
        if (!book) {
          book = await loadFullEpubBook(epubData, fileName);
          if (cancelled) return;
          parsedBookCache.set(epubData, book);
        }
        if (cancelled) return;
        setParsedBook(book);
        const bookSections = (book.sections ?? []) as EpubSection[];
        totalSectionsRef.current = Math.max(1, bookSections.length);
        const startIdx = Math.max(
          0,
          Math.min(Math.max(0, bookSections.length - 1), initialChapterRef.current || 0)
        );
        setChapterIndex(startIdx);
        if (!foliateTocAppliedRef.current) {
          onReadyRef.current?.({
            toc: (book.toc ?? []) as TocEntry[],
            sectionsCount: bookSections.length,
          });
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [epubData, fileName]);

    useEffect(() => {
      const view = viewRef.current as
        | (FoliateViewLike & {
            setAttribute?: (name: string, value: string) => void;
            renderer?: FoliateViewLike['renderer'] & {
              setStyles?: (styles: string) => void;
              render?: () => void;
              scrollToAnchor?: (anchor: number | string) => void;
            };
          })
        | null;
      const element = viewElementRef.current;
      const resolvedThemeBg = resolveCssValue(themeBg, '#111215');
      const resolvedThemeFg = resolveCssValue(themeFg, '#f0ece4');
      const resolvedThemeAccent = resolveCssValue(themeAccent, '#e3b362');
      if (element) {
        element.setAttribute('flow', typography.flowMode);
        element.setAttribute(
          'margin',
          '0'
        );
        const readerWidth = scrollContainerRef.current?.clientWidth ?? 1000;
        const horizontalPercent =
          settings.overrideMargins
            ? Math.min(40, Math.max(-20, (typography.horizontalMarginPx / readerWidth) * 100))
            : 0;
        element.style.setProperty(
          '--_margin',
          '0px'
        );
        element.style.setProperty('--_gap', `${horizontalPercent}%`);
        element.setAttribute('gap', `${horizontalPercent}%`);
        element.setAttribute('max-inline-size', String(typography.maxWidthPx));
        element.setAttribute(
          'max-column-count',
          String(effectiveColumns)
        );
        element.style.setProperty(
          '--_max-column-count',
          String(effectiveColumns)
        );
        element.style.backgroundColor = resolvedThemeBg;
        element.style.color = resolvedThemeFg;
        element.style.overflow = 'hidden';
      }
      view?.renderer?.setStyles?.(`
        :root {
          font-family: ${typography.fontFamily} !important;
          font-size: ${typography.fontSizePx}px !important;
          line-height: ${typography.lineHeight} !important;
          color: ${resolvedThemeFg} !important;
          background: ${resolvedThemeBg} !important;
        }
        body {
          color: ${resolvedThemeFg} !important;
          background: ${resolvedThemeBg} !important;
          text-align: ${settings.overrideAlignment ? typography.textAlign : 'start'} !important;
          overflow-wrap: break-word !important;
          word-break: normal !important;
          hyphens: ${settings.hyphenation ? 'auto' : 'none'} !important;
          ${
            settings.overrideMargins && typography.horizontalMarginPx < 0
              ? `margin-left: ${typography.horizontalMarginPx}px !important;
                 margin-right: ${typography.horizontalMarginPx}px !important;
                 width: calc(100% - ${typography.horizontalMarginPx * 2}px) !important;
                 padding: 0 !important;`
              : `margin: 0 !important;
                 padding: ${settings.overrideMargins ? `0 ${typography.horizontalMarginPx}px` : '0'} !important;`
          }
          box-sizing: border-box !important;
        }
        body, body * {
          color: ${resolvedThemeFg} !important;
          line-height: ${typography.lineHeight} !important;
        }
        body *:not(mark):not([data-cr-highlight="true"]) {
          background-color: transparent !important;
        }
        a, a * {
          color: ${resolvedThemeAccent} !important;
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
          max-height: 100% !important;
          object-fit: contain;
        }
      `);
      for (const item of view?.renderer?.getContents?.() ?? []) {
        applyReaderThemeToDoc(
          item.doc,
          resolvedThemeBg,
          resolvedThemeFg,
          resolvedThemeAccent,
          typography,
          settings
        );
      }
      window.requestAnimationFrame(() => {
        view?.renderer?.render?.();
        element?.setAttribute(
          'max-column-count',
          String(effectiveColumns)
        );
      });
    }, [
      typography,
      settings.overrideMargins,
      settings.overrideAlignment,
      settings.hyphenation,
      effectiveColumns,
      themeId,
      themeBg,
      themeFg,
      themeAccent,
      loadedDocsVersion,
    ]);

    const themeReloadSignatureRef = useRef<string>(`${themeId}|${themeBg}|${themeFg}|${themeAccent}`);
    useEffect(() => {
      const signature = `${themeId}|${themeBg}|${themeFg}|${themeAccent}`;
      if (themeReloadSignatureRef.current === signature) return;
      themeReloadSignatureRef.current = signature;
      const view = viewRef.current;
      const book = foliateBookRef.current;
      if (!view || !book) return;
      const targetCfi = currentCfiRef.current;
      view.close?.();
      void (async () => {
        await view.open?.(book);
        await view.init?.({
          lastLocation: targetCfi || '',
          showTextStart: !targetCfi,
        });
        window.requestAnimationFrame(() => setLoadedDocsVersion((v) => v + 1));
      })();
    }, [themeId, themeBg, themeFg, themeAccent]);

    useEffect(() => {
      const element = viewElementRef.current;
      if (!element) return;
      const onHostContextMenu = (ev: MouseEvent) => {
        const contents = viewRef.current?.renderer?.getContents?.() ?? [];
        for (const item of contents) {
          const doc = item.doc;
          if (!doc) continue;
          const sel = doc.getSelection();
          const quote = sel && !sel.isCollapsed ? sel.toString().trim() : '';
          if (quote) {
            const secIdx = item.index ?? chapterIndex;
            const cfi = extractExactSelectionCfi(viewRef.current, doc, secIdx);
            ev.preventDefault();
            onContextMenuRequestRef.current({
              clientX: ev.clientX,
              clientY: ev.clientY,
              quote,
              cfi,
              sectionIndex: secIdx,
            });
            return;
          }
        }
      };
      element.addEventListener('contextmenu', onHostContextMenu, true);
      return () => element.removeEventListener('contextmenu', onHostContextMenu, true);
    }, [chapterIndex, loadedDocsVersion]);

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
          ) return;
          if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
            event.preventDefault();
            event.stopPropagation();
            void handlePrev();
          } else if (
            event.key === 'ArrowRight' ||
            event.key === 'PageDown' ||
            event.key === ' '
          ) {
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

    // Vincula eventos en documentos de Foliate solo cuando cambia el capítulo o tema
    useEffect(() => {
      for (const cleanup of docCleanupsRef.current) cleanup();
      docCleanupsRef.current = [];

      const contents = viewRef.current?.renderer?.getContents?.() ?? [];
      for (const item of contents) {
        const doc = item.doc;
        if (!doc) continue;
        injectHighlightStylesIntoDoc(doc);
        applyOverlayOpacity(doc, 0.9);
        applyReaderThemeToDoc(
          doc,
          resolveCssValue(themeBg, '#111215'),
          resolveCssValue(themeFg, '#f0ece4'),
          resolveCssValue(themeAccent, '#e3b362'),
          typography,
          settings
        );

        const secIdx = item.index ?? chapterIndex;
        const onContextMenu = (ev: MouseEvent) => {
          const sel = doc.getSelection();
          const quote = sel && !sel.isCollapsed ? sel.toString().trim() : '';
          const exactCfi = extractExactSelectionCfi(viewRef.current, doc, secIdx);
          const frameEl = doc.defaultView?.frameElement as HTMLElement | null;
          const rect = frameEl?.getBoundingClientRect();
          const clientX = (rect?.left ?? 0) + ev.clientX;
          const clientY = (rect?.top ?? 0) + ev.clientY;
          ev.preventDefault();
          onContextMenuRequestRef.current({
            clientX,
            clientY,
            quote,
            cfi: exactCfi,
            sectionIndex: secIdx,
          });
        };
        const onPointerDown = () => onReaderDocumentInteractRef.current?.();

        doc.addEventListener('contextmenu', onContextMenu, true);
        doc.addEventListener('pointerdown', onPointerDown, true);
        docCleanupsRef.current.push(() => {
          doc.removeEventListener('contextmenu', onContextMenu, true);
          doc.removeEventListener('pointerdown', onPointerDown, true);
        });
      }

      return () => {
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
      settings,
      loadedDocsVersion,
    ]);

    // Aplica únicamente subrayados SVG con CFI exacto
    useEffect(() => {
      if (!viewRef.current?.addAnnotation) return;
      let addedAny = false;
      appliedHighlightsRef.current.clear();
      for (const h of highlights) {
        const ann = h as AnnotationRecord & {
          cfi?: string;
          color?: HighlightColor | string;
          note?: string;
          kind?: 'highlight' | 'note';
        };
        const cfi = (ann.cfi ?? '').trim();
        if (!isExactRangeCfi(cfi)) continue;
        const isLegacyNote =
          !ann.kind &&
          (/^sección\s+\d+/i.test((ann.quote ?? '').trim()) ||
            (!ann.quote && Boolean(ann.note)));
        if (isLegacyNote && !ann.kind) continue;
        const palette = getPaletteEntry(ann.color);
        const key = `${cfi}::${palette.safe}`;
        if (appliedHighlightsRef.current.has(key)) continue;
        appliedHighlightsRef.current.add(key);
        addedAny = true;
        void viewRef.current.addAnnotation({
          value: cfi,
          color: palette.hex,
          note: ann.note ?? '',
        });
      }
      if (addedAny) syncAllLoadedDocs();
    }, [highlights, chapterIndex, themeId, themeBg, themeFg, syncAllLoadedDocs]);


    const chapterPercent = Math.round((chapterPage / Math.max(1, chapterTotalPages)) * 100);
    const bookPercent = Math.round(
      ((chapterIndex + chapterPage / Math.max(1, chapterTotalPages)) / totalSections) * 100
    );
    const pagesLeft = Math.max(0, chapterTotalPages - chapterPage);

    const footerParts = useMemo(() => {
      const items: string[] = [];
      const pushByMode = (mode: AquilaSettings['footerPrimaryMode']) => {
        if (mode === 'pageOfTotal' && settings.footerShowPageOfTotal) {
          items.push(`Pág. ${chapterPage} / ${chapterTotalPages}`);
        } else if (mode === 'pagesLeft' && settings.footerShowPagesLeft) {
          items.push(`${pagesLeft} pág. restantes`);
        } else if (mode === 'bookPercent' && settings.footerShowBookPercent) {
          items.push(`${bookPercent}%`);
        } else if (mode === 'chapter' && settings.footerShowChapter) {
          items.push(`Cap. ${chapterIndex + 1} / ${totalSections}`);
        } else if (mode === 'chapterPercent' && settings.footerShowChapterPercent) {
          items.push(`Cap. ${chapterPercent}%`);
        } else if (mode === 'bookTitle' && settings.footerShowBookTitle) {
          items.push(fileName.replace(/\.epub$/i, ''));
        }
      };

      pushByMode(settings.footerPrimaryMode);
      for (const m of [
        'pageOfTotal',
        'pagesLeft',
        'bookPercent',
        'chapter',
        'chapterPercent',
        'bookTitle',
      ] as const) {
        if (m !== settings.footerPrimaryMode) pushByMode(m);
      }
      return Array.from(new Set(items));
    }, [
      settings,
      chapterPage,
      chapterTotalPages,
      pagesLeft,
      bookPercent,
      chapterIndex,
      totalSections,
      chapterPercent,
      fileName,
    ]);

    const handleContainerContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
      const sel = window.getSelection();
      const quote = sel && !sel.isCollapsed ? sel.toString().trim() : '';
      const range =
        sel && !sel.isCollapsed && sel.rangeCount > 0
          ? sel.getRangeAt(0).cloneRange()
          : null;
      const rawCfi = range
        ? viewRef.current?.getCFI?.(chapterIndex, range)?.trim() ??
          viewRef.current?.book?.getCfiFromRange?.(range, chapterIndex)?.trim() ??
          CFI.joinIndir(
            CFI.fake.fromIndex(chapterIndex),
            CFI.fromRange(range)
          ).trim()
        : '';
      const cfi = isExactRangeCfi(rawCfi) ? rawCfi.trim() : '';
      e.preventDefault();
      onContextMenuRequestRef.current({
        clientX: e.clientX,
        clientY: e.clientY,
        quote,
        cfi,
        sectionIndex: chapterIndex,
      });
    };

    return (
      <div
        onPointerDown={() => onStagePointerDown?.()}
        style={{
          backgroundColor: themeBg,
          color: themeFg,
          ['--accent' as string]: themeAccent,
          ['--border' as string]: themeBorder,
        }}
        className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <style>{READER_HIGHLIGHT_CSS}</style>

        <div
          ref={scrollContainerRef}
          onContextMenu={handleContainerContextMenu}
          className={`no-scrollbar min-h-0 flex-1 ${
          'overflow-hidden'
          } ${transitionClass}`}
        >
          <foliate-view
            ref={(element: HTMLElement | null) => {
              viewElementRef.current = element;
            }}
            style={{
              width:
                typography.flowMode === 'paginated'
                  ? '100%'
                  : '100%',
              height: '100%',
              display: 'block',
            }}
            flow={typography.flowMode}
            gap="4%"
            margin="0"
            max-inline-size={String(typography.maxWidthPx)}
            max-column-count={String(effectiveColumns)}
          />
        </div>

        {!focusMode && (
          <div
            aria-label="Progreso del libro"
            className="h-[3px] shrink-0 bg-white/10"
          >
            <div
              className="h-full bg-[var(--accent)] transition-[width] duration-150"
              style={{ width: `${Math.max(0, Math.min(100, overallProgress))}%` }}
            />
          </div>
        )}

        {focusMode ? (
          <button
            type="button"
            onClick={onToggleFocusMode}
            className="fixed right-4 bottom-4 z-30 rounded-full border border-[var(--border)] bg-[var(--bg-surface)]/90 px-3 py-1.5 text-xs text-[var(--text-muted)] shadow backdrop-blur hover:text-[var(--text-primary)]"
          >
            Salir de enfoque
          </button>
        ) : (
          <footer
            style={{ backgroundColor: themeSurface, borderColor: themeBorder }}
            className="relative flex h-9 shrink-0 items-center justify-between border-t px-5 text-xs text-[var(--text-muted)]"
          >
            <div className="truncate">{currentChapterLabel}</div>
            <div className="flex items-center gap-3 font-mono">
              {footerParts.map((part) => (
                <span key={part}>{part}</span>
              ))}
              {initialLocation && (
                <span className="hidden opacity-60 sm:inline" title="Ubicación">
                  ·
                </span>
              )}
            </div>
          </footer>
        )}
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