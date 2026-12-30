import {
  useEffect,
  useMemo,
  useRef,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import { BookCover } from '../BookCover';
import type { BookRecord } from '../types';
import { SimpleIcon } from './Icons';

const LONG_PRESS_MS = 500;

interface BookListProps {
  books: BookRecord[];
  covers: Record<string, string>;
  selectionMode?: boolean;
  selectedBookIds?: string[];
  onToggleSelection?: (bookId: string) => void;
  onEnableSelectionMode?: () => void;
  onOpenBook: (book: BookRecord) => void;
  onContextMenu: (e: MouseEvent, book: BookRecord) => void;
  onBookMenuOpen?: (book: BookRecord, rect: DOMRect) => void;
  ariaLabel?: string;
}

interface BookListItemProps {
  book: BookRecord;
  coverUrl?: string;
  selectionMode: boolean;
  selected: boolean;
  onToggleSelection?: (bookId: string) => void;
  onEnableSelectionMode?: () => void;
  onOpenBook: (book: BookRecord) => void;
  onContextMenu: (e: MouseEvent, book: BookRecord) => void;
  onBookMenuOpen?: (book: BookRecord, rect: DOMRect) => void;
}

function BookListItem({
  book,
  coverUrl,
  selectionMode,
  selected,
  onToggleSelection,
  onEnableSelectionMode,
  onOpenBook,
  onContextMenu,
  onBookMenuOpen,
}: BookListItemProps) {
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const longPressFiredRef = useRef(false);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
  };

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const consumeLongPress = () => {
    if (!longPressFiredRef.current) return false;
    longPressFiredRef.current = false;
    return true;
  };

  const handlePointerDown = (e: PointerEvent<HTMLLIElement>) => {
    if (selectionMode || e.pointerType === 'mouse') return;
    if (!onBookMenuOpen && (!onEnableSelectionMode || !onToggleSelection)) return;
    clearLongPress();
    longPressFiredRef.current = false;
    longPressStartRef.current = { x: e.clientX, y: e.clientY };
    const rect = e.currentTarget.getBoundingClientRect();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressFiredRef.current = true;
      if (onBookMenuOpen) {
        onBookMenuOpen(book, rect);
      } else {
        onEnableSelectionMode?.();
        onToggleSelection?.(book.id);
      }
    }, LONG_PRESS_MS);
  };

  const handlePointerMove = (e: PointerEvent<HTMLLIElement>) => {
    const start = longPressStartRef.current;
    if (!start) return;
    if (Math.abs(e.clientX - start.x) > 12 || Math.abs(e.clientY - start.y) > 12) {
      clearLongPress();
    }
  };

  const handlePointerEnd = () => {
    clearLongPress();
  };

  const handleOpenCell = (e: MouseEvent<HTMLButtonElement>) => {
    if (consumeLongPress()) return;
    if ((selectionMode || e.ctrlKey || e.metaKey) && onToggleSelection) {
      e.preventDefault();
      onEnableSelectionMode?.();
      onToggleSelection(book.id);
      return;
    }
    onOpenBook(book);
  };

  const pct = Math.max(0, Math.min(100, Math.round(book.progress ?? 0)));
  const shownPct = book.completed ? 100 : pct;
  const showSelectionControl = selectionMode || selected;
  const shelves = book.shelves ?? [];

  return (
    <li
      style={{ contentVisibility: 'auto', containIntrinsicSize: '72px 96px' }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onPointerLeave={handlePointerEnd}
      onContextMenu={(e) => {
        if (selectionMode && onToggleSelection) {
          e.preventDefault();
          onToggleSelection(book.id);
          return;
        }
        onContextMenu(e, book);
      }}
      className={`book-list-row group relative transition-colors ${
        selected
          ? 'bg-[color-mix(in_srgb,var(--accent)_12%,transparent)]'
          : 'hover:bg-[color-mix(in_srgb,var(--text-primary)_4%,transparent)]'
      }`}
    >
      <div className="flex items-center gap-2 px-2.5 py-2.5 sm:gap-3 sm:px-3.5 sm:py-3">
        {showSelectionControl && (
          <button
            type="button"
            onClick={() => onToggleSelection?.(book.id)}
            aria-label={`Seleccionar ${book.title}`}
            aria-pressed={selected}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border text-base font-bold transition active:opacity-80 md:h-8 md:w-8 md:text-xs ${
              selected
                ? 'border-[var(--accent)] bg-[var(--accent)] text-black'
                : 'border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-card)_80%,transparent)] text-[var(--text-muted)] hover:border-[var(--accent)]/60'
            }`}
          >
            {selected ? '✓' : ''}
          </button>
        )}

        <button
          type="button"
          onClick={handleOpenCell}
          className="flex min-w-0 flex-1 items-center gap-3 text-left outline-none"
        >
          <span className="book-list-cover relative block h-[4.5rem] w-12 shrink-0 overflow-hidden rounded-lg border border-[var(--border)] shadow-sm transition group-hover:border-[var(--accent)]/50 sm:h-20 sm:w-14">
            <BookCover
              bookHash={book.bookHash}
              title={book.title}
              author={book.author}
              coverUrl={coverUrl}
              className="h-full w-full"
              compact
            />
          </span>

          <span className="min-w-0 flex-1">
            <span className="flex items-start justify-between gap-2">
              <span className="book-list-title line-clamp-2 text-[13px] leading-snug font-semibold text-[var(--text-primary)] transition group-hover:text-[var(--accent)] sm:text-sm">
                {book.title}
              </span>
            </span>
            <span className="book-list-author mt-0.5 line-clamp-1 block text-[11px] text-[var(--text-muted)] sm:text-xs">
              {book.author?.trim() || 'Autor desconocido'}
            </span>
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
              {book.completed && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-500">
                  <SimpleIcon name="check" className="h-3 w-3" />
                  Completado
                </span>
              )}
              {book.favorite && (
                <span
                  className="inline-flex items-center gap-1 rounded-full bg-rose-500/10 px-2 py-0.5 font-medium text-rose-400"
                  title="Favorito"
                >
                  <SimpleIcon name="heart" className="h-3 w-3" />
                  Favorito
                </span>
              )}
              {shelves.slice(0, 2).map((shelf) => (
                <span
                  key={shelf}
                  className="max-w-28 truncate rounded-full border border-[var(--border)]/70 px-2 py-0.5 text-[var(--text-muted)]"
                >
                  {shelf}
                </span>
              ))}
              {shelves.length > 2 && (
                <span className="text-[var(--text-muted)]">+{shelves.length - 2}</span>
              )}
            </span>
          </span>

          <span className="flex w-12 shrink-0 flex-col items-end gap-1 sm:w-28">
            <span className="font-mono text-[10px] text-[var(--text-muted)] sm:text-[11px]">
              {book.completed ? '100%' : `${pct}%`}
            </span>
            <span
              className="book-list-progress h-1.5 w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--text-primary)_10%,transparent)]"
              aria-hidden="true"
            >
              <span
                className="book-list-progress-fill block h-full rounded-full bg-[var(--accent)] transition-all duration-200"
                style={{ width: `${shownPct}%` }}
              />
            </span>
          </span>
        </button>
      </div>
    </li>
  );
}

export function BookList({
  books,
  covers,
  selectionMode = false,
  selectedBookIds = [],
  onToggleSelection,
  onEnableSelectionMode,
  onOpenBook,
  onContextMenu,
  onBookMenuOpen,
  ariaLabel = 'Lista de libros',
}: BookListProps) {
  const selectedSet = useMemo(() => new Set(selectedBookIds), [selectedBookIds]);
  return (
    <ul
      aria-label={ariaLabel}
      className="book-list divide-y divide-[var(--border)]/60 overflow-hidden rounded-2xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-surface)_58%,transparent)] shadow-[0_20px_45px_-36px_rgba(0,0,0,0.75)]"
    >
      {books.map((book) => (
        <BookListItem
          key={book.id}
          book={book}
          coverUrl={covers[book.bookHash]}
          selectionMode={selectionMode}
          selected={selectedSet.has(book.id)}
          onToggleSelection={onToggleSelection}
          onEnableSelectionMode={onEnableSelectionMode}
          onOpenBook={onOpenBook}
          onContextMenu={onContextMenu}
          onBookMenuOpen={onBookMenuOpen}
        />
      ))}
    </ul>
  );
}
