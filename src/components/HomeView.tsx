import { Fragment, useRef, type MouseEvent, type PointerEvent } from 'react';
import logoUrl from '../assets/logo.png';
import { BookCover } from '../BookCover';
import type { BookRecord } from '../types';
import { SimpleIcon } from './Icons';

interface HomeViewProps {
  recentBooks: BookRecord[];
  favoriteBooks: BookRecord[];
  recentlyAddedBooks: BookRecord[];
  covers: Record<string, string>;
  onOpenBook: (book: BookRecord) => void;
  onContextMenu: (e: MouseEvent, book: BookRecord) => void;
  onBookMenuOpen?: (book: BookRecord, rect: DOMRect) => void;
  onLongPressBook?: (book: BookRecord, rect: DOMRect) => void;
  onImportClick?: () => void;
  onOpenLibrary: () => void;
  onOpenFavorites: () => void;
}

const LONG_PRESS_MS = 500;

export function HomeView({
  recentBooks,
  favoriteBooks,
  recentlyAddedBooks,
  covers,
  onOpenBook,
  onContextMenu,
  onBookMenuOpen,
  onLongPressBook,
  onImportClick,
  onOpenLibrary,
  onOpenFavorites,
}: HomeViewProps) {
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const longPressFiredRef = useRef<string | null>(null);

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

  const handlePointerDown = (e: PointerEvent<HTMLButtonElement>, book: BookRecord) => {
    if (e.pointerType === 'mouse') return;
    if (!onLongPressBook) return;
    clearLongPress();
    longPressStartRef.current = { x: e.clientX, y: e.clientY };
    const rect = e.currentTarget.getBoundingClientRect();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressFiredRef.current = book.id;
      onLongPressBook(book, rect);
    }, LONG_PRESS_MS);
  };

  const handlePointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    const start = longPressStartRef.current;
    if (!start) return;
    if (Math.abs(e.clientX - start.x) > 12 || Math.abs(e.clientY - start.y) > 12) {
      clearLongPress();
    }
  };

  const handlePointerUpOrCancel = () => {
    clearLongPress();
  };

  const renderBookCard = (book: BookRecord, coverClassName?: string) => (
    <div className="group relative">
      <button
        type="button"
        onClick={() => {
          if (consumeLongPress(book.id)) return;
          onOpenBook(book);
        }}
        onContextMenu={(e) => onContextMenu(e, book)}
        onPointerDown={(e) => handlePointerDown(e, book)}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onPointerLeave={handlePointerUpOrCancel}
        className="block w-full overflow-hidden border border-[var(--border)] text-left transition hover:border-[var(--accent)]/70"
      >
        <BookCover
          bookHash={book.bookHash}
          title={book.title}
          author={book.author}
          coverUrl={covers[book.bookHash]}
          className={coverClassName}
        />
      </button>
      {onBookMenuOpen && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
            onBookMenuOpen(book, rect);
          }}
          aria-label={`Más opciones para ${book.title}`}
          className="absolute top-0.5 right-0.5 flex h-11 w-11 items-center justify-center rounded-md border border-white/40 bg-black/65 text-white opacity-100 transition hover:bg-black/80 active:bg-black/80 md:top-1.5 md:right-1.5 md:h-6 md:w-6 md:opacity-0 md:group-hover:opacity-100"
        >
          <SimpleIcon name="toc" className="h-4 w-4 md:h-3.5 md:w-3.5" />
        </button>
      )}
    </div>
  );

  const isEmptyLibrary =
    recentBooks.length === 0 && favoriteBooks.length === 0 && recentlyAddedBooks.length === 0;

  if (isEmptyLibrary && onImportClick) {
    return (
      <main className="p-5 pb-28 md:pb-5">
        <section className="rounded-xl border border-dashed border-[var(--border)] p-6 text-center">
          <img
            src={logoUrl}
            alt="CRReader"
            className="mx-auto mb-3 h-20 w-20 rounded-2xl object-cover shadow-lg"
          />
          <p className="text-base font-medium">Tu biblioteca está vacía</p>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Importa tus primeros EPUBs para empezar a leer. Todo se guarda localmente en este
            dispositivo.
          </p>
          <button
            type="button"
            onClick={onImportClick}
            className="mt-4 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-black"
          >
            Importar EPUBs
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="grid grid-cols-1 gap-6 p-5 pb-28 md:pb-5 lg:grid-cols-[1.08fr_1fr]">
      <section>
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-[15px] font-medium text-[var(--text-muted)]">Lecturas recientes</h2>
          <button
            type="button"
            onClick={onOpenLibrary}
            className="text-sm text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            Biblioteca abierta ›
          </button>
        </div>
        {recentBooks.length === 0 ? (
          <>
            <div className="hidden grid-cols-[1.25fr_1fr] gap-3 md:grid">
              <div
                aria-hidden="true"
                className="aspect-[2/3] min-h-[320px] rounded-md border border-dashed border-[var(--border)]/60 bg-white/[0.02]"
              />
              <div className="grid grid-cols-2 gap-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    aria-hidden="true"
                    className="aspect-[2/3] rounded-md border border-dashed border-[var(--border)]/60 bg-white/[0.02]"
                  />
                ))}
              </div>
            </div>
            <div className="no-scrollbar -mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-1 md:hidden">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={`slot-${i}`}
                  aria-hidden="true"
                  className="aspect-[2/3] w-[calc(50%-0.375rem)] shrink-0 snap-start rounded-md border border-dashed border-[var(--border)]/60 bg-white/[0.02]"
                />
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="hidden grid-cols-[1.25fr_1fr] gap-3 md:grid">
              <div className="relative">
                {renderBookCard(recentBooks[0]!, "h-full min-h-[320px] w-full")}
              </div>
              <div className="grid grid-cols-2 gap-3">
                {Array.from({ length: 4 }).map((_, i) => {
                  const b = recentBooks[i + 1];
                  if (!b) {
                    return (
                      <div
                        key={`recent-slot-${i}`}
                        aria-hidden="true"
                        className="aspect-[2/3] rounded-md border border-dashed border-[var(--border)]/60 bg-white/[0.02]"
                      />
                    );
                  }
                  return <Fragment key={b.id}>{renderBookCard(b)}</Fragment>;
                })}
              </div>
            </div>
            <div className="no-scrollbar -mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-1 md:hidden">
              {recentBooks.slice(0, 10).map((b) => (
                <div key={b.id} className="w-[calc(50%-0.375rem)] shrink-0 snap-start">
                  {renderBookCard(b)}
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="space-y-5">
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-[15px] font-medium text-[var(--text-muted)]">Libros favoritos</h2>
            <button
              type="button"
              onClick={onOpenFavorites}
              className="text-sm text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              Ver más ›
            </button>
          </div>
          {favoriteBooks.length === 0 ? (
            <>
              <div className="hidden grid-cols-3 gap-2.5 md:grid">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div
                    key={`fav-slot-${i}`}
                    aria-hidden="true"
                    className="aspect-[2/3] w-full rounded-md border border-dashed border-[var(--border)]/60 bg-white/[0.02]"
                  />
                ))}
              </div>
              <div className="no-scrollbar -mx-5 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-5 pb-1 md:hidden">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={`fav-slot-m-${i}`}
                    aria-hidden="true"
                    className="aspect-[2/3] w-[calc(50%-0.3125rem)] shrink-0 snap-start rounded-md border border-dashed border-[var(--border)]/60 bg-white/[0.02]"
                  />
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="hidden grid-cols-3 gap-2.5 md:grid">
                {favoriteBooks.slice(0, 3).map((b) => (
                  <Fragment key={b.id}>{renderBookCard(b)}</Fragment>
                ))}
              </div>
              <div className="no-scrollbar -mx-5 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-5 pb-1 md:hidden">
                {favoriteBooks.slice(0, 10).map((b) => (
                  <div key={b.id} className="w-[calc(50%-0.3125rem)] shrink-0 snap-start">
                    {renderBookCard(b)}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-[15px] font-medium text-[var(--text-muted)]">
              Libros agregados recientemente
            </h2>
            <button
              type="button"
              onClick={onOpenLibrary}
              className="text-sm text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              Ver más ›
            </button>
          </div>
          {recentlyAddedBooks.length === 0 ? (
            <>
              <div className="hidden grid-cols-3 gap-2.5 md:grid">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div
                    key={`added-slot-${i}`}
                    aria-hidden="true"
                    className="aspect-[2/3] w-full rounded-md border border-dashed border-[var(--border)]/60 bg-white/[0.02]"
                  />
                ))}
              </div>
              <div className="no-scrollbar -mx-5 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-5 pb-1 md:hidden">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={`added-slot-m-${i}`}
                    aria-hidden="true"
                    className="aspect-[2/3] w-[calc(50%-0.3125rem)] shrink-0 snap-start rounded-md border border-dashed border-[var(--border)]/60 bg-white/[0.02]"
                  />
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="hidden grid-cols-3 gap-2.5 md:grid">
                {recentlyAddedBooks.slice(0, 3).map((b) => (
                  <Fragment key={b.id}>{renderBookCard(b)}</Fragment>
                ))}
              </div>
              <div className="no-scrollbar -mx-5 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-5 pb-1 md:hidden">
                {recentlyAddedBooks.slice(0, 10).map((b) => (
                  <div key={b.id} className="w-[calc(50%-0.3125rem)] shrink-0 snap-start">
                    {renderBookCard(b)}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </section>
    </main>
  );
}