import { useRef, type MouseEvent, type PointerEvent } from 'react';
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

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>, book: BookRecord) => {
    if (selectionMode) return;
    if (e.pointerType === 'mouse') return; // en escritorio, el long-press no aplica
    clearLongPress();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      onEnableSelectionMode();
      onToggleSelection(book.id);
    }, LONG_PRESS_MS);
  };

  const handlePointerUpOrCancel = () => {
    clearLongPress();
  };

  return (
    <div className={`grid ${COVER_GRID_CLASS[coverSize]}`}>
      {books.map((book) => {
        const isSelected = selectedBookIds.includes(book.id);
        const pct = Math.max(0, Math.min(100, Math.round(book.progress ?? 0)));
        return (
          <div
            key={book.id}
            onPointerDown={(e) => handlePointerDown(e, book)}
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
                className={`absolute top-2 left-2 flex h-6 w-6 items-center justify-center rounded-md border text-xs font-bold transition ${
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
                onClick={(e) => {
                  e.stopPropagation();
                  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                  onBookMenuOpen(book, rect);
                }}
                aria-label={`Más opciones para ${book.title}`}
                className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-md border border-white/40 bg-black/65 text-white opacity-100 transition hover:bg-black/80 md:opacity-0 md:group-hover:opacity-100"
              >
                <SimpleIcon name="toc" className="h-3.5 w-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => (selectionMode ? onToggleSelection(book.id) : onOpenBook(book))}
              className="mt-2 line-clamp-2 w-full text-left text-[13px] leading-snug hover:text-[var(--accent)]"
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
  );
}