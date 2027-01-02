import DOMPurify from 'dompurify';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';
import * as CFI from './foliate-js/epubcfi.js';
import type {
  AnnotationRecord,
  CRReaderSettings,
  HighlightColor,
  ReaderTypography,
  ThemeId,
} from './types';
import type { TocEntry } from './FoliateReaderStage';
import { enrichTocWithIndex } from './readerToc';
import { HIGHLIGHT_PALETTE } from './readerHighlightStyles';
import { cfiToOffset, countRenderableText, createContentTextWalker, getBoundaryTextOffset, getDocTextRoot, getRangeTextOffset, getTextOffsetRangeInRoot, mapOffsetsByQuote, offsetToCfi, quoteMatchesAtOffsets, sectionIndexFromCfi } from './readerAnnotationDom';
import { openExternalLink } from './externalLinks';

export interface ScrolledReaderHandle {
  goTo: (target: string | number) => Promise<void>;
  getCurrentCfi: () => string;
  search: (
    query: string
  ) => Promise<Array<{ cfi: string; excerpt: string; sectionIndex: number; offsetStart: number; offsetEnd: number }>>;
  clearSearch: () => void;
  showSearchHit: (hit: { cfi: string; sectionIndex?: number; offsetStart?: number; offsetEnd?: number }) => Promise<void>;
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
  prev: () => Promise<void>;
  next: () => Promise<void>;
}

export interface ScrolledReaderProps {
  book: unknown | null;
  initialChapterIndex: number;
  initialLocation?: string;
  initialProgress: number;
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
  onToggleFocusMode: () => void;
  onReady?: (payload: { toc: TocEntry[]; sectionsCount: number }) => void;
  onLocationChange: (chapterIndex: number, progressPct: number, cfi: string) => void;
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
  onStagePointerDown?: (centerRatio: number) => void;
  onReaderDocumentInteract?: (centerRatio: number) => void;
}

interface SectionMeta {
  id?: string;
  href?: string;
  cfi?: string;
  label?: string;
  resolveHref?: (href: string) => string;
  createDocument?: () => Promise<Document>;
}

interface LoadedSectionEntry {
  html: string;
  doc: Document;
  blobUrls: string[];
}

interface BookLike {
  sections?: SectionMeta[];
  toc?: TocEntry[];
  loadBlob?: (href: string) => Promise<Blob>;
  loadText?: (href: string) => Promise<string>;
  resolveHref?: (href: string) => { index?: number; anchor?: unknown } | null;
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
    ALLOWED_URI_REGEXP:
      /^(?:(?:https?|mailto|tel|blob|data):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i,
  });
}

function extractBodyHtml(doc: Document): string {
  const styles = Array.from(doc.querySelectorAll('style'))
    .map((s) => `<style>${s.textContent ?? ''}</style>`)
    .join('\n');
  const bodyHtml = doc.body?.innerHTML ?? '';
  const inner = bodyHtml.trim() ? bodyHtml : (doc.documentElement?.innerHTML ?? '');
  return styles + inner;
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

function safeDecodeURI(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function normalizeSectionPath(value: string): string {
  return safeDecodeURI(value)
    .replace(/\\/g, '/')
    .replace(/^\.?\//, '')
    .replace(/^\/+/, '')
    .toLowerCase();
}

function splitHrefTarget(href: string): { pathPart: string; fragment: string } {
  const hashIndex = href.indexOf('#');
  if (hashIndex < 0) return { pathPart: href, fragment: '' };
  return { pathPart: href.slice(0, hashIndex), fragment: href.slice(hashIndex + 1) };
}

function findSectionIndex(sections: SectionMeta[], pathPart: string): number {
  const target = normalizeSectionPath(pathPart);
  if (!target) return -1;
  return sections.findIndex((section) => {
    const raw = section?.href ?? section?.id ?? '';
    if (!raw) return false;
    const candidate = normalizeSectionPath(splitHrefTarget(raw).pathPart);
    if (!candidate) return false;
    return (
      candidate === target ||
      candidate.endsWith(`/${target}`) ||
      target.endsWith(`/${candidate}`)
    );
  });
}

function findAnchorElement(content: HTMLElement, fragment: string): HTMLElement | null {
  const decoded = safeDecodeURI(fragment).trim();
  if (!decoded) return null;
  const candidates = decoded === fragment ? [decoded] : [decoded, fragment];
  const nodes = Array.from(content.querySelectorAll<HTMLElement>('[id], a[name]'));
  for (const candidate of candidates) {
    const exact = nodes.find(
      (el) =>
        el.id === candidate ||
        (el.tagName === 'A' && el.getAttribute('name') === candidate)
    );
    if (exact) return exact;
  }
  const lowerCandidates = candidates.map((c) => c.toLowerCase());
  return (
    nodes.find((el) => {
      const id = el.id || (el.tagName === 'A' ? el.getAttribute('name') ?? '' : '');
      return Boolean(id) && lowerCandidates.includes(id.toLowerCase());
    }) ?? null
  );
}

function getTextRangeAtOffset(root: Element, offset: number): Range | null {
  const safeOffset = Math.max(0, Math.floor(offset));
  const doc = root.ownerDocument ?? document;
  const walker = createContentTextWalker(root);
  let consumed = 0;
  let last: Text | null = null;
  let node = walker.nextNode() as Text | null;
  while (node) {
    const len = node.nodeValue?.length ?? 0;
    if (len > 0) {
      last = node;
      if (consumed + len > safeOffset) {
        const local = Math.max(0, Math.min(len - 1, safeOffset - consumed));
        const range = doc.createRange();
        range.setStart(node, local);
        range.setEnd(node, local + 1);
        return range;
      }
      consumed += len;
    }
    node = walker.nextNode() as Text | null;
  }
  if (last) {
    const len = last.nodeValue?.length ?? 0;
    const range = doc.createRange();
    if (len > 0) {
      range.setStart(last, len - 1);
      range.setEnd(last, len);
    } else {
      range.setStart(last, 0);
      range.setEnd(last, 0);
    }
    return range;
  }
  return null;
}

function getTopVisibleTextOffset(container: HTMLElement, content: HTMLElement): number | null {
  const containerRect = container.getBoundingClientRect();
  if (containerRect.width <= 0 || containerRect.height <= 0) return null;
  const contentRect = content.getBoundingClientRect();
  const left = Math.max(contentRect.left, containerRect.left);
  const right = Math.min(contentRect.right, containerRect.right);
  const x =
    right > left
      ? Math.min(right - 1, left + 16)
      : containerRect.left + containerRect.width / 2;
  const y = Math.min(
    containerRect.bottom - 1,
    Math.max(containerRect.top + 1, containerRect.top + 12)
  );
  const doc = content.ownerDocument ?? document;
  let range: Range | null = null;
  const caretDoc = doc as Document & {
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  };
  try {
    if (typeof caretDoc.caretRangeFromPoint === 'function') {
      range = caretDoc.caretRangeFromPoint(x, y);
    } else if (typeof caretDoc.caretPositionFromPoint === 'function') {
      const pos = caretDoc.caretPositionFromPoint(x, y);
      if (pos) {
        range = doc.createRange();
        range.setStart(pos.offsetNode, pos.offset);
        range.collapse(true);
      }
    }
  } catch {
    range = null;
  }
  if (range && content.contains(range.startContainer)) {
    const off = getRangeTextOffset(content, range);
    if (off) return off.start;
  }

  const walker = createContentTextWalker(content);
  let node = walker.nextNode() as Text | null;
  const topLimit = containerRect.top + 2;
  const bottomLimit = containerRect.bottom - 2;
  while (node) {
    const len = node.nodeValue?.length ?? 0;
    if (len > 0) {
      const nodeRange = doc.createRange();
      nodeRange.selectNodeContents(node);
      const rects = nodeRange.getClientRects();
      let visible = false;
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i]!;
        if (r.width > 0 && r.height > 0 && r.bottom > topLimit && r.top < bottomLimit) {
          visible = true;
          break;
        }
      }
      if (visible) {
        const off = getBoundaryTextOffset(content, node, 0);
        if (off !== null) return off;
      }
    }
    node = walker.nextNode() as Text | null;
  }
  return null;
}

function positionOffsetToCfi(offset: number, doc: Document, sectionCfi: string): string | null {
  try {
    const root = getDocTextRoot(doc);
    if (!root) return null;
    const total = countRenderableText(root);
    if (total <= 0) return null;
    const start = Math.max(0, Math.min(total - 1, Math.floor(offset)));
    const end = Math.min(total, start + 1);
    return offsetToCfi(start, end, doc, sectionCfi);
  } catch {
    return null;
  }
}

function isInteractiveOrHorizontallyScrollable(
  target: EventTarget | null,
  boundary: HTMLElement
): boolean {
  if (!(target instanceof Element)) return false;
  const interactive = target.closest(
    'a, button, input, select, textarea, label, [role="button"], [contenteditable="true"]'
  );
  if (interactive && boundary.contains(interactive)) return true;
  let el: Element | null = target;
  while (el && el !== boundary) {
    if (el.matches('pre, table, code')) return true;
    const htmlEl = el as HTMLElement;
    if (htmlEl.scrollWidth > htmlEl.clientWidth + 4) {
      const overflowX = window.getComputedStyle(htmlEl).overflowX;
      if (overflowX === 'auto' || overflowX === 'scroll') return true;
    }
    el = el.parentElement;
  }
  return false;
}

function quoteMatchesAtOffsetsLocal(container: HTMLElement, offset: { start: number; end: number }, quote?: string): boolean {
  return quoteMatchesAtOffsets(container, offset, quote);
}

function wrapRangeWithMark(
  container: HTMLElement,
  start: number,
  end: number,
  color: string,
  id: string,
  cfi?: string
): void {
  if (end <= start) return;
  const ownerDoc = container.ownerDocument ?? document;
  const walker = createContentTextWalker(container);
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
    const frag = ownerDoc.createDocumentFragment();
    if (before) frag.appendChild(ownerDoc.createTextNode(before));
    const mark = ownerDoc.createElement('mark');
    mark.setAttribute('data-cr-highlight', 'true');
    mark.setAttribute('data-cr-annotation-id', id);
    if (cfi) mark.setAttribute('data-cr-cfi', cfi);
    mark.style.backgroundColor = color;
    mark.style.color = 'inherit';
    mark.style.boxDecorationBreak = 'clone';
    (mark.style as any).WebkitBoxDecorationBreak = 'clone';
    mark.textContent = middle;
    frag.appendChild(mark);
    if (after) frag.appendChild(ownerDoc.createTextNode(after));
    textNode.parentNode?.replaceChild(frag, textNode);
  }
}

type ScrollBookViewState = {
  book: BookLike | null;
  htmlByIndex: Record<number, string>;
  failedIndexes: ReadonlySet<number>;
};

const EMPTY_HTML_BY_INDEX: Record<number, string> = {};
const EMPTY_FAILED_INDEXES: ReadonlySet<number> = new Set();

export const ScrolledReader = forwardRef<ScrolledReaderHandle, ScrolledReaderProps>(
  function ScrolledReader(
    {
      book,
      isMobile,
      isAndroid = false,
      initialChapterIndex,
      initialLocation = '',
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
      hideProgressBar = false,
      mobileChromeVisible,
      suppressTapUntilRef,
      onReady,
      onLocationChange,
      onContextMenuRequest,
      onSelectionClear,
      onAnnotationClick,
      onStagePointerDown,
      onReaderDocumentInteract,
    },
    ref
  ) {
    const bookLike = book as BookLike | null;
    const sections = useMemo(() => bookLike?.sections ?? [], [bookLike]);
    const sectionsCount = Math.max(1, sections.length);
    const bookToc = useMemo(
      () =>
        Array.isArray(bookLike?.toc)
          ? enrichTocWithIndex(bookLike.toc, bookLike)
          : [],
      [bookLike]
    );

    const [requestedVisibleIndex, setVisibleIndex] = useState(() =>
      Math.max(0, Math.trunc(Number(initialChapterIndex)) || 0)
    );
    const visibleIndex =
      sections.length > 0
        ? Math.min(requestedVisibleIndex, sections.length - 1)
        : requestedVisibleIndex;
    const [bookViewState, setBookViewState] = useState<ScrollBookViewState>(() => ({
      book: bookLike,
      htmlByIndex: EMPTY_HTML_BY_INDEX,
      failedIndexes: EMPTY_FAILED_INDEXES,
    }));
    const activeBookViewState =
      bookViewState.book === bookLike
        ? bookViewState
        : {
            book: bookLike,
            htmlByIndex: EMPTY_HTML_BY_INDEX,
            failedIndexes: EMPTY_FAILED_INDEXES,
          };
    const htmlByIndex = activeBookViewState.htmlByIndex;
    const failedIndexes = activeBookViewState.failedIndexes;
    const setHtmlByIndex = useCallback(
      (updater: (prev: Record<number, string>) => Record<number, string>) => {
        setBookViewState((prev) => {
          const base =
            prev.book === bookLike
              ? prev
              : {
                  book: bookLike,
                  htmlByIndex: EMPTY_HTML_BY_INDEX,
                  failedIndexes: EMPTY_FAILED_INDEXES,
                };
          const nextHtml = updater(base.htmlByIndex);
          if (nextHtml === base.htmlByIndex && base === prev) return prev;
          return { ...base, htmlByIndex: nextHtml };
        });
      },
      [bookLike]
    );
    const setFailedIndexes = useCallback(
      (updater: (prev: ReadonlySet<number>) => ReadonlySet<number>) => {
        setBookViewState((prev) => {
          const base =
            prev.book === bookLike
              ? prev
              : {
                  book: bookLike,
                  htmlByIndex: EMPTY_HTML_BY_INDEX,
                  failedIndexes: EMPTY_FAILED_INDEXES,
                };
          const nextFailed = updater(base.failedIndexes);
          if (nextFailed === base.failedIndexes && base === prev) return prev;
          return { ...base, failedIndexes: nextFailed };
        });
      },
      [bookLike]
    );
    const [overallProgress, setOverallProgress] = useState(initialProgress);
    const [chapterPage, setChapterPage] = useState(1);
    const [chapterTotalPages, setChapterTotalPages] = useState(1);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const sectionContentRef = useRef<HTMLDivElement | null>(null);
    const chapterTransitionRef = useRef('');
    const applyChapterTransition = useCallback((next: string) => {
      const el = sectionContentRef.current;
      if (!el) return;
      const prev = chapterTransitionRef.current;
      if (prev) prev.split(/\s+/).filter(Boolean).forEach((c) => el.classList.remove(c));
      chapterTransitionRef.current = next;
      if (next) {
        void el.offsetWidth;
        next.split(/\s+/).filter(Boolean).forEach((c) => el.classList.add(c));
      }
    }, []);
    const docRef = useRef<Document | null>(null);
    const visibleIndexRef = useRef(visibleIndex);
    const transitionTimerRef = useRef<number | null>(null);
    const transitionRafRef = useRef<number | null>(null);
    const pendingTransitionRef = useRef<1 | -1 | null>(null);
    const pendingCfiRef = useRef('');
    const pendingAnchorRef = useRef<{ fragment: string; index: number } | null>(null);
    const onAnnotationClickRef = useRef(onAnnotationClick);
    useEffect(() => { onAnnotationClickRef.current = onAnnotationClick; }, [onAnnotationClick]);
    const initialTargetRef = useRef((initialLocation ?? '').trim());
    const initialTargetAppliedRef = useRef(false);
    const bookGenerationRef = useRef(0);
    const searchRunIdRef = useRef(0);
    const searchHitMarkRef = useRef<{ value: string; annotationId: string } | null>(null);
    const currentCfiRef = useRef('');
    const lastReportRef = useRef<{ chapter: number; pct: number; cfi: string } | null>(null);
    const scrollRafRef = useRef<number | null>(null);
    const scrollIdleTimerRef = useRef<number | null>(null);
    const initialBookReportedRef = useRef<unknown>(null);
    const pointerStartRef = useRef<{
      id: number;
      x: number;
      y: number;
      t: number;
      ratio: number;
    } | null>(null);
    const pointerScrolledRef = useRef(false);
    const previousVisibleIndexRef = useRef(visibleIndex);
    const pendingFractionRef = useRef<number | null>(null);
    const lastAnnotationTapAtRef = useRef(0);
    const interactionHandler = onReaderDocumentInteract ?? onStagePointerDown;

    useEffect(() => {
      visibleIndexRef.current = visibleIndex;
    }, [visibleIndex]);

    const lastTransitionAtRef = useRef(0);
    const triggerChapterTransition = useCallback(
      (direction: 1 | -1) => {
        if (settings.pageTransition === 'none') {
          applyChapterTransition('');
          return;
        }
        const now = Date.now();
        // On very fast flips, drop animation so content never blends/ghosts.
        if (now - lastTransitionAtRef.current < 180) {
          if (transitionRafRef.current !== null) {
            window.cancelAnimationFrame(transitionRafRef.current);
            transitionRafRef.current = null;
          }
          if (transitionTimerRef.current !== null) {
            window.clearTimeout(transitionTimerRef.current);
            transitionTimerRef.current = null;
          }
          applyChapterTransition('');
          return;
        }
        lastTransitionAtRef.current = now;
        if (transitionRafRef.current !== null) {
          window.cancelAnimationFrame(transitionRafRef.current);
          transitionRafRef.current = null;
        }
        if (transitionTimerRef.current !== null) {
          window.clearTimeout(transitionTimerRef.current);
          transitionTimerRef.current = null;
        }
        let nextClass = 'chapter-transition-fade';
        if (!isAndroid && settings.pageTransition === 'slide') {
          nextClass = direction > 0 ? 'chapter-transition-slide-next' : 'chapter-transition-slide-prev';
        } else {
          nextClass = 'chapter-transition-fade';
        }
        // Restart cleanly without React render gap (prevents flicker).
        applyChapterTransition('');
        transitionRafRef.current = window.requestAnimationFrame(() => {
          transitionRafRef.current = null;
          applyChapterTransition(nextClass);
          transitionTimerRef.current = window.setTimeout(() => {
            transitionTimerRef.current = null;
            applyChapterTransition('');
          }, isAndroid ? 220 : 320);
        });
      },
      [settings.pageTransition, applyChapterTransition, isAndroid]
    );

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

    useEffect(() => {
      if (!book) return;
      onReady?.({ toc: bookToc ?? [], sectionsCount });
    }, [book, bookToc, onReady, sectionsCount]);

    const sectionCacheRef = useRef<Map<number, LoadedSectionEntry>>(new Map());
    const sectionInflightRef = useRef<Map<number, Promise<LoadedSectionEntry | null>>>(new Map());
    const wantedOrderRef = useRef<number[]>([]);
    const pumpingRef = useRef(false);

    const evictOutsideWindow = useCallback((center: number) => {
      const cache = sectionCacheRef.current;
      const evicted: number[] = [];
      for (const [idx, entry] of cache) {
        if (Math.abs(idx - center) > 1) {
          entry.blobUrls.forEach((url) => URL.revokeObjectURL(url));
          cache.delete(idx);
          evicted.push(idx);
        }
      }
      if (evicted.length > 0) {
        setHtmlByIndex((prev) => {
          const next = { ...prev };
          for (const idx of evicted) delete next[idx];
          return next;
        });
      }
    }, [setHtmlByIndex]);

    const startLoad = useCallback(
      (index: number): Promise<LoadedSectionEntry | null> => {
        const cache = sectionCacheRef.current;
        const cached = cache.get(index);
        if (cached) return Promise.resolve(cached);
        const inflight = sectionInflightRef.current;
        const pending = inflight.get(index);
        if (pending) return pending;

        if (!bookLike || sections.length === 0) return Promise.resolve(null);

        const sec = sections[index];
        const createDocument = sec?.createDocument;
        if (!createDocument) {
          setFailedIndexes((prev) => (prev.has(index) ? prev : new Set(prev).add(index)));
          return Promise.resolve(null);
        }
        const generation = bookGenerationRef.current;
        const isStale = () => generation !== bookGenerationRef.current;
        const releaseBlobUrls = (urls: string[]) => {
          urls.forEach((url) => URL.revokeObjectURL(url));
        };

        const runTask = async (): Promise<LoadedSectionEntry | null> => {
          let doc: Document | null = null;
          let lastError: unknown = null;
          for (let attempt = 0; attempt < 2 && !doc; attempt++) {
            if (isStale()) return null;
            try {
              doc = await Promise.race([
                Promise.resolve().then(() => createDocument()),
                new Promise<never>((_, rej) =>
                  window.setTimeout(() => rej(new Error('Tiempo agotado cargando capítulo')), 15000)
                ),
              ]);
            } catch (err) {
              lastError = err;
              if (attempt === 0) {
                await new Promise((r) => window.setTimeout(r, 600));
              }
            }
          }
          if (isStale()) return null;
          if (!doc) throw lastError ?? new Error('No se pudo crear el documento');
          const blobUrls: string[] = [];
          const baseHref = sec.href ?? sec.id ?? '';
          const manifest = bookLike.resources?.manifest ?? [];
          const loadBlob = bookLike.loadBlob;
          const bookResolveHref = bookLike.resolveHref;
          const sectionResolveHref = sec.resolveHref;
          const resolveContentHref = (raw: string): string => {
            try {
              if (sectionResolveHref) {
                const result = sectionResolveHref(raw);
                if (result) return String(result);
              }
              if (bookResolveHref) {
                const result = bookResolveHref(raw);
                if (typeof result === 'string') return result;
              }
            } catch {
            }
            return resolveUrl(raw, baseHref);
          };
          const cssUrlPattern = /url\(\s*(['"]?)([^)'"]+?)\1\s*\)/gi;
          const rewriteCssUrls = async (
            css: string,
            baseFile: string
          ): Promise<string> => {
            if (!css || !css.includes('url(') || !loadBlob) return css;
            const matches = Array.from(css.matchAll(cssUrlPattern));
            if (matches.length === 0) return css;
            const replacements = await Promise.all(
              matches.map(async (match) => {
                const raw = (match[2] ?? '').trim();
                if (
                  !raw ||
                  /^(data:|blob:|https?:|mailto:|#|\/\/)/i.test(raw)
                ) {
                  return match[0];
                }
                const cleaned = raw.replace(/[?#].*$/, '');
                if (!cleaned) return match[0];
                const absHref = safeDecodeURI(resolveUrl(cleaned, baseFile));
                const item =
                  manifest.find((m) => m.href === absHref) ??
                  manifest.find((m) => {
                    const href = m.href ?? '';
                    return href !== '' && (absHref.endsWith(href) || href.endsWith(absHref));
                  });
                const mediaType = item?.mediaType ?? '';
                try {
                  const blob = await Promise.race([
                    loadBlob(absHref),
                    new Promise<never>((_, reject) =>
                      window.setTimeout(
                        () => reject(new Error('Tiempo agotado cargando recurso CSS')),
                        4000
                      )
                    ),
                  ]);
                  if (isStale()) return match[0];
                  const resolvedBlob =
                    blob instanceof Blob
                      ? blob
                      : new Blob([blob as BlobPart], mediaType ? { type: mediaType } : undefined);
                  const url = URL.createObjectURL(resolvedBlob);
                  blobUrls.push(url);
                  const quote = match[1] || '';
                  return `url(${quote}${url}${quote})`;
                } catch (err) {
                  console.warn('No se pudo cargar recurso CSS', absHref, err);
                  return match[0];
                }
              })
            );
            let output = '';
            let lastIndex = 0;
            matches.forEach((match, index) => {
              const start = match.index ?? 0;
              output += css.slice(lastIndex, start) + replacements[index];
              lastIndex = start + match[0].length;
            });
            return output + css.slice(lastIndex);
          };
          const imgs = Array.from(doc.querySelectorAll('img, image'));
          for (let i = 0; i < imgs.length; i += 4) {
            if (isStale()) {
              releaseBlobUrls(blobUrls);
              return null;
            }
            const batch = imgs.slice(i, i + 4);
            await Promise.allSettled(
              batch.map(async (el) => {
              const isSvgImage = el.tagName.toLowerCase() === 'image';
              const attr = isSvgImage ? 'xlink:href' : 'src';
              const raw =
                el.getAttribute(attr) ??
                el.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ??
                el.getAttribute('src') ??
                '';
              if (!raw || /^(data:|blob:|https?:|mailto:)/i.test(raw)) return;
              const absHref = resolveContentHref(raw);
              const item =
                manifest.find((m) => m.href === absHref) ??
                manifest.find((m) => {
                  const href = m.href ?? '';
                  return href !== '' && (absHref.endsWith(href) || href.endsWith(absHref));
                });
              const mediaType = item?.mediaType ?? '';
              if (!loadBlob) return;
              try {
                const blob = await Promise.race([
                  loadBlob(absHref),
                  new Promise<never>((_, reject) =>
                    window.setTimeout(() => reject(new Error('Tiempo agotado cargando imagen')), 4000)
                  ),
                ]);
                if (isStale()) return;
                const resolvedBlob =
                  blob instanceof Blob
                    ? blob
                    : new Blob([blob as BlobPart], mediaType ? { type: mediaType } : undefined);
                const url = URL.createObjectURL(resolvedBlob);
                blobUrls.push(url);
                if (isSvgImage) {
                  el.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', url);
                  el.setAttribute('href', url);
                } else {
                  el.setAttribute('src', url);
                  el.removeAttribute('srcset');
                }
              } catch (err) {
                console.warn('No se pudo cargar imagen', absHref, err);
              }
            })
            );
          }
          if (isStale()) {
            releaseBlobUrls(blobUrls);
            return null;
          }
          const styleElements = Array.from(doc.querySelectorAll('style'));
          const links = Array.from(
            doc.querySelectorAll('link[rel~="stylesheet"][href], link[rel="stylesheet"][href]')
          ) as HTMLLinkElement[];
          for (const link of links) {
            if (isStale()) {
              releaseBlobUrls(blobUrls);
              return null;
            }
            const raw = (link.getAttribute('href') || '').trim();
            if (!raw) continue;
            const absHref = resolveContentHref(raw);
            try {
              let cssText = '';
              if (bookLike.loadText) {
                cssText = await bookLike.loadText(absHref);
              } else if (loadBlob) {
                const b = await Promise.race([
                  loadBlob(absHref),
                  new Promise<never>((_, reject) =>
                    window.setTimeout(() => reject(new Error('timeout css')), 3000)
                  ),
                ]);
                cssText = await (b as Blob).text();
              }
              if (cssText) {
                const rewrittenCss = await rewriteCssUrls(cssText, absHref);
                const styleEl = doc.createElement('style');
                styleEl.textContent = rewrittenCss;
                doc.head?.appendChild(styleEl);
                link.remove();
              }
            } catch {
            }
          }
          for (const styleEl of styleElements) {
            if (isStale()) {
              releaseBlobUrls(blobUrls);
              return null;
            }
            const cssText = styleEl.textContent ?? '';
            if (!cssText) continue;
            const rewrittenCss = await rewriteCssUrls(cssText, baseHref);
            if (rewrittenCss !== cssText) styleEl.textContent = rewrittenCss;
          }

          if (isStale()) {
            releaseBlobUrls(blobUrls);
            return null;
          }
          const html = sanitizeHtml(extractBodyHtml(doc));
          const entry: LoadedSectionEntry = { html, doc, blobUrls };
          cache.set(index, entry);
          setHtmlByIndex((prev) => (prev[index] === html ? prev : { ...prev, [index]: html }));
          setFailedIndexes((prev) => {
            if (!prev.has(index)) return prev;
            const next = new Set(prev);
            next.delete(index);
            return next;
          });
          evictOutsideWindow(visibleIndexRef.current);
          return entry;
        };

        let promise: Promise<LoadedSectionEntry | null>;
        promise = runTask()
          .catch((err) => {
            if (!isStale()) {
              console.warn('No se pudo cargar la sección', index, err);
              setFailedIndexes((prev) => (prev.has(index) ? prev : new Set(prev).add(index)));
            }
            return null;
          })
          .finally(() => {
            if (sectionInflightRef.current.get(index) === promise) {
              sectionInflightRef.current.delete(index);
            }
          });

        inflight.set(index, promise);
        return promise;
      },
      [bookLike, sections, evictOutsideWindow, setFailedIndexes, setHtmlByIndex]
    );

    const pump = useCallback(() => {
      if (pumpingRef.current) return;
      const attempted = new Set<number>();
      const runNext = () => {
        const wanted = wantedOrderRef.current;
        const next = wanted.find(
          (idx) =>
            idx >= 0 &&
            idx < sectionsCount &&
            !attempted.has(idx) &&
            !sectionCacheRef.current.has(idx) &&
            !sectionInflightRef.current.has(idx)
        );
        if (next === undefined) {
          pumpingRef.current = false;
          return;
        }
        attempted.add(next);
        pumpingRef.current = true;
        void startLoad(next).finally(() => {
          pumpingRef.current = false;
          runNext();
        });
      };
      runNext();
    }, [startLoad, sectionsCount]);

    const preloadTimerRef = useRef<number | null>(null);
    const preloadWindow = useCallback(
      (center: number) => {
        if (preloadTimerRef.current !== null) window.clearTimeout(preloadTimerRef.current);
        preloadTimerRef.current = window.setTimeout(() => {
          preloadTimerRef.current = null;
          wantedOrderRef.current = [center, center - 1, center + 1].filter(
            (idx) => idx >= 0 && idx < sectionsCount
          );
          evictOutsideWindow(center);
          pump();
        }, 180);
      },
      [pump, sectionsCount, evictOutsideWindow]
    );

    const loadSection = useCallback(
      (index: number) => {
        wantedOrderRef.current = [index, ...wantedOrderRef.current.filter((i) => i !== index)];
        pump();
        return sectionInflightRef.current.get(index) ?? Promise.resolve(sectionCacheRef.current.get(index) ?? null);
      },
      [pump]
    );

    const scrollToAnchor = useCallback((index: number, fragment: string) => {
      if (index !== visibleIndexRef.current) return;
      const container = containerRef.current;
      const content = sectionContentRef.current;
      if (!container || !content) return;
      if (!fragment) {
        container.scrollTo({ top: 0, behavior: 'auto' });
        return;
      }
      const anchor = findAnchorElement(content, fragment);
      if (!anchor) {
        container.scrollTo({ top: 0, behavior: 'auto' });
        return;
      }
      const rect = anchor.getBoundingClientRect();
      const containerRect = container.getBoundingClientRect();
      const top = container.scrollTop + (rect.top - containerRect.top) - 16;
      container.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
    }, []);

    const scrollToContentOffset = useCallback((offsetStart: number) => {
      const container = containerRef.current;
      const content = sectionContentRef.current;
      if (!container || !content) return;
      let range = getTextOffsetRangeInRoot(content, offsetStart, offsetStart + 1);
      if (!range || range.collapsed) {
        range = getTextRangeAtOffset(content, offsetStart);
      }
      if (!range) return;
      const measure = (candidate: Range): DOMRect | null => {
        const box = candidate.getBoundingClientRect();
        if (box.width > 0 || box.height > 0) return box;
        const rects = candidate.getClientRects();
        if (rects.length > 0) return rects[0]!;
        return null;
      };
      let rect = measure(range);
      if (!rect) {
        const fallback = getTextRangeAtOffset(content, Math.max(0, offsetStart - 1));
        if (fallback) rect = measure(fallback);
      }
      if (!rect) return;
      const containerRect = container.getBoundingClientRect();
      const top =
        container.scrollTop + (rect.top - containerRect.top) - container.clientHeight * 0.2;
      container.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
    }, []);

    const scrollToCfi = useCallback(
      (cfi: string, index: number) => {
        const doc = sectionCacheRef.current.get(index)?.doc;
        const content = sectionContentRef.current;
        if (!doc) return;
        const offset = cfiToOffset(cfi, doc);
        if (!offset) return;
        let start = offset.start;
        if (content) {
          const docRoot = getDocTextRoot(doc);
          const docTotal = docRoot ? countRenderableText(docRoot) : 0;
          const contentTotal = countRenderableText(content);
          if (docTotal > 0 && contentTotal > 0) {
            start = Math.max(0, Math.min(contentTotal, Math.round((offset.start / docTotal) * contentTotal)));
          }
        }
        window.requestAnimationFrame(() => scrollToContentOffset(start));
      },
      [scrollToContentOffset]
    );

    const computeCurrentCfi = useCallback(
      (index: number = visibleIndexRef.current) => {
        const sec = sections[index];
        const fallback = sec?.cfi ?? CFI.fake.fromIndex(index);
        const container = containerRef.current;
        const content = sectionContentRef.current;
        const doc = sectionCacheRef.current.get(index)?.doc;
        if (!container || !content || !doc) return fallback;
        try {
          const contentOffset = getTopVisibleTextOffset(container, content);
          if (contentOffset === null) return fallback;
          let docOffset = contentOffset;
          const docRoot = getDocTextRoot(doc);
          const docTotal = docRoot ? countRenderableText(docRoot) : 0;
          const contentTotal = countRenderableText(content);
          if (docTotal > 0 && contentTotal > 0) {
            docOffset = Math.max(0, Math.min(docTotal - 1, Math.round((contentOffset / contentTotal) * docTotal)));
          }
          return positionOffsetToCfi(docOffset, doc, fallback) ?? fallback;
        } catch {
          return fallback;
        }
      },
      [sections]
    );

    const goToSection = useCallback(
      (index: number, options?: { reset?: boolean }) => {
        const clamped = Math.max(0, Math.min(sectionsCount - 1, index));
        if (clamped === visibleIndex) {
          if (options?.reset !== false && containerRef.current) {
            containerRef.current.scrollTop = 0;
          }
          return;
        }
        pendingCfiRef.current = '';
        pendingAnchorRef.current = null;
        preloadWindow(clamped);
        pendingTransitionRef.current = clamped > visibleIndex ? 1 : -1;
        setVisibleIndex(clamped);
      },
      [visibleIndex, sectionsCount, preloadWindow]
    );

    const goToBookFraction = useCallback((fraction: number) => {
      const total = Math.max(1, sectionsCount);
      const f = Math.max(0, Math.min(1, fraction));
      const sectionsArr = (book as any)?.sections;
      if (Array.isArray(sectionsArr) && sectionsArr.length > 0) {
        const sizes = sectionsArr.map((sec: any) => Math.max(0, Number(sec?.size) || 0));
        const totalSize = sizes.reduce((a: number, b: number) => a + b, 0);
        if (totalSize > 0) {
          let target = f * totalSize;
          let acc = 0;
          for (let i = 0; i < sizes.length; i++) {
            const s = sizes[i] ?? 0;
            if (target <= acc + s || i === sizes.length - 1) {
              const within = s > 0 ? (target - acc) / s : 0;
              const idx = Math.max(0, Math.min(total - 1, i));
              pendingFractionRef.current = Math.max(0, Math.min(1, within));
              if (idx === visibleIndexRef.current) {
                const container = containerRef.current;
                if (container) {
                  const max = Math.max(1, container.scrollHeight - container.clientHeight);
                  container.scrollTop = max * (pendingFractionRef.current ?? 0);
                }
                pendingFractionRef.current = null;
              } else {
                goToSection(idx, { reset: false });
              }
              return;
            }
            acc += s;
          }
        }
      }
      const targetSection = Math.floor(f * total);
      goToSection(Math.max(0, Math.min(total - 1, targetSection)), { reset: false });
    }, [book, sectionsCount, goToSection]);

    const navigateToHref = useCallback(
      (rawHref: string): boolean => {
        const raw = rawHref.trim();
        if (!raw) return false;
        const { pathPart, fragment } = splitHrefTarget(raw);
        if (raw.startsWith('#')) {
          scrollToAnchor(visibleIndex, fragment);
          return true;
        }
        let idx: number | null = null;
        try {
          const resolved = bookLike?.resolveHref?.(raw);
          if (
            resolved &&
            typeof resolved.index === 'number' &&
            resolved.index >= 0 &&
            resolved.index < sections.length
          ) {
            idx = resolved.index;
          }
        } catch {
          idx = null;
        }
        if (idx === null && pathPart) {
          const found = findSectionIndex(sections, pathPart);
          if (found >= 0) idx = found;
        }
        if (idx === null || idx < 0 || idx >= sections.length) return false;
        if (idx === visibleIndex) {
          pendingCfiRef.current = '';
          if (fragment) {
            if (htmlByIndex[visibleIndex] === undefined) {
              pendingAnchorRef.current = { fragment, index: idx };
            } else {
              pendingAnchorRef.current = null;
              window.requestAnimationFrame(() => scrollToAnchor(idx!, fragment));
            }
          } else if (containerRef.current) {
            containerRef.current.scrollTo({ top: 0, behavior: 'auto' });
          }
          return true;
        }
        pendingCfiRef.current = '';
        pendingAnchorRef.current = fragment ? { fragment, index: idx } : null;
        preloadWindow(idx);
        pendingTransitionRef.current = idx > visibleIndex ? 1 : -1;
        setVisibleIndex(idx);
        return true;
      },
      [bookLike, sections, visibleIndex, htmlByIndex, preloadWindow, scrollToAnchor]
    );

    useEffect(() => {
      const direction = pendingTransitionRef.current;
      if (!direction) return;
      if (htmlByIndex[visibleIndex] === undefined) return;
      pendingTransitionRef.current = null;
      triggerChapterTransition(direction);
    }, [htmlByIndex, visibleIndex, triggerChapterTransition]);

    useEffect(() => {
      const pending = pendingCfiRef.current;
      if (!pending) return;
      const idx = sectionIndexFromCfi(pending);
      if (idx !== null && idx !== visibleIndex) return;
      if (htmlByIndex[visibleIndex] === undefined) return;
      pendingCfiRef.current = '';
      const raf = window.requestAnimationFrame(() => scrollToCfi(pending, visibleIndex));
      return () => window.cancelAnimationFrame(raf);
    }, [htmlByIndex, visibleIndex, scrollToCfi]);

    useEffect(() => {
      const pending = pendingAnchorRef.current;
      if (!pending || pending.index !== visibleIndex) return;
      if (htmlByIndex[visibleIndex] === undefined) return;
      pendingAnchorRef.current = null;
      const raf = window.requestAnimationFrame(() =>
        scrollToAnchor(visibleIndex, pending.fragment)
      );
      return () => window.cancelAnimationFrame(raf);
    }, [htmlByIndex, visibleIndex, scrollToAnchor]);

    useEffect(() => {
      const pending = pendingFractionRef.current;
      if (pending === null) return;
      if (htmlByIndex[visibleIndex] === undefined) return;
      const container = containerRef.current;
      if (!container) return;
      pendingFractionRef.current = null;
      const raf = window.requestAnimationFrame(() => {
        const max = Math.max(1, container.scrollHeight - container.clientHeight);
        container.scrollTop = max * Math.max(0, Math.min(1, pending));
      });
      return () => window.cancelAnimationFrame(raf);
    }, [htmlByIndex, visibleIndex]);

    useEffect(() => {
      const generation = ++bookGenerationRef.current;
      const cache = sectionCacheRef.current;
      const inflight = sectionInflightRef.current;
      searchRunIdRef.current += 1;
      for (const entry of cache.values()) {
        entry.blobUrls.forEach((url) => URL.revokeObjectURL(url));
      }
      cache.clear();
      inflight.clear();
      wantedOrderRef.current = [];
      pumpingRef.current = false;
      pendingCfiRef.current = '';
      pendingAnchorRef.current = null;
      pendingTransitionRef.current = null;
      lastReportRef.current = null;
      currentCfiRef.current = '';
      initialBookReportedRef.current = null;
      return () => {
        if (bookGenerationRef.current === generation) bookGenerationRef.current += 1;
        searchRunIdRef.current += 1;
        for (const entry of cache.values()) {
          entry.blobUrls.forEach((url) => URL.revokeObjectURL(url));
        }
        cache.clear();
        inflight.clear();
      };
    }, [bookLike]);

    useEffect(() => {
      const raf = window.requestAnimationFrame(() => {
        preloadWindow(visibleIndex);
      });
      return () => window.cancelAnimationFrame(raf);
    }, [visibleIndex, preloadWindow]);

    useEffect(() => {
      if (sections.length === 0) return;
      if (requestedVisibleIndex > sections.length - 1) {
        pendingCfiRef.current = '';
        pendingAnchorRef.current = null;
      }
    }, [sections.length, requestedVisibleIndex]);

    useEffect(() => {
      if (!bookLike || sections.length === 0 || initialTargetAppliedRef.current) return;
      initialTargetAppliedRef.current = true;
      const raw = initialTargetRef.current;
      if (!raw) return;
      const currentIdx = Math.max(0, Math.min(sections.length - 1, visibleIndexRef.current));

      if (raw.startsWith('epubcfi(')) {
        const idx = sectionIndexFromCfi(raw);
        if (idx === null || idx < 0 || idx >= sections.length) return;
        pendingAnchorRef.current = null;
        pendingCfiRef.current = raw;
        if (idx !== currentIdx) {
          preloadWindow(idx);
          pendingTransitionRef.current = idx > currentIdx ? 1 : -1;
          setVisibleIndex(idx);
        } else if (sectionCacheRef.current.has(idx)) {
          pendingCfiRef.current = '';
          const raf = window.requestAnimationFrame(() => scrollToCfi(raw, idx));
          return () => window.cancelAnimationFrame(raf);
        }
        return;
      }

      if (/^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^epubcfi\(/i.test(raw)) return;
      const { pathPart, fragment } = splitHrefTarget(raw);
      let idx: number | null = null;
      try {
        const resolved = bookLike.resolveHref?.(raw);
        if (
          resolved &&
          typeof resolved.index === 'number' &&
          resolved.index >= 0 &&
          resolved.index < sections.length
        ) {
          idx = resolved.index;
        }
      } catch {
        idx = null;
      }
      if (idx === null) {
        if (pathPart) {
          const found = findSectionIndex(sections, pathPart);
          if (found >= 0) idx = found;
        } else {
          idx = currentIdx;
        }
      }
      if (idx === null || idx < 0 || idx >= sections.length) return;
      pendingCfiRef.current = '';
      if (fragment) pendingAnchorRef.current = { fragment, index: idx };
      if (idx !== currentIdx) {
        preloadWindow(idx);
        pendingTransitionRef.current = idx > currentIdx ? 1 : -1;
        setVisibleIndex(idx);
      } else if (fragment && sectionCacheRef.current.has(idx)) {
        pendingAnchorRef.current = null;
        const raf = window.requestAnimationFrame(() => scrollToAnchor(idx!, fragment));
        return () => window.cancelAnimationFrame(raf);
      }
    }, [bookLike, sections, preloadWindow, scrollToAnchor, scrollToCfi]);

    useEffect(() => {
      const entry = sectionCacheRef.current.get(visibleIndex);
      docRef.current = entry?.doc ?? null;
    }, [visibleIndex, htmlByIndex]);

    useLayoutEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      el.scrollTop = 0;
    }, [visibleIndex]);

    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;
      const update = () => {
        const { scrollTop, scrollHeight, clientHeight } = container;
        const total = Math.max(1, Math.ceil(scrollHeight / Math.max(1, clientHeight)));
        const page = Math.max(1, Math.min(total, Math.floor(scrollTop / Math.max(1, clientHeight)) + 1));
        setChapterTotalPages(total);
        setChapterPage(page);
      };
      const raf = window.requestAnimationFrame(update);
      return () => window.cancelAnimationFrame(raf);
    }, [visibleIndex, htmlByIndex]);

    const getBookFraction = useCallback((chapterIdx: number, withinChapterPct: number) => {
      const total = Math.max(1, sectionsCount);
      const chapter = Math.max(0, Math.min(total - 1, Math.floor(chapterIdx) || 0));
      const within = Math.max(0, Math.min(100, Number.isFinite(withinChapterPct) ? withinChapterPct : 0));
      const sections = (book as any)?.sections;
      if (Array.isArray(sections) && sections.length > 0) {
        const sizes = sections.map((sec: any) => Math.max(0, Number(sec?.size) || 0));
        const totalSize = sizes.reduce((a: number, b: number) => a + b, 0);
        if (totalSize > 0) {
          const before = sizes.slice(0, chapter).reduce((a: number, b: number) => a + b, 0);
          const current = sizes[chapter] ?? 0;
          return Math.max(0, Math.min(1, (before + current * (within / 100)) / totalSize));
        }
      }
      return Math.max(0, Math.min(1, (chapter + within / 100) / total));
    }, [book, sectionsCount]);

    const reportBookLocation = useCallback(
      (chapterIdx: number, withinChapterPct: number, cfiOverride?: string) => {
        const total = Math.max(1, sectionsCount);
        const chapter = Math.max(0, Math.min(total - 1, Math.floor(chapterIdx) || 0));
        const within = Math.max(
          0,
          Math.min(100, Number.isFinite(withinChapterPct) ? withinChapterPct : 0)
        );
        const raw = getBookFraction(chapter, within) * 100;
        const pct = Math.max(0, Math.min(100, Math.floor(raw)));
        const cfi = cfiOverride ?? computeCurrentCfi(chapter);
        currentCfiRef.current = cfi;
        const prev = lastReportRef.current;
        if (prev && prev.chapter === chapter && prev.pct === pct && prev.cfi === cfi) {
          setOverallProgress(pct);
          return;
        }
        lastReportRef.current = { chapter, pct, cfi };
        setOverallProgress(pct);
        onLocationChange(chapter, pct, cfi);
      },
      [sectionsCount, onLocationChange, computeCurrentCfi, getBookFraction]
    );

    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;
      const updateChapterPages = () => {
        const { scrollTop, scrollHeight, clientHeight } = container;
        const total = Math.max(1, Math.ceil(scrollHeight / Math.max(1, clientHeight)));
        const page = Math.max(1, Math.min(total, Math.floor(scrollTop / Math.max(1, clientHeight)) + 1));
        setChapterTotalPages(total);
        setChapterPage(page);
      };
      updateChapterPages();
      const onScroll = () => {
        if (pointerStartRef.current) pointerScrolledRef.current = true;
        if (scrollRafRef.current !== null) return;
        scrollRafRef.current = window.requestAnimationFrame(() => {
          scrollRafRef.current = null;
          const { scrollTop, scrollHeight, clientHeight } = container;
          const max = Math.max(1, scrollHeight - clientHeight);
          const within = Math.max(0, Math.min(100, (scrollTop / max) * 100));
          const idx = visibleIndexRef.current;
          const prev = lastReportRef.current;
          const sameChapter = prev?.chapter === idx;
          reportBookLocation(
            idx,
            within,
            sameChapter ? currentCfiRef.current || undefined : undefined
          );
          updateChapterPages();
          if (scrollIdleTimerRef.current !== null) {
            window.clearTimeout(scrollIdleTimerRef.current);
          }
          scrollIdleTimerRef.current = window.setTimeout(() => {
            scrollIdleTimerRef.current = null;
            const { scrollTop: st, scrollHeight: sh, clientHeight: ch } = container;
            const m = Math.max(1, sh - ch);
            const w = Math.max(0, Math.min(100, (st / m) * 100));
            reportBookLocation(visibleIndexRef.current, w, computeCurrentCfi(visibleIndexRef.current));
            updateChapterPages();
          }, 140);
        });
      };
      container.addEventListener('scroll', onScroll, { passive: true });
      const ro = typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => updateChapterPages())
        : null;
      ro?.observe(container);
      return () => {
        container.removeEventListener('scroll', onScroll);
        ro?.disconnect();
        if (scrollRafRef.current !== null) {
          window.cancelAnimationFrame(scrollRafRef.current);
          scrollRafRef.current = null;
        }
        if (scrollIdleTimerRef.current !== null) {
          window.clearTimeout(scrollIdleTimerRef.current);
          scrollIdleTimerRef.current = null;
        }
      };
    }, [reportBookLocation, computeCurrentCfi, sectionsCount]);

    useEffect(() => {
      if (previousVisibleIndexRef.current === visibleIndex) return;
      previousVisibleIndexRef.current = visibleIndex;
      reportBookLocation(visibleIndex, 0);
    }, [visibleIndex, reportBookLocation]);

    useEffect(() => {
      if (!bookLike || sections.length === 0) return;
      if (initialBookReportedRef.current === bookLike) return;
      initialBookReportedRef.current = bookLike;
      reportBookLocation(
        Math.max(0, Math.min(sections.length - 1, visibleIndexRef.current)),
        0
      );
    }, [bookLike, sections.length, reportBookLocation]);

    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;
      let startX = 0;
      let startY = 0;
      let hadMultiTouch = false;
      let blockedByTarget = false;
      let touchStarted = false;
      let touchMoved = false;
      const onTouchStart = (ev: TouchEvent) => {
        blockedByTarget = isInteractiveOrHorizontallyScrollable(ev.target, container);
        if (ev.touches.length !== 1) {
          hadMultiTouch = true;
          touchStarted = false;
          touchMoved = false;
          return;
        }
        hadMultiTouch = false;
        touchStarted = true;
        touchMoved = false;
        startX = ev.touches[0]!.clientX;
        startY = ev.touches[0]!.clientY;
      };
      const onTouchMove = (ev: TouchEvent) => {
        if (!touchStarted || ev.touches.length !== 1) return;
        const dx = ev.touches[0]!.clientX - startX;
        const dy = ev.touches[0]!.clientY - startY;
        if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
          touchMoved = true;
          (window as any).__crreaderLastSwipeAt = Date.now();
        }
      };
      const onTouchEnd = (ev: TouchEvent) => {
        if (!touchStarted || blockedByTarget || hadMultiTouch || ev.changedTouches.length !== 1) {
          touchStarted = false;
          touchMoved = false;
          return;
        }
        const dx = ev.changedTouches[0]!.clientX - startX;
        const dy = ev.changedTouches[0]!.clientY - startY;
        touchStarted = false;
        const wasMoved = touchMoved;
        touchMoved = false;
        const sel = window.getSelection?.();
        if (sel && !sel.isCollapsed && sel.toString().trim()) return;
        if (!wasMoved) return;
        (window as any).__crreaderLastSwipeAt = Date.now();
        const adx = Math.abs(dx);
        const ady = Math.abs(dy);
        const isAndroid =
          typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
        const minSwipe = isAndroid ? 18 : 36;
        if (adx < minSwipe || adx < ady * 1.2) return;
        const nextIndex = visibleIndex + (dx < 0 ? 1 : -1);
        if (nextIndex < 0 || nextIndex >= sectionsCount) return;
        goToSection(nextIndex, { reset: false });
      };
      const onTouchCancel = () => {
        hadMultiTouch = false;
        blockedByTarget = false;
        touchStarted = false;
        touchMoved = false;
      };
      container.addEventListener('touchstart', onTouchStart, { passive: true });
      container.addEventListener('touchmove', onTouchMove, { passive: true });
      container.addEventListener('touchend', onTouchEnd, { passive: true });
      container.addEventListener('touchcancel', onTouchCancel, { passive: true });
      return () => {
        container.removeEventListener('touchstart', onTouchStart);
        container.removeEventListener('touchmove', onTouchMove);
        container.removeEventListener('touchend', onTouchEnd);
        container.removeEventListener('touchcancel', onTouchCancel);
      };
    }, [visibleIndex, sectionsCount, goToSection]);

    useEffect(() => {
      const content = sectionContentRef.current;
      if (!content) return;
      const onClick = (ev: MouseEvent) => {
        const target = ev.target as HTMLElement | null;
        const mark = target?.closest?.('mark[data-cr-highlight="true"]') as HTMLElement | null;
        if (!mark) return;
        const annotationId = mark.getAttribute('data-cr-annotation-id') || undefined;
        const cfi = mark.getAttribute('data-cr-cfi') || undefined;
        ev.preventDefault();
        ev.stopPropagation();
        lastAnnotationTapAtRef.current = Date.now();
        (window as any).__crreaderLastSwipeAt = Date.now();
        onAnnotationClickRef.current?.({ annotationId, cfi, clientX: ev.clientX, clientY: ev.clientY });
      };
      content.addEventListener('click', onClick);
      return () => content.removeEventListener('click', onClick);
    }, [htmlByIndex, visibleIndex]);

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
      const doc = sectionCacheRef.current.get(visibleIndex)?.doc ?? docRef.current;
      const docRoot = doc ? getDocTextRoot(doc) : null;
      const docTotal = docRoot ? countRenderableText(docRoot) : 0;
      const contentTotal = countRenderableText(content);
      const toContentOffset = (o: { start: number; end: number }) => {
        if (!docTotal || !contentTotal) return o;
        // Offsets can come from the original section doc; map proportionally into rendered content space.
        const start = Math.max(0, Math.min(contentTotal, Math.round((o.start / docTotal) * contentTotal)));
        const end = Math.max(start, Math.min(contentTotal, Math.round((o.end / docTotal) * contentTotal)));
        return { start, end };
      };
      for (const ann of sectionHighlights) {
        const cfiOffset = ann.cfi && doc ? cfiToOffset(ann.cfi, doc) : null;
        const storedOffset =
          typeof ann.offsetStart === 'number' && typeof ann.offsetEnd === 'number'
            ? { start: ann.offsetStart, end: ann.offsetEnd }
            : null;

        let offset: { start: number; end: number } | null = null;
        const candidates = [cfiOffset, storedOffset].filter(Boolean) as Array<{ start: number; end: number }>;
        for (const cand of candidates) {
          const local = toContentOffset(cand);
          if (quoteMatchesAtOffsetsLocal(content, local, ann.quote)) { offset = local; break; }
        }
        if (!offset) {
          const base = cfiOffset ?? storedOffset;
          if (base) {
            const localBase = toContentOffset(base);
            offset = ann.quote ? mapOffsetsByQuote(content, localBase, ann.quote) : localBase;
          }
        }
        if (!offset) continue;
        const palette = HIGHLIGHT_PALETTE[ann.color] ?? HIGHLIGHT_PALETTE.amber;
        wrapRangeWithMark(content, offset.start, offset.end, palette.rgba, ann.id, ann.cfi);
      }
    }, [htmlByIndex, highlights, visibleIndex]);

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

        const doc = sectionCacheRef.current.get(visibleIndex)?.doc ?? docRef.current;
        const sec = sections[visibleIndex];
        let offsetStart: number | undefined;
        let offsetEnd: number | undefined;
        let cfi = '';
        const off = getRangeTextOffset(content, range);
        if (off) {
          const originalRoot = doc ? (getDocTextRoot(doc) ?? undefined) : undefined;
          const mapped = originalRoot ? mapOffsetsByQuote(originalRoot, off, quote) : off;
          offsetStart = mapped.start;
          offsetEnd = mapped.end;
          if (doc) {
            const secCfi = sec?.cfi ?? CFI.fake.fromIndex(visibleIndex);
            cfi = offsetToCfi(mapped.start, mapped.end, doc, secCfi) ?? '';
          }
        }

        const rect = range.getBoundingClientRect();
        const point = lastContextMenuPoint;
        lastContextMenuPoint = null;
        const rects = Array.from(range.getClientRects()).filter((rr) => rr.width > 0 && rr.height > 0);
        const pickRect = (): DOMRect => {
          if (rects.length === 0) return rect;
          if (point) {
            let best = rects[0]!;
            let bestDist = Infinity;
            for (const rr of rects) {
              const dx = point.x < rr.left ? rr.left - point.x : point.x > rr.right ? point.x - rr.right : 0;
              const dy = point.y < rr.top ? rr.top - point.y : point.y > rr.bottom ? point.y - rr.bottom : 0;
              const d = dx * dx + dy * dy;
              if (d < bestDist) { bestDist = d; best = rr; }
            }
            return best;
          }
          return rects[rects.length - 1] ?? rect;
        };
        const anchorRect = pickRect();
        const clientX = point?.x ?? (anchorRect.left + anchorRect.width / 2);
        const clientY = point?.y ?? anchorRect.top;
        onContextMenuRequest({
          clientX,
          clientY,
          quote,
          cfi,
          sectionIndex: visibleIndex,
          offsetStart,
          offsetEnd,
          selectionTop: anchorRect.top,
          selectionBottom: anchorRect.bottom,
        });
      };

      let selectionTimer: number | null = null;
      let touchActive = false;
      let activePointerType: string | null = null;
      let lastSelectionOpenAt = 0;
      let lastContextMenuPoint: { x: number; y: number } | null = null;
      const clearSelectionTimer = () => {
        if (selectionTimer !== null) {
          window.clearTimeout(selectionTimer);
          selectionTimer = null;
        }
      };
      const schedule = (delay = 350) => {
        clearSelectionTimer();
        selectionTimer = window.setTimeout(() => {
          selectionTimer = null;
          handleSelection();
        }, delay);
      };
      const openSelectionMenuNow = () => {
        clearSelectionTimer();
        const now = Date.now();
        if (now - lastSelectionOpenAt < 250) return;
        lastSelectionOpenAt = now;
        handleSelection();
      };
      const onSelectionChange = () => {
        const sel = window.getSelection();
        const quote = sel && !sel.isCollapsed ? sel.toString().trim() : '';
        if (!quote) {
          clearSelectionTimer();
          onSelectionClear?.();
          return;
        }
        const range = sel!.rangeCount ? sel!.getRangeAt(0) : null;
        if (range && !content.contains(range.commonAncestorContainer)) return;
        // While selecting/adjusting selection, hide menus until selection settles.
        clearSelectionTimer();
        onSelectionClear?.();
        if (touchActive || activePointerType === 'touch' || activePointerType === 'pen') {
          return;
        }
        if (isAndroid) schedule(280);
      };
      const onContextMenu = (ev: MouseEvent) => {
        ev.preventDefault();
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && sel.rangeCount) {
          const range = sel.getRangeAt(0);
          if (content.contains(range.commonAncestorContainer)) {
            if (touchActive || activePointerType === 'touch' || activePointerType === 'pen') return;
            lastContextMenuPoint = { x: ev.clientX, y: ev.clientY };
            if (isAndroid) {
              schedule(280);
              return;
            }
            schedule(0);
          }
        }
      };
      const onPointerDown = (ev: PointerEvent) => {
        activePointerType = ev.pointerType;
        if (ev.pointerType === 'touch' || ev.pointerType === 'pen') clearSelectionTimer();
      };
      const onPointerUp = (_ev: PointerEvent) => {
        const type = activePointerType;
        activePointerType = null;
        const sel = window.getSelection();
        const quote = sel && !sel.isCollapsed ? sel.toString().trim() : '';
        const range = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
        if (!quote || !range || !content.contains(range.commonAncestorContainer)) return;
        if (type === 'touch' || type === 'pen') window.setTimeout(openSelectionMenuNow, 0);
        // On desktop/Windows, selection menu is opened via context menu (right click).
      };
      const onPointerCancel = () => { activePointerType = null; };
      const onTouchStart = () => { touchActive = true; clearSelectionTimer(); };
      const onTouchEnd = () => {
        touchActive = false;
        activePointerType = null;
        const sel = window.getSelection();
        const quote = sel && !sel.isCollapsed ? sel.toString().trim() : '';
        const range = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
        if (quote && range && content.contains(range.commonAncestorContainer)) {
          window.setTimeout(openSelectionMenuNow, 0);
          return;
        }
        // Android long-press may create the selection just after touchend.
        if (isAndroid) schedule(320);
      };
      const onTouchCancel = () => { touchActive = false; activePointerType = null; };

      document.addEventListener('selectionchange', onSelectionChange);
      content.addEventListener('contextmenu', onContextMenu);
      content.addEventListener('pointerdown', onPointerDown, true);
      content.addEventListener('pointerup', onPointerUp, true);
      content.addEventListener('pointercancel', onPointerCancel, true);
      content.addEventListener('touchstart', onTouchStart, { passive: true });
      content.addEventListener('touchend', onTouchEnd, { passive: true });
      content.addEventListener('touchcancel', onTouchCancel, { passive: true });
      return () => {
        clearSelectionTimer();
        document.removeEventListener('selectionchange', onSelectionChange);
        content.removeEventListener('contextmenu', onContextMenu);
        content.removeEventListener('pointerdown', onPointerDown, true);
        content.removeEventListener('pointerup', onPointerUp, true);
        content.removeEventListener('pointercancel', onPointerCancel, true);
        content.removeEventListener('touchstart', onTouchStart);
        content.removeEventListener('touchend', onTouchEnd);
        content.removeEventListener('touchcancel', onTouchCancel);
      };
    }, [htmlByIndex, visibleIndex, onContextMenuRequest, sections]);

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
          if (clean.startsWith('epubcfi(')) {
            const cfiIndex = sectionIndexFromCfi(clean);
            if (cfiIndex === null || cfiIndex < 0 || cfiIndex >= sectionsCount) return;
            pendingAnchorRef.current = null;
            if (cfiIndex !== visibleIndex) {
              preloadWindow(cfiIndex);
              pendingTransitionRef.current = cfiIndex > visibleIndex ? 1 : -1;
              pendingCfiRef.current = clean;
              setVisibleIndex(cfiIndex);
            } else {
              pendingCfiRef.current = clean;
              if (htmlByIndex[cfiIndex] !== undefined) {
                pendingCfiRef.current = '';
                window.requestAnimationFrame(() => scrollToCfi(clean, cfiIndex));
              }
            }
            return;
          }
          if (/^[a-z][a-z0-9+.-]*:/i.test(clean)) return;
          navigateToHref(clean);
        },
        getCurrentCfi: () => {
          const idx = visibleIndexRef.current;
          const sec = sections[idx];
          const fallback = sec?.cfi ?? CFI.fake.fromIndex(idx);
          const cfi = computeCurrentCfi(idx) || currentCfiRef.current || fallback;
          currentCfiRef.current = cfi;
          return cfi;
        },
        search: async (query) => {
          const q = query.trim();
          if (q.length < 2) return [];
          const runId = ++searchRunIdRef.current;
          const hits: Array<{ cfi: string; excerpt: string; sectionIndex: number; offsetStart: number; offsetEnd: number }> =
            [];
          const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          let matcher: RegExp;
          try {
            matcher = new RegExp(escaped, 'gi');
          } catch {
            matcher = new RegExp(escaped, 'gi');
          }
          for (let index = 0; index < sections.length && hits.length < 40; index++) {
            if (runId !== searchRunIdRef.current) return [];
            const sec = sections[index];
            let doc: Document | null =
              sectionCacheRef.current.get(index)?.doc ?? null;
            if (!doc) {
              const createDocument = sec?.createDocument;
              if (!createDocument) continue;
              try {
                doc = await Promise.race([
                  Promise.resolve().then(() => createDocument()),
                  new Promise<never>((_, reject) =>
                    window.setTimeout(() => reject(new Error('Tiempo agotado buscando')), 6000)
                  ),
                ]);
              } catch {
                continue;
              }
            }
            if (runId !== searchRunIdRef.current) return [];
            const root = getDocTextRoot(doc);
            if (!root) continue;
            const walker = createContentTextWalker(root);
            let text = '';
            let node = walker.nextNode();
            while (node) {
              text += node.nodeValue ?? '';
              node = walker.nextNode();
            }
            if (!text) continue;
            matcher.lastIndex = 0;
            const sectionCfi = sec?.cfi ?? CFI.fake.fromIndex(index);
            while (hits.length < 40) {
              const match = matcher.exec(text);
              if (!match) break;
              if (match[0].length === 0) {
                matcher.lastIndex += 1;
                continue;
              }
              const start = match.index;
              const end = start + match[0].length;
              const cfi = offsetToCfi(start, end, doc, sectionCfi) ?? '';
              const excerpt = text
                .slice(Math.max(0, start - 42), Math.min(text.length, end + 42))
                .replace(/\s+/g, ' ')
                .trim();
              hits.push({ cfi, excerpt, sectionIndex: index, offsetStart: start, offsetEnd: end });
            }
          }
          return runId === searchRunIdRef.current ? hits : [];
        },
        clearSearch: () => {
          searchRunIdRef.current += 1;
          const prev = searchHitMarkRef.current;
          if (prev) {
            const content = sectionContentRef.current;
            if (content) {
              const safeId =
                typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
                  ? CSS.escape(prev.annotationId)
                  : prev.annotationId.replace(/["\\]/g, '\\$&');
              content.querySelectorAll(`mark[data-cr-id="${safeId}"]`).forEach((el) => {
                const parent = el.parentNode;
                if (!parent) return;
                while (el.firstChild) parent.insertBefore(el.firstChild, el);
                parent.removeChild(el);
                parent.normalize();
              });
            }
            searchHitMarkRef.current = null;
          }
        },
        showSearchHit: async (hit) => {
          const removePrev = () => {
            const prev = searchHitMarkRef.current;
            const content = sectionContentRef.current;
            if (!prev || !content) {
              searchHitMarkRef.current = null;
              return;
            }
            const safeId =
              typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
                ? CSS.escape(prev.annotationId)
                : prev.annotationId.replace(/["\\]/g, '\\$&');
            content.querySelectorAll(`mark[data-cr-id="${safeId}"]`).forEach((el) => {
              const parent = el.parentNode;
              if (!parent) return;
              while (el.firstChild) parent.insertBefore(el.firstChild, el);
              parent.removeChild(el);
              parent.normalize();
            });
            searchHitMarkRef.current = null;
          };

          removePrev();
          const idx = hit.sectionIndex ?? visibleIndexRef.current;
          const markId = '__search-hit__';
          const tryApply = () => {
            if (idx !== visibleIndexRef.current) return false;
            const root = sectionContentRef.current;
            if (!root || !root.isConnected) return false;
            const doc = sectionCacheRef.current.get(idx)?.doc ?? docRef.current;
            let offset: { start: number; end: number } | null = null;
            if (hit.cfi && doc) offset = cfiToOffset(hit.cfi, doc);
            if (!offset && typeof hit.offsetStart === 'number' && typeof hit.offsetEnd === 'number') {
              offset = { start: hit.offsetStart, end: hit.offsetEnd };
            }
            if (!offset) return false;
            const docRoot = doc ? getDocTextRoot(doc) : null;
            const docTotal = docRoot ? countRenderableText(docRoot) : 0;
            const contentTotal = countRenderableText(root);
            let localOffset = offset;
            if (docTotal > 0 && contentTotal > 0) {
              localOffset = {
                start: Math.max(0, Math.min(contentTotal, Math.round((offset.start / docTotal) * contentTotal))),
                end: Math.max(0, Math.min(contentTotal, Math.round((offset.end / docTotal) * contentTotal))),
              };
            }
            // Avoid duplicating if retry finds it already there.
            const safeId =
              typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
                ? CSS.escape(markId)
                : markId;
            if (root.querySelector(`mark[data-cr-id="${safeId}"]`)) return true;
            const palette = HIGHLIGHT_PALETTE.sky;
            wrapRangeWithMark(root, localOffset.start, localOffset.end, palette.rgba, markId, hit.cfi || undefined);
            searchHitMarkRef.current = { value: hit.cfi || '', annotationId: markId };
            const mark = root.querySelector(`mark[data-cr-id="${safeId}"]`) as HTMLElement | null;
            if (mark) {
              mark.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
            }
            return true;
          };

          if (tryApply()) return;
          for (let i = 0; i < 24; i++) {
            await new Promise((r) => window.setTimeout(r, 50));
            if (tryApply()) return;
          }
        },
        clearSelection: () => {
          window.getSelection()?.removeAllRanges();
        },
        addAnnotation: async ({
          value,
          annotationId,
          color,
          offsetStart,
          offsetEnd,
          chapterIndex,
        }) => {
          const content = sectionContentRef.current;
          if (!content) return;
          const idx = chapterIndex ?? visibleIndex;
          if (idx !== visibleIndex) return;
          let offset: { start: number; end: number } | null = null;
          const doc = sectionCacheRef.current.get(idx)?.doc ?? docRef.current;
          if (value && doc) {
            offset = cfiToOffset(value, doc);
          }
          if (!offset && typeof offsetStart === 'number' && typeof offsetEnd === 'number') {
            offset = { start: offsetStart, end: offsetEnd };
          }
          if (!offset) return;
          const annForQuote = highlights.find((h) => h.id === annotationId || (value && h.cfi === value));
          const docRoot = doc ? getDocTextRoot(doc) : null;
          const docTotal = docRoot ? countRenderableText(docRoot) : 0;
          const contentTotal = countRenderableText(content);
          let localOffset = offset;
          if (docTotal > 0 && contentTotal > 0) {
            localOffset = {
              start: Math.max(0, Math.min(contentTotal, Math.round((offset.start / docTotal) * contentTotal))),
              end: Math.max(0, Math.min(contentTotal, Math.round((offset.end / docTotal) * contentTotal))),
            };
          }
          const mapped = annForQuote?.quote
            ? mapOffsetsByQuote(content, localOffset, annForQuote.quote)
            : localOffset;
          const palette = HIGHLIGHT_PALETTE[color ?? 'amber'] ?? HIGHLIGHT_PALETTE.amber;
          const isCfi = value.startsWith('epubcfi(');
          const markId = annotationId || (isCfi ? `ann-${Date.now()}` : value || `ann-${Date.now()}`);
          wrapRangeWithMark(
            content,
            mapped.start,
            mapped.end,
            palette.rgba,
            markId,
            isCfi ? value : undefined
          );
        },
        removeAnnotation: async (value, annotationId) => {
          const content = sectionContentRef.current;
          if (!content) return;
          content.querySelectorAll('mark[data-cr-highlight="true"]').forEach((node) => {
            const m = node as HTMLElement;
            const id = m.getAttribute('data-cr-annotation-id');
            const cfi = m.getAttribute('data-cr-cfi');
            if (id !== value && id !== annotationId && cfi !== value) return;
            const parent = m.parentNode;
            if (!parent) return;
            while (m.firstChild) parent.insertBefore(m.firstChild, m);
            parent.removeChild(m);
            parent.normalize();
          });
        },
        prev: async () => {
          if (visibleIndex <= 0) return;
          goToSection(visibleIndex - 1, { reset: false });
        },
        next: async () => {
          if (visibleIndex >= sectionsCount - 1) return;
          goToSection(visibleIndex + 1, { reset: false });
        },
      }),
      [
        goToSection,
        visibleIndex,
        sections,
        sectionsCount,
        htmlByIndex,
        preloadWindow,
        scrollToCfi,
        navigateToHref,
        computeCurrentCfi,
        highlights,
      ]
    );

    const currentHtml = htmlByIndex[visibleIndex];

    const containerStyle: CSSProperties = {
      backgroundColor: themeBg || 'var(--bg-app)',
      color: themeFg || 'var(--text-primary)',
      fontFamily: typography.fontFamily,
      fontSize: `${typography.fontSizePx}px`,
      lineHeight: typography.lineHeight,
    };

    const currentSection = sections[visibleIndex];
    const currentHref = currentSection?.href ?? currentSection?.id ?? '';
    const tocItems = bookLike?.toc ?? [];
    const tocLabel =
      tocItems.find((t: any) => t?.href && currentHref && (t.href === currentHref || currentHref.endsWith(t.href) || t.href.endsWith(currentHref)))?.label
      ?? (currentSection as any)?.label
      ?? `Capítulo ${visibleIndex + 1}`;
    const chapterLabel = settings.readerShowChapterLabel
      ? `${tocLabel} · ${visibleIndex + 1}/${sectionsCount}`
      : '';
    const chapterPercent = Math.max(0, Math.min(100, Math.floor((chapterPage / Math.max(1, chapterTotalPages)) * 100)));
    const pagesLeft = Math.max(0, chapterTotalPages - chapterPage);
    const bookTitle = String((bookLike as any)?.metadata?.title ?? (bookLike as any)?.title ?? '').trim();
        const footerParts = useMemo(() => {
      const items: string[] = [];
      if (settings.footerShowPageOfTotal) items.push(`Pág. ${chapterPage} / ${chapterTotalPages}`);
      if (settings.footerShowPagesLeft) items.push(`${pagesLeft} pág. restantes`);
      if (settings.footerShowBookPercent) items.push(`${overallProgress}%`);
      if (settings.footerShowChapter) items.push(`Cap. ${visibleIndex + 1} / ${sectionsCount}`);
      if (settings.footerShowChapterPercent) items.push(`Cap. ${chapterPercent}%`);
      if (settings.footerShowBookTitle && bookTitle) items.push(bookTitle);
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
      overallProgress,
      visibleIndex,
      sectionsCount,
      chapterPercent,
      bookTitle,
    ]);

    return (
      <div
        data-scroll-reader="true"
        onClick={(e) => {
          const clicked = e.target as Element | null;
          const anchor = clicked?.closest('a[href]') as HTMLAnchorElement | null;
          if (!anchor) return;
          e.preventDefault();
          e.stopPropagation();
          const raw = (anchor.getAttribute('href') || '').trim();
          if (!raw) return;
          if (/^(https?:|mailto:|tel:)/i.test(raw) || raw.startsWith('//')) {
            openExternalLink(raw);
            return;
          }
          if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return;
          let resolvedTarget = raw;
          if (!raw.startsWith('#')) {
            const sectionResolve = sections[visibleIndex]?.resolveHref;
            if (sectionResolve) {
              try {
                const resolved = sectionResolve(raw);
                if (resolved) resolvedTarget = String(resolved);
              } catch {
              }
            }
          }
          navigateToHref(resolvedTarget);
        }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          const target = e.target as Element | null;
          if (
            target?.closest(
              'button, a, input, select, textarea, label, [role="button"], [role="slider"]'
            )
          ) {
            pointerStartRef.current = null;
            return;
          }
          pointerScrolledRef.current = false;
          const rect = e.currentTarget.getBoundingClientRect();
          pointerStartRef.current = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            t: Date.now(),
            ratio:
              rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5,
          };
        }}
        onPointerUp={(e) => {
          const s = pointerStartRef.current;
          if (!s || s.id !== e.pointerId) return;
          pointerStartRef.current = null;
          const moved = Math.abs(e.clientX - s.x) + Math.abs(e.clientY - s.y);
          if (pointerScrolledRef.current || moved >= 14) return;
          if (Date.now() - ((window as any).__crreaderLastSwipeAt ?? 0) < 450) return;
          if (Date.now() - lastAnnotationTapAtRef.current < 700) return;
          if (Date.now() < (suppressTapUntilRef?.current ?? 0)) return;
          const target = e.target as HTMLElement | null;
          const mark = target?.closest?.('mark[data-cr-highlight="true"]') as HTMLElement | null;
          if (mark) {
            const annotationId = mark.getAttribute('data-cr-annotation-id') || undefined;
            const cfi = mark.getAttribute('data-cr-cfi') || undefined;
            lastAnnotationTapAtRef.current = Date.now();
            (window as any).__crreaderLastSwipeAt = Date.now();
            onAnnotationClickRef.current?.({ annotationId, cfi, clientX: e.clientX, clientY: e.clientY });
            return;
          }
          const sel = window.getSelection?.();
          if (sel && !sel.isCollapsed && sel.toString().trim()) return;
          interactionHandler?.(s.ratio);
        }}
        onPointerCancel={() => {
          pointerStartRef.current = null;
          pointerScrolledRef.current = false;
        }}
        onContextMenu={(e) => e.preventDefault()}
        className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
        style={{
          backgroundColor: themeBg || 'var(--bg-app)',
          color: themeFg || 'var(--text-primary)',
        }}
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
              paddingTop: settings.overrideMargins
                ? `${Math.max(0, Math.min(60, Number.isFinite(typography.verticalMarginPx) ? typography.verticalMarginPx : 24))}px`
                : '1.5rem',
              paddingBottom: settings.overrideMargins
                ? `${Math.max(0, Math.min(60, Number.isFinite(typography.verticalMarginPx) ? typography.verticalMarginPx : 24))}px`
                : '1.5rem',
              boxSizing: 'border-box',
            }}
          >
            {currentHtml != null ? (
              currentHtml ? (
                <div
                  ref={sectionContentRef}
                  className="scrolled-section"
                  onAnimationEnd={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (transitionTimerRef.current !== null) {
                      window.clearTimeout(transitionTimerRef.current);
                      transitionTimerRef.current = null;
                    }
                    applyChapterTransition('');
                  }}
                  dangerouslySetInnerHTML={{ __html: currentHtml }}
                />
              ) : (
                <div className="py-8 text-center text-xs" style={{ color: themeFg || 'var(--text-primary)', opacity: 0.5 }}>
                  Capítulo vacío
                </div>
              )
            ) : failedIndexes.has(visibleIndex) ? (
              <div role="alert" className="py-8 text-center text-sm" style={{ color: themeFg || 'var(--text-primary)' }}>
                <p>No se pudo cargar el capítulo {visibleIndex + 1}.</p>
                <button
                  type="button"
                  onClick={() => {
                    setFailedIndexes((prev) => {
                      const next = new Set(prev);
                      next.delete(visibleIndex);
                      return next;
                    });
                    void loadSection(visibleIndex);
                  }}
                  className="mt-3 min-h-11 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-black active:opacity-80"
                >
                  Reintentar
                </button>
              </div>
            ) : (
              <div className="py-8 text-center text-xs" style={{ color: themeFg || 'var(--text-primary)', opacity: 0.5 }}>
                Cargando capítulo {visibleIndex + 1}...
              </div>
            )}
          </div>
        </div>

        {settings.readerShowProgressBar && (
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
              aria-valuenow={overallProgress}
              tabIndex={(!hideProgressBar || mobileChromeVisible) && (!focusMode || mobileChromeVisible) ? 0 : -1}
              className="group relative cursor-pointer px-3 py-2"
              title={`Progreso: ${overallProgress}% · Clic para saltar`}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(
                  0,
                  Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))
                );
                goToBookFraction(ratio);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  if (visibleIndex > 0) goToSection(visibleIndex - 1, { reset: false });
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  if (visibleIndex < sectionsCount - 1) {
                    goToSection(visibleIndex + 1, { reset: false });
                  }
                }
              }}
            >
              <div className="relative h-1.5 w-full rounded-full bg-[color-mix(in_srgb,var(--text-primary)_14%,transparent)]">
                <div
                  className="h-full rounded-full transition-[width] duration-200 ease-out"
                  style={{ width: `${overallProgress}%`, backgroundColor: themeAccent || 'var(--accent)' }}
                />
                <div
                  className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 shadow-sm transition-[left] duration-200 ease-out"
                  style={{
                    left: `${overallProgress}%`,
                    backgroundColor: themeAccent || 'var(--accent)',
                    borderColor: themeSurface || 'var(--bg-surface)',
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {focusMode ? (
          <>
            {isMobile && settings.readerShowFooter && footerParts.length > 0 ? (
              <footer
                className={`relative flex h-7 shrink-0 items-center px-3 text-[11px] text-[var(--text-muted)] ${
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
              backgroundColor: themeSurface || 'var(--bg-surface)',
              borderColor: themeBorder || 'var(--border)',
            }}
            className="relative flex h-9 shrink-0 items-center justify-between gap-3 border-t px-5 text-xs text-[var(--text-muted)]"
          >
            <div className="min-w-0 flex-1 truncate">
              {chapterLabel}
            </div>
            <div className="flex shrink-0 items-center gap-3 font-mono">
              {footerParts.map((part, index) => (
                <span key={`${part}-${index}`}>{part}</span>
              ))}
              {initialLocation && (
                <span className="hidden opacity-60 sm:inline" title="Ubicación">
                  ·
                </span>
              )}
            </div>
          </footer>
        ) : null}

        <style>{`
          .scrolled-section {
            transform-style: flat;
            color: ${themeFg || 'var(--text-primary)'} !important;
            width: 100%;
            max-width: 100%;
            box-sizing: border-box;
            overflow-wrap: break-word;
            word-break: break-word;
            -webkit-touch-callout: none;
            -webkit-user-select: text;
            user-select: text;
            cursor: text;
          }
          .scrolled-section * {
            cursor: inherit;
          }
          .scrolled-section.chapter-transition-fade,
          .scrolled-section.chapter-transition-slide-next,
          .scrolled-section.chapter-transition-slide-prev,
          .scrolled-section.chapter-transition-slidefade-next,
          .scrolled-section.chapter-transition-slidefade-prev {
            backface-visibility: hidden;
            -webkit-backface-visibility: hidden;
            will-change: opacity;
          }
          .scrolled-section.chapter-transition-fade {
            animation: cr-scrolled-fade 180ms ease-out both !important;
          }
          .scrolled-section.chapter-transition-slide-next {
            animation: cr-scrolled-slide-next 220ms ease-out both !important;
          }
          .scrolled-section.chapter-transition-slide-prev {
            animation: cr-scrolled-slide-prev 220ms ease-out both !important;
          }
          .scrolled-section.chapter-transition-slidefade-next,
          .scrolled-section.chapter-transition-slidefade-prev {
            animation: cr-scrolled-fade 180ms ease-out both !important;
          }
          @keyframes cr-scrolled-fade { from { opacity: 0.72; } to { opacity: 1; } }
          @keyframes cr-scrolled-slide-next { from { opacity: 0.88; transform: translate3d(10px,0,0); } to { opacity: 1; transform: none; } }
          @keyframes cr-scrolled-slide-prev { from { opacity: 0.88; transform: translate3d(-10px,0,0); } to { opacity: 1; transform: none; } }
          @media (prefers-reduced-motion: reduce) {
            .scrolled-section.chapter-transition-fade,
            .scrolled-section.chapter-transition-slide-next,
            .scrolled-section.chapter-transition-slide-prev,
            .scrolled-section.chapter-transition-slidefade-next,
            .scrolled-section.chapter-transition-slidefade-prev {
              animation: none !important;
            }
          }
          .scrolled-section > * + * { margin-top: 0.75em; }
          .scrolled-section > :not(style):first-child,
          .scrolled-section > :not(style):first-child > :first-child,
          .scrolled-section > style + :not(style),
          .scrolled-section > style + :not(style) > :first-child {
            margin-top: 0 !important;
          }
          .scrolled-section p {
            margin: 0 0 ${typography.paragraphGapPx}px 0 !important;
            text-indent: ${typography.textIndentPx}px !important;
          }
          ${settings.overrideAlignment ? `
          .scrolled-section,
          .scrolled-section p,
          .scrolled-section div,
          .scrolled-section li,
          .scrolled-section blockquote,
          .scrolled-section dd,
          .scrolled-section dt {
            text-align: ${typography.textAlign ?? 'justify'} !important;
          }` : ''}
          .scrolled-section h1,.scrolled-section h2,.scrolled-section h3,.scrolled-section h4,.scrolled-section h5,.scrolled-section h6{
            font-weight: 700 !important;
            line-height: 1.25 !important;
            margin: 1.35em 0 0.75em !important;
            padding-bottom: 0.18em !important;
            text-indent: 0 !important;
            text-align: center !important;
            scroll-margin-top: 1rem;
          }
          .scrolled-section > h1:first-child,
          .scrolled-section > h2:first-child,
          .scrolled-section > h3:first-child,
          .scrolled-section > h4:first-child,
          .scrolled-section > h5:first-child,
          .scrolled-section > h6:first-child,
          .scrolled-section > style + :not(style) > :is(h1,h2,h3,h4,h5,h6):first-child {
            margin-top: 0 !important;
          }
          .scrolled-section :is(h1,h2,h3,h4,h5,h6) + :is(p,div,ul,ol,blockquote,figure,table,pre) {
            margin-top: 0.75em !important;
          }
          .scrolled-section :is(p,div,ul,ol,blockquote,figure,table,pre) + :is(h1,h2,h3,h4,h5,h6) {
            margin-top: 1.6em !important;
          }
          .scrolled-section h1 { font-size: 1.9em !important; }
          .scrolled-section h2 { font-size: 1.55em !important; }
          .scrolled-section h3 { font-size: 1.28em !important; }
          .scrolled-section h4 { font-size: 1.12em !important; }
          .scrolled-section h5,.scrolled-section h6 { font-size: 1em !important; }
          .scrolled-section ul, .scrolled-section ol { margin: 0.75em 0 !important; padding-left: 1.4em !important; }
          .scrolled-section li { margin: 0.25em 0 !important; }
          .scrolled-section hr { border: 0; border-top: 1px solid ${themeBorder || 'var(--border)'}; margin: 1.2em 0; }
          .scrolled-section strong, .scrolled-section b { font-weight: 700 !important; }
          .scrolled-section em, .scrolled-section i { font-style: italic !important; }
          .scrolled-section blockquote { margin: 1em 0 !important; padding: 0.25em 0 0.25em 1em !important; border-left: 3px solid ${themeBorder || 'var(--border)'} !important; opacity: 0.95; }
          .scrolled-section pre { overflow-x: auto; padding: 0.75em; border-radius: 8px; background: rgba(127,127,127,0.12); }
          .scrolled-section code, .scrolled-section pre { font-family: ui-monospace, SFMono-Regular, Menlo, monospace !important; font-size: 0.92em; }
          .scrolled-section table { width: 100%; border-collapse: collapse; margin: 1em 0; overflow-x: auto; display: block; }
          .scrolled-section th, .scrolled-section td { border: 1px solid ${themeBorder || 'var(--border)'}; padding: 0.4em 0.55em; vertical-align: top; }
          .scrolled-section a, .scrolled-section a * { color: ${themeAccent || 'var(--accent)'} !important; }
          .scrolled-section img, .scrolled-section svg, .scrolled-section video, .scrolled-section image {
            max-width: 100% !important;
            height: auto !important;
          }
          .scrolled-section img, .scrolled-section svg, .scrolled-section video { display: block; margin: 0.9em auto; }
          .scrolled-section figure { margin: 1em 0; }
          .scrolled-section figcaption { font-size: 0.9em; opacity: 0.8; text-align: center; margin-top: 0.4em; }
          .scrolled-section mark[data-cr-highlight="true"] { color: inherit !important; padding: 0 !important; border-radius: 0 !important; }
        `}</style>
      </div>
    );
  }
);

export default ScrolledReader;