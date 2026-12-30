import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { BookCover } from '../BookCover';
import { COVER_GRID_CLASS, type CoverSize } from '../constants/appConfig';
import type { BookRecord, LibraryViewMode } from '../types';
import { BookList } from './BookList';

interface BookGridProps {
  books: BookRecord[];
  covers: Record<string, string>;
  coverSize: CoverSize;
  viewMode: LibraryViewMode;
  selectionMode: boolean;
  selectedBookIds: string[];
  onToggleSelection: (bookId: string) => void;
  onEnableSelectionMode: () => void;
  onOpenBook: (book: BookRecord) => void;
  onContextMenu: (e: MouseEvent, book: BookRecord) => void;
  onBookMenuOpen?: (book: BookRecord, rect: DOMRect) => void;
}

const LONG_PRESS_MS = 500;
const BATCH_SIZE = 24;

export function BookGrid({
  books,
  covers,
  coverSize,
  viewMode,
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
  const listKey = `${viewMode}:${coverSize}:${books.length}`;
  const [pagination, setPagination] = useState({ key: listKey, count: BATCH_SIZE });
  const visibleCount = pagination.key === listKey ? pagination.count : BATCH_SIZE;

  useEffect(() => {
    if (visibleCount >= books.length) return;
    const el = sentinelRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setPagination((prev) => ({
            key: listKey,
            count: Math.min(books.length, (prev.key === listKey ? prev.count : BATCH_SIZE) + BATCH_SIZE),
          }));
        }
      },
      { rootMargin: '400px 0px' }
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
    longPressFiredRef.current = null;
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
  const selectedSet = useMemo(() => new Set(selectedBookIds), [selectedBookIds]);

  if (viewMode === 'list') {
    return (
      <>
        <BookList
          books={visibleBooks}
          covers={covers}
          selectionMode={selectionMode}
          selectedBookIds={selectedBookIds}
          onToggleSelection={onToggleSelection}
          onEnableSelectionMode={onEnableSelectionMode}
          onOpenBook={onOpenBook}
          onContextMenu={onContextMenu}
          onBookMenuOpen={onBookMenuOpen}
          ariaLabel="Libros en formato lista"
        />
        {visibleCount < books.length ? (
          <div ref={sentinelRef} className="h-1 w-full" aria-hidden="true" />
        ) : null}
      </>
    );
  }

  return (
    <>
      <div className={`grid ${COVER_GRID_CLASS[coverSize]}`}>
        {visibleBooks.map((book) => {
          const isSelected = selectedSet.has(book.id);
          const pct = Math.max(0, Math.min(100, Math.round(book.progress ?? 0)));
          return (
            <div
              key={book.id}
              style={{ contentVisibility: 'auto', containIntrinsicSize: '220px 340px' }}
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
              className={`group relative rounded-2xl transition ${
                isSelected ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--bg-app)]' : ''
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
                className="book-card block w-full overflow-hidden rounded-2xl border border-[var(--border)]/80 bg-[var(--bg-card)] shadow-[0_8px_24px_-18px_rgba(0,0,0,0.7)] transition duration-200 group-hover:-translate-y-1 group-hover:border-[color-mix(in_srgb,var(--accent)_45%,var(--border))] group-hover:shadow-[0_18px_36px_-20px_rgba(0,0,0,0.75)]"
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
                  className={`absolute top-1 left-1 flex h-11 w-11 items-center justify-center rounded-lg border text-base font-bold transition active:opacity-80 md:top-2 md:left-2 md:h-6 md:w-6 md:text-xs ${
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
                className="book-card-meta mt-1.5 min-h-11 w-full px-0.5 py-1.5 text-left transition hover:text-[var(--accent)] active:text-[var(--accent)] md:min-h-0 md:py-0"
              >
                <span className="book-card-title line-clamp-2 text-[13px] leading-snug">
                  {book.title}
                </span>
                <span className="book-card-author mt-0.5 line-clamp-1 block text-[11px] text-[var(--text-muted)]">
                  {book.author?.trim() || 'Autor desconocido'}
                </span>
              </button>

              <div className="book-card-progress mt-1 flex items-center gap-2 px-0.5">
                <div className="book-card-progress-track h-1.5 flex-1 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--text-primary)_10%,transparent)]">
                  <div
                    className="book-card-progress-fill h-full rounded-full bg-[var(--accent)] transition-all duration-200"
                    style={{ width: `${book.completed ? 100 : pct}%` }}
                  />
                </div>
                <span className="book-card-progress-pct shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                  {book.completed ? '100%' : `${pct}%`}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      {visibleCount < books.length ? (
        <div ref={sentinelRef} className="h-1 w-full" aria-hidden="true" />
      ) : null}
    </>
  );
}
