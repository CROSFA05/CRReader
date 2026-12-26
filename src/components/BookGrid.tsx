import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { BookCover } from '../BookCover';
import { COVER_GRID_CLASS, type CoverSize } from '../constants/appConfig';
import type { BookRecord } from '../types';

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
  const listKey = `${coverSize}:${books.length}`;
  const [pagination, setPagination] = useState({ key: listKey, count: 60 });
  const visibleCount = pagination.key === listKey ? pagination.count : 60;

  useEffect(() => {
    if (visibleCount >= books.length) return;
    const el = sentinelRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setPagination((prev) => ({
            key: listKey,
            count: Math.min(books.length, (prev.key === listKey ? prev.count : 60) + 60),
          }));
        }
      },
      { rootMargin: '600px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [visibleCount, books.length, listKey]);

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
    if (e.pointerType === 'mouse') return;
    clearLongPress();
    longPressStartRef.current = { x: e.clientX, y: e.clientY };
    const rect = e.currentTarget.getBoundingClientRect();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressFiredRef.current = book.id;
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



            <button
              type="button"
              onClick={() => {
                if (consumeLongPress(book.id)) return;
                if (selectionMode) onToggleSelection(book.id);
                else onOpenBook(book);
              }}
              className="mt-1 min-h-11 w-full py-1.5 text-left hover:text-[var(--accent)] active:text-[var(--accent)] md:min-h-0 md:py-0"
            >
              <span className="line-clamp-2 text-[13px] leading-snug">{book.title}</span>
              <span className="mt-0.5 line-clamp-1 block text-[11px] text-[var(--text-muted)]">
                {book.author?.trim() || 'Autor desconocido'}
              </span>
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