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
  mobileChromeVisible?: boolean;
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
  onStagePointerDown?: (centerRatio: number) => void;
  onReaderDocumentInteract?: (centerRatio: number) => void;
}

interface SectionMeta {
  id?: string;
  href?: string;
  cfi?: string;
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
    // blob: necesario para imágenes resueltas desde el EPUB; data: para imágenes inline.
    ALLOWED_URI_REGEXP:
      /^(?:(?:https?|mailto|tel|blob|data):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
  });
}

function extractBodyHtml(doc: Document): string {
  // Conservar estilos del capítulo (muchos EPUB dependen de <style> en <head>).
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
      isMobile,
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
      mobileChromeVisible,
      onToggleFocusMode,
      onReady,
      onLocationChange,
      onContextMenuRequest,
      onStagePointerDown,
    },
    ref
  ) {
    const [visibleIndex, setVisibleIndex] = useState(initialChapterIndex);
    const [htmlByIndex, setHtmlByIndex] = useState<Record<number, string>>({});
    const [failedIndexes, setFailedIndexes] = useState<ReadonlySet<number>>(new Set());
    const [overallProgress, setOverallProgress] = useState(initialProgress);

    const containerRef = useRef<HTMLDivElement | null>(null);
    const sectionContentRef = useRef<HTMLDivElement | null>(null);
    const docRef = useRef<Document | null>(null);
    const visibleIndexRef = useRef(visibleIndex);

    useEffect(() => {
      visibleIndexRef.current = visibleIndex;
    }, [visibleIndex]);

    const bookLike = book as BookLike | null;
    const sections = useMemo(() => bookLike?.sections ?? [], [bookLike]);
    const sectionsCount = Math.max(1, sections.length);

    useEffect(() => {
      if (!book) return;
      onReady?.({ toc: bookLike?.toc ?? [], sectionsCount });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [book, sectionsCount]);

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
    }, []);

    const startLoad = useCallback(
      (index: number): Promise<LoadedSectionEntry | null> => {
        const cache = sectionCacheRef.current;
        const cached = cache.get(index);
        if (cached) return Promise.resolve(cached);
        const inflight = sectionInflightRef.current;
        const pending = inflight.get(index);
        if (pending) return pending;

        const sec = sections[index];
        const createDocument = sec?.createDocument;
        if (!bookLike || !createDocument) {
          setFailedIndexes((prev) => (prev.has(index) ? prev : new Set(prev).add(index)));
          return Promise.resolve(null);
        }

        const runTask = async (): Promise<LoadedSectionEntry> => {
          let doc: Document | null = null;
          let lastError: unknown = null;
          for (let attempt = 0; attempt < 2 && !doc; attempt++) {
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
          if (!doc) throw lastError ?? new Error('No se pudo crear el documento');
          const blobUrls: string[] = [];
          const baseHref = sec.href ?? sec.id ?? '';
          const manifest = bookLike.resources?.manifest ?? [];
          const loadBlob = bookLike.loadBlob;
          const resolveHref = (bookLike as any).resolveHref?.bind(bookLike);
          const imgs = Array.from(doc.querySelectorAll('img, image'));
          // Resolver imágenes en lotes pequeños (no bloquea y no satura WebView).
          for (let i = 0; i < imgs.length; i += 4) {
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
              const absHref =
                typeof resolveHref === 'function'
                  ? resolveHref(raw, baseHref)
                  : resolveUrl(raw, baseHref);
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
          // Incrustar hojas de estilo enlazadas (best-effort) para conservar el layout.
          const links = Array.from(
            doc.querySelectorAll('link[rel~="stylesheet"][href], link[rel="stylesheet"][href]')
          ) as HTMLLinkElement[];
          for (const link of links) {
            const raw = (link.getAttribute('href') || '').trim();
            if (!raw) continue;
            const absHref =
              typeof resolveHref === 'function' ? resolveHref(raw, baseHref) : resolveUrl(raw, baseHref);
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
                const styleEl = doc.createElement('style');
                styleEl.textContent = cssText;
                doc.head?.appendChild(styleEl);
                link.remove();
              }
            } catch {
              // stylesheet no disponible
            }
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

        const promise = runTask()
          .catch((err) => {
            console.warn('No se pudo cargar la sección', index, err);
            setFailedIndexes((prev) => (prev.has(index) ? prev : new Set(prev).add(index)));
            return null;
          })
          .finally(() => {
            sectionInflightRef.current.delete(index);
          });

        inflight.set(index, promise);
        return promise;
      },
      [bookLike, sections, evictOutsideWindow]
    );

    const pump = useCallback(() => {
      if (pumpingRef.current) return;
      const runNext = () => {
        const wanted = wantedOrderRef.current;
        const next = wanted.find(
          (idx) =>
            idx >= 0 &&
            idx < sectionsCount &&
            !sectionCacheRef.current.has(idx) &&
            !sectionInflightRef.current.has(idx)
        );
        if (next === undefined) {
          pumpingRef.current = false;
          return;
        }
        pumpingRef.current = true;
        void startLoad(next).finally(() => {
          pumpingRef.current = false;
          runNext();
        });
      };
      runNext();
    }, [startLoad, sectionsCount]);

    const preloadWindow = useCallback(
      (center: number) => {
        // Prioridad: capítulo actual, luego anterior y siguiente.
        // Al cambiar de capítulo se reemplaza la cola (los viejos ya no bloquean).
        wantedOrderRef.current = [center, center - 1, center + 1].filter(
          (idx) => idx >= 0 && idx < sectionsCount
        );
        evictOutsideWindow(center);
        pump();
      },
      [pump, sectionsCount, evictOutsideWindow]
    );

    // Compat: usado por el botón "Reintentar".
    const loadSection = useCallback(
      (index: number) => {
        wantedOrderRef.current = [index, ...wantedOrderRef.current.filter((i) => i !== index)];
        pump();
        return sectionInflightRef.current.get(index) ?? Promise.resolve(sectionCacheRef.current.get(index) ?? null);
      },
      [pump]
    );

    // Al cambiar de libro se suelta la caché anterior (URLs de imágenes incluidas).
    useEffect(() => {
      sectionCacheRef.current.clear();
      sectionInflightRef.current.clear();
      wantedOrderRef.current = [];
      pumpingRef.current = false;
      setHtmlByIndex({});
      setFailedIndexes(new Set());
      return () => {
        for (const entry of sectionCacheRef.current.values()) {
          entry.blobUrls.forEach((url) => URL.revokeObjectURL(url));
        }
        sectionCacheRef.current.clear();
        sectionInflightRef.current.clear();
      };
    }, [bookLike]);

    useEffect(() => {
      preloadWindow(visibleIndex);
    }, [visibleIndex, preloadWindow]);

    useEffect(() => {
      const entry = sectionCacheRef.current.get(visibleIndex);
      if (entry) docRef.current = entry.doc;
    }, [visibleIndex, htmlByIndex]);

    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      // Scroll suave al cambiar de capítulo (menos brusco que el salto).
      el.scrollTo({ top: 0, behavior: 'auto' });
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

      let selectionTimer: number | null = null;
      const schedule = () => {
        if (selectionTimer !== null) window.clearTimeout(selectionTimer);
        selectionTimer = window.setTimeout(() => {
          selectionTimer = null;
          handleSelection();
        }, 450);
      };
      const onSelectionChange = () => {
        const sel = window.getSelection();
        const quote = sel && !sel.isCollapsed ? sel.toString().trim() : '';
        if (!quote) {
          if (selectionTimer !== null) { window.clearTimeout(selectionTimer); selectionTimer = null; }
          return;
        }
        // Solo reaccionar si la selección está dentro de este capítulo.
        const range = sel!.rangeCount ? sel!.getRangeAt(0) : null;
        if (range && !content.contains(range.commonAncestorContainer)) return;
        schedule();
      };
      document.addEventListener('selectionchange', onSelectionChange);
      return () => {
        if (selectionTimer !== null) window.clearTimeout(selectionTimer);
        document.removeEventListener('selectionchange', onSelectionChange);
      };
    }, [htmlByIndex, visibleIndex, onContextMenuRequest, sections]);

    const goToSection = useCallback(
      (index: number) => {
        const clamped = Math.max(0, Math.min(sectionsCount - 1, index));
        // Empezar a cargar ya (anterior, actual y siguiente), sin esperar al render.
        preloadWindow(clamped);
        if (clamped !== visibleIndex) {
          setVisibleIndex(clamped);
        } else if (containerRef.current) {
          containerRef.current.scrollTop = 0;
        }
      },
      [visibleIndex, sectionsCount, preloadWindow]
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

    return (
      <div
        onPointerDown={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          (e.currentTarget as any).__tapStart = { x: e.clientX, y: e.clientY, ratio: rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5 };
        }}
        onPointerUp={(e) => {
          const s = (e.currentTarget as any).__tapStart;
          if (!s) return;
          const moved = Math.abs(e.clientX - s.x) + Math.abs(e.clientY - s.y);
          if (moved < 14) onStagePointerDown?.(s.ratio);
        }}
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

        {!focusMode && settings.readerShowProgressBar && (
          <div
            aria-label="Progreso del libro"
            className="relative h-3 shrink-0 cursor-pointer bg-black/20"
            title={`Progreso: ${overallProgress}%`}
          >
            <div
              className="h-full transition-[width] duration-150"
              style={{ width: `${overallProgress}%`, backgroundColor: themeAccent || 'var(--accent)' }}
            />
          </div>
        )}

        {focusMode ? (
          mobileChromeVisible || isMobile ? null : (
            <button
              type="button"
              onClick={onToggleFocusMode}
              className="fixed right-4 bottom-4 z-30 rounded-full border border-[var(--border)] bg-[var(--bg-surface)]/90 px-3 py-1.5 text-xs text-[var(--text-muted)] shadow backdrop-blur hover:text-[var(--text-primary)]"
            >
              Salir de enfoque
            </button>
          )
        ) : settings.readerShowFooter ? (
          <footer
            style={{
              backgroundColor: themeSurface || 'var(--bg-surface)',
              borderColor: themeBorder || 'var(--border)',
            }}
            className="relative flex h-9 shrink-0 items-center justify-between gap-3 border-t px-5 text-xs text-[var(--text-muted)]"
          >
            <div className="min-w-0 flex-1 truncate">{chapterLabel}</div>
            <div className="flex shrink-0 items-center gap-3 font-mono">
              <span>{overallProgress}%</span>
            </div>
          </footer>
        ) : null}

        <style>{`
          .scrolled-section {
            color: ${themeFg || 'var(--text-primary)'} !important;
            width: 100%;
            max-width: 100%;
            box-sizing: border-box;
            overflow-wrap: break-word;
            word-break: break-word;
          }
          .scrolled-section > * + * { margin-top: 0.75em; }
          .scrolled-section p {
            margin: 0 0 ${typography.paragraphGapPx}px 0 !important;
            text-indent: ${typography.textIndentPx}px !important;
            text-align: ${typography.textAlign ?? 'justify'} !important;
          }
          .scrolled-section h1,.scrolled-section h2,.scrolled-section h3,.scrolled-section h4,.scrolled-section h5,.scrolled-section h6{
            font-weight: 700 !important;
            line-height: 1.25 !important;
            margin: 1.1em 0 0.55em !important;
            text-indent: 0 !important;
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
          .scrolled-section mark[data-cr-highlight="true"] { color: inherit !important; border-radius: 2px; padding: 0 1px; }
        `}</style>
      </div>
    );
  }
);

export default ScrolledReader;