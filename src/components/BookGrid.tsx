import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { BookCover } from '../BookCover';
import { COVER_GRID_CLASS, type CoverSize } from '../constants/appConfig';
import type { BookRecord } from '../types';
import { SimpleIcon } from './Icons';

interface BookGridProps {
  books: BookRecord[];
  covers: Record<string, string>;
  coverSize: CoverSize;
  selectionMode: boolean;
  selectedBookIds: string[];
  onToggleSelection: (bookId: string) => void;
  onEnableSelectionMode: () => void;
  onOpenBook: (book: BookRecord) => void;
  onContextMenu: (e: MouseEvent, book: BookRecord) => void;
  onBookMenuOpen?: (book: BookRecord, rect: DOMRect) => void;
}

const LONG_PRESS_MS = 500;

export function BookGrid({
  books,
  covers,
  coverSize,
  selectionMode,
  selectedBookIds,
  onToggleSelection,
  onEnableSelectionMode,
  onOpenBook,
  onContextMenu,
  onBookMenuOpen,
}: BookGridProps) {
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const longPressFiredRef = useRef<string | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const [visibleCount, setVisibleCount] = useState(60);

  useEffect(() => {
    setVisibleCount(60);
  }, [books.length, coverSize]);

  useEffect(() => {
    if (visibleCount >= books.length) return;
    const el = sentinelRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((c) => Math.min(books.length, c + 60));
        }
      },
      { rootMargin: '600px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [visibleCount, books.length]);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
  };

  const consumeLongPress = (bookId: string) => {
    if (longPressFiredRef.current !== bookId) return false;
    longPressFiredRef.current = null;
    return true;
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>, book: BookRecord) => {
    if (selectionMode) return;
    if (e.pointerType === 'mouse') return; // en escritorio, el long-press no aplica
    clearLongPress();
    longPressStartRef.current = { x: e.clientX, y: e.clientY };
    const rect = e.currentTarget.getBoundingClientRect();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressFiredRef.current = book.id;
      // Pulsación larga = menú del libro (en Android). Sin menú, selección múltiple.
      if (onBookMenuOpen) {
        onBookMenuOpen(book, rect);
      } else {
        onEnableSelectionMode();
        onToggleSelection(book.id);
      }
    }, LONG_PRESS_MS);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const start = longPressStartRef.current;
    if (!start) return;
    if (Math.abs(e.clientX - start.x) > 12 || Math.abs(e.clientY - start.y) > 12) {
      clearLongPress();
    }
  };

  const handlePointerUpOrCancel = () => {
    clearLongPress();
  };

  const visibleBooks = books.slice(0, visibleCount);

  return (
    <>
    <div className={`grid ${COVER_GRID_CLASS[coverSize]}`}>
      {visibleBooks.map((book) => {
        const isSelected = selectedBookIds.includes(book.id);
        const pct = Math.max(0, Math.min(100, Math.round(book.progress ?? 0)));
        return (
          <div
            key={book.id}
            onPointerDown={(e) => handlePointerDown(e, book)}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUpOrCancel}
            onPointerCancel={handlePointerUpOrCancel}
            onPointerLeave={handlePointerUpOrCancel}
            onContextMenu={(e) => {
              if (selectionMode) {
                e.preventDefault();
                onToggleSelection(book.id);
                return;
              }
              onContextMenu(e, book);
            }}
            className={`relative rounded-md transition ${
              isSelected ? 'ring-2 ring-[var(--accent)]' : ''
            }`}
          >
            <button
              type="button"
              onClick={(e) => {
                if (consumeLongPress(book.id)) return;
                if (selectionMode || e.ctrlKey || e.metaKey) {
                  e.preventDefault();
                  onEnableSelectionMode();
                  onToggleSelection(book.id);
                  return;
                }
                onOpenBook(book);
              }}
              className="block w-full overflow-hidden border border-[var(--border)] transition hover:border-[var(--accent)]/70"
            >
              <BookCover
                bookHash={book.bookHash}
                title={book.title}
                author={book.author}
                coverUrl={covers[book.bookHash]}
              />
            </button>

            {(selectionMode || isSelected) && (
              <button
                type="button"
                onClick={() => onToggleSelection(book.id)}
                aria-label={`Seleccionar ${book.title}`}
                className={`absolute top-1 left-1 flex h-11 w-11 items-center justify-center rounded-md border text-base font-bold transition active:opacity-80 md:top-2 md:left-2 md:h-6 md:w-6 md:text-xs ${
                  isSelected
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-black'
                    : 'border-white/40 bg-black/65 text-white'
                }`}
              >
                {isSelected ? '✓' : ''}
              </button>
            )}

            {/* Botón de tres puntos (menú del libro) - visible en móvil, y en hover en escritorio */}
            {!selectionMode && onBookMenuOpen && (
              <button
                type="button"
                onPointerDown={(e) => {
                  // Evita que el long-press de la tarjeta interfiera con el toque del botón.
                  e.stopPropagation();
                }}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  clearLongPress();
                  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                  onBookMenuOpen(book, rect);
                }}
                aria-label={`Más opciones para ${book.title}`}
                className="absolute top-0.5 right-0.5 z-10 flex h-11 w-11 items-center justify-center rounded-md border border-white/40 bg-black/65 text-white opacity-100 transition hover:bg-black/80 active:bg-black/80 md:top-1.5 md:right-1.5 md:h-6 md:w-6 md:opacity-0 md:group-hover:opacity-100"
              >
                <SimpleIcon name="toc" className="h-4 w-4 md:h-3.5 md:w-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (consumeLongPress(book.id)) return;
                if (selectionMode) onToggleSelection(book.id);
                else onOpenBook(book);
              }}
              className="mt-1 min-h-11 line-clamp-2 w-full py-1.5 text-left text-[13px] leading-snug hover:text-[var(--accent)] active:text-[var(--accent)] md:min-h-0 md:py-0"
            >
              {book.title}
            </button>

            <div className="mt-1.5 flex items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-all duration-200"
                  style={{ width: `${book.completed ? 100 : pct}%` }}
                />
              </div>
              <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                {book.completed ? '100%' : `${pct}%`}
              </span>
            </div>
          </div>
        );
      })}
    </div>
    {visibleCount < books.length ? <div ref={sentinelRef} className="h-1 w-full" aria-hidden="true" /> : null}
    </>
  );
}