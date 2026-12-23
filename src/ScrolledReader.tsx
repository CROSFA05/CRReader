import DOMPurify from 'dompurify';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import * as CFI from './foliate-js/epubcfi.js';
import type {
  AnnotationRecord,
  AquilaSettings,
  HighlightColor,
  ReaderTypography,
  ThemeId,
} from './types';
import type { TocEntry } from './FoliateReaderStage';
import { HIGHLIGHT_PALETTE } from './readerHighlightStyles';

export interface ScrolledReaderHandle {
  goTo: (target: string | number) => Promise<void>;
  getCurrentCfi: () => string;
  search: (
    query: string
  ) => Promise<Array<{ cfi: string; excerpt: string; sectionIndex: number; offset: number }>>;
  clearSearch: () => void;
  clearSelection: () => void;
  addAnnotation: (ann: {
    value: string;
    color?: HighlightColor;
    note?: string;
    offsetStart?: number;
    offsetEnd?: number;
    chapterIndex?: number;
  }) => Promise<void>;
  removeAnnotation: (value: string) => Promise<void>;
  prev: () => Promise<void>;
  next: () => Promise<void>;
}

export interface ScrolledReaderProps {
  book: unknown | null;
  initialChapterIndex: number;
  initialProgress: number;
  isMobile: boolean;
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
  onLocationChange: (chapterIndex: number, progressPct: number, cfi: string) => void;
  onContextMenuRequest: (payload: {
    clientX: number;
    clientY: number;
    quote: string;
    cfi: string;
    sectionIndex: number;
    offsetStart?: number;
    offsetEnd?: number;
  }) => void;
  onStagePointerDown?: () => void;
  onReaderDocumentInteract?: () => void;
}

interface SectionMeta {
  id?: string;
  href?: string;
  cfi?: string;
  createDocument?: () => Promise<Document>;
}

interface BookLike {
  sections?: SectionMeta[];
  toc?: TocEntry[];
  loadBlob?: (href: string) => Promise<Blob>;
  loadText?: (href: string) => Promise<string>;
  resources?: {
    manifest?: Array<{ href?: string; mediaType?: string; id?: string }>;
  };
}

function sanitizeHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    FORBID_TAGS: [
      'script',
      'iframe',
      'frame',
      'object',
      'embed',
      'form',
      'input',
      'button',
      'textarea',
      'select',
      'link',
      'meta',
      'base',
      'noscript',
      'template',
    ],
    FORBID_ATTR: ['srcdoc'],
    ALLOW_UNKNOWN_PROTOCOLS: false,
  });
}

function resolveCssValue(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  if (!trimmed.startsWith('var(')) return trimmed;
  const match = trimmed.match(/var\(\s*([^,)]+)/);
  const variableName = match?.[1]?.trim();
  if (!variableName) return fallback;
  const resolved = getComputedStyle(document.documentElement).getPropertyValue(variableName).trim();
  return resolved || fallback;
}

function resolveUrl(url: string, baseHref: string): string {
  try {
    if (/^[a-z]+:/i.test(url)) return url;
    const baseDir = baseHref.slice(0, baseHref.lastIndexOf('/') + 1);
    const parts = (baseDir + url).split('/');
    const out: string[] = [];
    for (const p of parts) {
      if (p === '..') out.pop();
      else if (p !== '.' && p !== '') out.push(p);
    }
    return out.join('/');
  } catch {
    return url;
  }
}

function getRangeTextOffset(doc: Document, range: Range): { start: number; end: number } | null {
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  let offset = 0;
  let start = -1;
  let end = -1;
  let node = walker.nextNode();
  while (node) {
    const len = node.nodeValue?.length ?? 0;
    if (start < 0 && node === range.startContainer) {
      start = offset + range.startOffset;
    }
    if (end < 0 && node === range.endContainer) {
      end = offset + range.endOffset;
    }
    offset += len;
    if (start >= 0 && end >= 0) break;
    node = walker.nextNode();
  }
  if (start < 0 || end < 0) return null;
  return { start, end };
}

function cfiToOffset(cfi: string, doc: Document): { start: number; end: number } | null {
  try {
    const parsed = CFI.parse(cfi);
    const range = CFI.toRange(doc, parsed);
    if (!range || typeof range === 'number') return null;
    return getRangeTextOffset(doc, range as Range);
  } catch {
    return null;
  }
}

function getTextOffsetRange(doc: Document, start: number, end: number): Range | null {
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  let offset = 0;
  let startNode: Text | null = null;
  let startOffset = 0;
  let endNode: Text | null = null;
  let endOffset = 0;
  let node = walker.nextNode() as Text | null;
  while (node) {
    const len = node.nodeValue?.length ?? 0;
    if (!startNode && offset + len >= start) {
      startNode = node;
      startOffset = start - offset;
    }
    if (!endNode && offset + len >= end) {
      endNode = node;
      endOffset = end - offset;
      break;
    }
    offset += len;
    node = walker.nextNode() as Text | null;
  }
  if (!startNode || !endNode) return null;
  const range = doc.createRange();
  range.setStart(startNode, Math.max(0, Math.min(startOffset, startNode.nodeValue!.length)));
  range.setEnd(endNode, Math.max(0, Math.min(endOffset, endNode.nodeValue!.length)));
  return range;
}

function offsetToCfi(
  offsetStart: number,
  offsetEnd: number,
  doc: Document,
  sectionCfi: string
): string | null {
  try {
    const range = getTextOffsetRange(doc, offsetStart, offsetEnd);
    if (!range) return null;
    const inner = CFI.fromRange(range);
    if (!inner) return null;
    return CFI.joinIndir(sectionCfi, inner);
  } catch {
    return null;
  }
}

function wrapRangeWithMark(
  container: HTMLElement,
  start: number,
  end: number,
  color: string,
  id: string
): void {
  if (end <= start) return;
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  let offset = 0;
  const nodes: Array<{ node: Text; start: number; end: number }> = [];
  let node = walker.nextNode() as Text | null;
  while (node) {
    const len = node.nodeValue?.length ?? 0;
    nodes.push({ node, start: offset, end: offset + len });
    offset += len;
    node = walker.nextNode() as Text | null;
  }
  for (const { node: textNode, start: nStart, end: nEnd } of nodes) {
    if (nEnd <= start || nStart >= end) continue;
    const localStart = Math.max(0, start - nStart);
    const localEnd = Math.min(textNode.nodeValue!.length, end - nStart);
    if (localEnd <= localStart) continue;
    const before = textNode.nodeValue!.slice(0, localStart);
    const middle = textNode.nodeValue!.slice(localStart, localEnd);
    const after = textNode.nodeValue!.slice(localEnd);
    const frag = document.createDocumentFragment();
    if (before) frag.appendChild(document.createTextNode(before));
    const mark = document.createElement('mark');
    mark.setAttribute('data-cr-highlight', 'true');
    mark.setAttribute('data-cr-annotation-id', id);
    mark.style.backgroundColor = color;
    mark.style.color = 'inherit';
    mark.textContent = middle;
    frag.appendChild(mark);
    if (after) frag.appendChild(document.createTextNode(after));
    textNode.parentNode?.replaceChild(frag, textNode);
  }
}

export const ScrolledReader = forwardRef<ScrolledReaderHandle, ScrolledReaderProps>(
  function ScrolledReader(
    {
      book,
      initialChapterIndex,
      initialProgress,
      typography,
      settings,
      themeBg,
      themeSurface,
      themeFg,
      themeAccent,
      themeBorder,
      highlights,
      focusMode,
      onToggleFocusMode,
      onReady,
      onLocationChange,
      onContextMenuRequest,
      onStagePointerDown,
    },
    ref
  ) {
    const [visibleIndex, setVisibleIndex] = useState(initialChapterIndex);
    const [sectionHtml, setSectionHtml] = useState<string>('');
    const [loadingSection, setLoadingSection] = useState(false);
    const [overallProgress, setOverallProgress] = useState(initialProgress);

    const containerRef = useRef<HTMLDivElement | null>(null);
    const sectionContentRef = useRef<HTMLDivElement | null>(null);
    const blobUrlsRef = useRef<string[]>([]);
    const docRef = useRef<Document | null>(null);

    const resolvedThemeBg = resolveCssValue(themeBg, '#111215');
    const resolvedThemeFg = resolveCssValue(themeFg, '#f0ece4');
    const resolvedThemeAccent = resolveCssValue(themeAccent, '#e3b362');
    const resolvedThemeBorder = resolveCssValue(themeBorder, '#2c2f3a');
    const resolvedThemeSurface = resolveCssValue(themeSurface, '#17181d');

    const bookLike = book as BookLike | null;
    const sections = useMemo(() => bookLike?.sections ?? [], [bookLike]);
    const sectionsCount = Math.max(1, sections.length);

    useEffect(() => {
      if (!book) return;
      onReady?.({ toc: bookLike?.toc ?? [], sectionsCount });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [book, sectionsCount]);

    const loadCurrentSection = useCallback(
      async (index: number) => {
        if (!bookLike || index < 0 || index >= sectionsCount) return;
        const sec = sections[index];
        if (!sec?.createDocument) return;
        setLoadingSection(true);
        try {
          const doc = await sec.createDocument();
          docRef.current = doc;
          const baseHref = sec.id ?? sec.href ?? '';
          const manifest = bookLike.resources?.manifest ?? [];
          const loadBlob = bookLike.loadBlob;
          const imgs = Array.from(doc.querySelectorAll('img, image'));
          for (const el of imgs) {
            const attr = el.tagName.toLowerCase() === 'image' ? 'xlink:href' : 'src';
            const raw =
              el.getAttribute(attr) ??
              el.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ??
              '';
            if (!raw || /^(data:|blob:|https?:)/i.test(raw)) continue;
            const absHref = resolveUrl(raw, baseHref);
            const item = manifest.find((m) => m.href === absHref);
            const mediaType = item?.mediaType ?? 'image/jpeg';
            if (!loadBlob) continue;
            try {
              const blob = await loadBlob(absHref);
              const url = URL.createObjectURL(
                blob instanceof Blob ? blob : new Blob([blob], { type: mediaType })
              );
              blobUrlsRef.current.push(url);
              if (el.tagName.toLowerCase() === 'image') {
                el.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', url);
                el.setAttribute('href', url);
              } else {
                el.setAttribute('src', url);
              }
            } catch (err) {
              console.warn('No se pudo cargar imagen', absHref, err);
            }
          }
          const html = sanitizeHtml(doc.body?.innerHTML ?? '');
          setSectionHtml(html);
        } catch (err) {
          console.warn('No se pudo cargar la sección', index, err);
          setSectionHtml('');
        } finally {
          setLoadingSection(false);
        }
      },
      [bookLike, sections, sectionsCount]
    );

    useEffect(() => {
      const timer = window.setTimeout(() => {
        void loadCurrentSection(visibleIndex);
      }, 0);
      return () => {
        window.clearTimeout(timer);
        for (const url of blobUrlsRef.current) URL.revokeObjectURL(url);
        blobUrlsRef.current = [];
      };
    }, [visibleIndex, loadCurrentSection]);

    useEffect(() => {
      if (containerRef.current) {
        containerRef.current.scrollTop = 0;
      }
    }, [visibleIndex]);

    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;
      const onScroll = () => {
        const { scrollTop, scrollHeight, clientHeight } = container;
        const max = Math.max(1, scrollHeight - clientHeight);
        const pct = Math.max(0, Math.min(100, Math.round((scrollTop / max) * 100)));
        setOverallProgress(pct);
        onLocationChange(visibleIndex, pct, '');
      };
      container.addEventListener('scroll', onScroll, { passive: true });
      return () => container.removeEventListener('scroll', onScroll);
    }, [visibleIndex, onLocationChange]);

    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;
      let startX = 0;
      let startY = 0;
      const onTouchStart = (ev: TouchEvent) => {
        if (ev.touches.length !== 1) return;
        startX = ev.touches[0]!.clientX;
        startY = ev.touches[0]!.clientY;
      };
      const onTouchEnd = (ev: TouchEvent) => {
        if (ev.changedTouches.length !== 1) return;
        const dx = ev.changedTouches[0]!.clientX - startX;
        const dy = ev.changedTouches[0]!.clientY - startY;
        if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy)) return;
        const nextIdx = visibleIndex + (dx < 0 ? 1 : -1);
        if (nextIdx >= 0 && nextIdx < sectionsCount) {
          setVisibleIndex(nextIdx);
        }
      };
      container.addEventListener('touchstart', onTouchStart, { passive: true });
      container.addEventListener('touchend', onTouchEnd, { passive: true });
      return () => {
        container.removeEventListener('touchstart', onTouchStart);
        container.removeEventListener('touchend', onTouchEnd);
      };
    }, [visibleIndex, sectionsCount]);

    useEffect(() => {
      const content = sectionContentRef.current;
      if (!content) return;
      content.querySelectorAll('mark[data-cr-highlight="true"]').forEach((m) => {
        const parent = m.parentNode;
        if (!parent) return;
        while (m.firstChild) parent.insertBefore(m.firstChild, m);
        parent.removeChild(m);
        parent.normalize();
      });
      const sectionHighlights = highlights.filter(
        (a) => !a.deletedAt && a.chapterIndex === visibleIndex
      );
      const doc = docRef.current;
      for (const ann of sectionHighlights) {
        let offset: { start: number; end: number } | null = null;
        if (typeof ann.offsetStart === 'number' && typeof ann.offsetEnd === 'number') {
          offset = { start: ann.offsetStart, end: ann.offsetEnd };
        } else if (ann.cfi && doc) {
          offset = cfiToOffset(ann.cfi, doc);
        }
        if (!offset) continue;
        const palette = HIGHLIGHT_PALETTE[ann.color] ?? HIGHLIGHT_PALETTE.amber;
        wrapRangeWithMark(content, offset.start, offset.end, palette.hex, ann.id);
      }
    }, [sectionHtml, highlights, visibleIndex]);

    useEffect(() => {
      const content = sectionContentRef.current;
      if (!content) return;

      const handleSelection = () => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount) return;
        const range = sel.getRangeAt(0);
        if (!content.contains(range.commonAncestorContainer)) return;
        const quote = sel.toString().trim();
        if (!quote) return;

        const doc = docRef.current;
        const sec = sections[visibleIndex];
        let offsetStart: number | undefined;
        let offsetEnd: number | undefined;
        let cfi = '';
        if (doc) {
          const off = getRangeTextOffset(doc, range);
          if (off) {
            offsetStart = off.start;
            offsetEnd = off.end;
            const secCfi = sec?.cfi ?? CFI.fake.fromIndex(visibleIndex);
            cfi = offsetToCfi(off.start, off.end, doc, secCfi) ?? '';
          }
        }

        const rect = range.getBoundingClientRect();
        const clientX = rect.left + rect.width / 2;
        const clientY = rect.top;
        onContextMenuRequest({
          clientX,
          clientY,
          quote,
          cfi,
          sectionIndex: visibleIndex,
          offsetStart,
          offsetEnd,
        });
      };

      const onPointerUp = () => {
        window.setTimeout(handleSelection, 50);
      };

      content.addEventListener('pointerup', onPointerUp);
      content.addEventListener('touchend', onPointerUp);
      return () => {
        content.removeEventListener('pointerup', onPointerUp);
        content.removeEventListener('touchend', onPointerUp);
      };
    }, [sectionHtml, visibleIndex, onContextMenuRequest, sections]);

    const goToSection = useCallback(
      (index: number) => {
        const clamped = Math.max(0, Math.min(sectionsCount - 1, index));
        if (clamped !== visibleIndex) {
          setVisibleIndex(clamped);
        } else if (containerRef.current) {
          containerRef.current.scrollTop = 0;
        }
      },
      [visibleIndex, sectionsCount]
    );

    useImperativeHandle(
      ref,
      () => ({
        goTo: async (target) => {
          if (typeof target === 'number') {
            goToSection(target);
            return;
          }
          const clean = target.trim();
          if (!clean) return;
          const idx = sections.findIndex((s) => {
            const href = s?.id ?? s?.href ?? '';
            return (
              href.toLowerCase() === clean.toLowerCase() ||
              href.toLowerCase().endsWith(clean.toLowerCase())
            );
          });
          if (idx >= 0) goToSection(idx);
        },
        getCurrentCfi: () => '',
        search: async () => [],
        clearSearch: () => {},
        clearSelection: () => {
          window.getSelection()?.removeAllRanges();
        },
        addAnnotation: async ({ value, color, offsetStart, offsetEnd, chapterIndex }) => {
          const content = sectionContentRef.current;
          if (!content) return;
          const idx = chapterIndex ?? visibleIndex;
          if (idx !== visibleIndex) return;
          let offset: { start: number; end: number } | null = null;
          if (typeof offsetStart === 'number' && typeof offsetEnd === 'number') {
            offset = { start: offsetStart, end: offsetEnd };
          } else if (value) {
            const doc = docRef.current;
            if (doc) offset = cfiToOffset(value, doc);
          }
          if (!offset) return;
          const palette = HIGHLIGHT_PALETTE[color ?? 'amber'] ?? HIGHLIGHT_PALETTE.amber;
          wrapRangeWithMark(content, offset.start, offset.end, palette.hex, value || `ann-${Date.now()}`);
        },
        removeAnnotation: async (value) => {
          const content = sectionContentRef.current;
          if (!content) return;
          content
            .querySelectorAll(`mark[data-cr-annotation-id="${CSS.escape(value)}"]`)
            .forEach((m) => {
              const parent = m.parentNode;
              if (!parent) return;
              while (m.firstChild) parent.insertBefore(m.firstChild, m);
              parent.removeChild(m);
              parent.normalize();
            });
        },
        prev: async () => goToSection(visibleIndex - 1),
        next: async () => goToSection(visibleIndex + 1),
      }),
      [goToSection, visibleIndex, sections]
    );

    const containerStyle: CSSProperties = {
      backgroundColor: resolvedThemeBg,
      color: resolvedThemeFg,
      fontFamily: typography.fontFamily,
      fontSize: `${typography.fontSizePx}px`,
      lineHeight: typography.lineHeight,
    };

    return (
      <div
        onPointerDown={() => onStagePointerDown?.()}
        className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
        style={{ backgroundColor: resolvedThemeBg, color: resolvedThemeFg }}
      >
        <div
          ref={containerRef}
          className="no-scrollbar min-h-0 flex-1 overflow-y-auto"
          style={containerStyle}
        >
          <div
            className="mx-auto mb-8 w-full"
            style={{
              paddingLeft: settings.overrideMargins ? `${typography.horizontalMarginPx}px` : 0,
              paddingRight: settings.overrideMargins ? `${typography.horizontalMarginPx}px` : 0,
              paddingTop: '1.5rem',
              paddingBottom: '1.5rem',
              boxSizing: 'border-box',
            }}
          >
            {loadingSection ? (
              <div className="py-8 text-center text-xs" style={{ color: resolvedThemeFg, opacity: 0.5 }}>
                Cargando capítulo {visibleIndex + 1}...
              </div>
            ) : sectionHtml ? (
              <div
                ref={sectionContentRef}
                className="scrolled-section"
                dangerouslySetInnerHTML={{ __html: sectionHtml }}
              />
            ) : (
              <div className="py-8 text-center text-xs" style={{ color: resolvedThemeFg, opacity: 0.5 }}>
                Capítulo vacío
              </div>
            )}
          </div>
        </div>

        {!focusMode && settings.readerShowProgressBar && (
          <div
            aria-label="Progreso del libro"
            className="relative h-3 shrink-0 cursor-pointer bg-black/20"
            title={`Progreso: ${overallProgress}%`}
          >
            <div
              className="h-full transition-[width] duration-150"
              style={{ width: `${overallProgress}%`, backgroundColor: resolvedThemeAccent }}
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
        ) : settings.readerShowFooter ? (
          <footer
            style={{ backgroundColor: resolvedThemeSurface, borderColor: resolvedThemeBorder }}
            className="relative flex h-9 shrink-0 items-center justify-between border-t px-5 text-xs text-[var(--text-muted)]"
          >
            <div className="truncate">
              {settings.readerShowChapterLabel
                ? `Capítulo ${visibleIndex + 1} / ${sectionsCount}`
                : ''}
            </div>
            <div className="flex items-center gap-3 font-mono">
              <span>{overallProgress}%</span>
            </div>
          </footer>
        ) : null}

        <style>{`
          .scrolled-section {
            color: ${resolvedThemeFg} !important;
            width: 100%;
            max-width: 100%;
            box-sizing: border-box;
            overflow-wrap: break-word;
            word-break: normal;
          }
          .scrolled-section p {
            margin-bottom: ${typography.paragraphGapPx}px !important;
            text-indent: ${typography.textIndentPx}px !important;
            text-align: ${settings.overrideAlignment ? typography.textAlign : 'start'};
          }
          .scrolled-section h1 { font-size: 2em !important; font-weight: 700 !important; line-height: 1.2 !important; margin: 1em 0 0.5em !important; }
          .scrolled-section h2 { font-size: 1.6em !important; font-weight: 700 !important; line-height: 1.25 !important; margin: 1em 0 0.5em !important; }
          .scrolled-section h3 { font-size: 1.3em !important; font-weight: 700 !important; line-height: 1.3 !important; margin: 0.8em 0 0.4em !important; }
          .scrolled-section h4 { font-size: 1.15em !important; font-weight: 700 !important; margin: 0.8em 0 0.4em !important; }
          .scrolled-section h5, .scrolled-section h6 { font-size: 1em !important; font-weight: 700 !important; margin: 0.6em 0 0.3em !important; }
          .scrolled-section strong, .scrolled-section b { font-weight: 700 !important; }
          .scrolled-section em, .scrolled-section i { font-style: italic !important; }
          .scrolled-section blockquote { margin: 1em 0 !important; padding-left: 1em !important; border-left: 3px solid ${resolvedThemeBorder} !important; }
          .scrolled-section code, .scrolled-section pre { font-family: monospace !important; }
          .scrolled-section a, .scrolled-section a * { color: ${resolvedThemeAccent} !important; }
          .scrolled-section img, .scrolled-section svg, .scrolled-section video { max-width: 100% !important; height: auto !important; display: block; }
          .scrolled-section mark[data-cr-highlight="true"] { color: inherit !important; border-radius: 2px; }
        `}</style>
      </div>
    );
  }
);

export default ScrolledReader;