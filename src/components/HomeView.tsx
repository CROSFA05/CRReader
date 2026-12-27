import { Fragment, useRef, type MouseEvent, type PointerEvent } from 'react';
import logoUrl from '../assets/logo.png';
import { BookCover } from '../BookCover';
import type { BookRecord, LibraryViewMode } from '../types';
import { BookList } from './BookList';

interface HomeViewProps {
  recentBooks: BookRecord[];
  favoriteBooks: BookRecord[];
  recentlyAddedBooks: BookRecord[];
  covers: Record<string, string>;
  viewMode: LibraryViewMode;
  onOpenBook: (book: BookRecord) => void;
  onContextMenu: (e: MouseEvent, book: BookRecord) => void;
  onLongPressBook?: (book: BookRecord, rect: DOMRect) => void;
  onImportClick?: () => void;
  onOpenLibrary: () => void;
  onOpenFavorites: () => void;
}

const LONG_PRESS_MS = 500;

function SectionHeader({
  title,
  actionLabel,
  onAction,
  count,
}: {
  title: string;
  actionLabel: string;
  onAction: () => void;
  count?: number;
}) {
  return (
    <div className="mb-4 flex items-end justify-between gap-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2.5">
          <span className="mt-0.5 h-5 w-1 shrink-0 rounded-full bg-[linear-gradient(180deg,var(--accent),color-mix(in_srgb,var(--accent)_25%,transparent))]" aria-hidden="true" />
          <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] sm:text-[17px]">
            {title}
          </h2>
          {typeof count === 'number' && count > 0 && (
            <span className="rounded-full border border-[var(--border)]/70 bg-[color-mix(in_srgb,var(--bg-card)_65%,transparent)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
              {count}
            </span>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={onAction}
        className="shrink-0 rounded-xl px-2.5 py-1.5 text-[13px] font-medium text-[var(--text-muted)] transition hover:bg-[color-mix(in_srgb,var(--accent)_10%,transparent)] hover:text-[var(--accent)]"
      >
        {actionLabel}
      </button>
    </div>
  );
}

function EmptySlots({ count, className, mobileClassName }: { count: number; className: string; mobileClassName?: string }) {
  return (
    <>
      <div className={className}>
        {Array.from({ length: count }).map((_, i) => (
          <div
            key={i}
            aria-hidden="true"
            className="aspect-[2/3] w-full rounded-2xl border border-dashed border-[var(--border)]/55 bg-[color-mix(in_srgb,var(--bg-card)_35%,transparent)]"
          />
        ))}
      </div>
      {mobileClassName ? (
        <div className={mobileClassName}>
          {Array.from({ length: Math.max(count, 4) }).map((_, i) => (
            <div
              key={`m-${i}`}
              aria-hidden="true"
              className="aspect-[2/3] w-[calc(50%-0.375rem)] shrink-0 snap-start rounded-2xl border border-dashed border-[var(--border)]/55 bg-[color-mix(in_srgb,var(--bg-card)_35%,transparent)]"
            />
          ))}
        </div>
      ) : null}
    </>
  );
}

export function HomeView({
  recentBooks,
  favoriteBooks,
  recentlyAddedBooks,
  covers,
  viewMode,
  onOpenBook,
  onContextMenu,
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
    <div className="group relative min-w-0">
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
        className="block w-full overflow-hidden rounded-2xl border border-[var(--border)]/80 bg-[var(--bg-card)] text-left shadow-[0_8px_24px_-18px_rgba(0,0,0,0.7)] transition duration-200 hover:-translate-y-1 hover:border-[color-mix(in_srgb,var(--accent)_45%,var(--border))] hover:shadow-[0_18px_36px_-20px_rgba(0,0,0,0.75)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
      >
        <BookCover
          bookHash={book.bookHash}
          title={book.title}
          author={book.author}
          coverUrl={covers[book.bookHash]}
          className={coverClassName}
        />
      </button>
      <div className="mt-2 min-w-0 px-0.5">
        <div className="line-clamp-2 text-[13px] font-medium leading-snug text-[var(--text-primary)]">{book.title}</div>
        <div className="mt-0.5 line-clamp-1 text-[11px] text-[var(--text-muted)]">{book.author?.trim() || 'Autor desconocido'}</div>
      </div>
    </div>
  );

  const isEmptyLibrary =
    recentBooks.length === 0 && favoriteBooks.length === 0 && recentlyAddedBooks.length === 0;

  if (isEmptyLibrary && onImportClick) {
    return (
      <main className="p-4 pb-28 sm:p-6 md:pb-8">
        <section className="mx-auto flex max-w-2xl flex-col items-center rounded-3xl border border-[var(--border)]/70 bg-[linear-gradient(180deg,color-mix(in_srgb,var(--bg-surface)_88%,white_4%),color-mix(in_srgb,var(--bg-surface)_72%,transparent))] px-6 py-10 text-center shadow-[0_24px_60px_-34px_rgba(0,0,0,0.75)] sm:px-10 sm:py-14">
          <div className="mb-5 rounded-3xl border border-[var(--border)]/70 bg-[var(--bg-card)] p-2 shadow-lg shadow-black/10">
            <img
              src={logoUrl}
              alt="CRReader"
              className="h-20 w-20 rounded-2xl object-cover sm:h-24 sm:w-24"
            />
          </div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--accent)]">Tu biblioteca</p>
          <h1 className="mt-3 text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-3xl">
            Empieza tu colección
          </h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-[var(--text-muted)] sm:text-[15px]">
            Importa tus primeros EPUBs para empezar a leer. Tus libros, progreso y notas se guardan localmente en este dispositivo.
          </p>
          <button
            type="button"
            onClick={onImportClick}
            className="mt-7 inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-black shadow-[0_10px_24px_-12px_color-mix(in_srgb,var(--accent)_70%,transparent)] transition hover:brightness-105 active:scale-[0.98]"
          >
            Importar EPUBs
          </button>
        </section>
      </main>
    );
  }

  if (viewMode === 'list') {
    const sections = [
      {
        title: 'Lecturas recientes',
        actionLabel: 'Ver biblioteca',
        onAction: onOpenLibrary,
        books: recentBooks.slice(0, 5),
        emptyText: 'Aún no has abierto ningún libro.',
        count: recentBooks.length,
      },
      {
        title: 'Favoritos',
        actionLabel: 'Ver todos',
        onAction: onOpenFavorites,
        books: favoriteBooks.slice(0, 5),
        emptyText: 'Marca libros como favoritos para verlos aquí.',
        count: favoriteBooks.length,
      },
      {
        title: 'Agregados recientemente',
        actionLabel: 'Ver biblioteca',
        onAction: onOpenLibrary,
        books: recentlyAddedBooks.slice(0, 5),
        emptyText: 'Los libros que importes aparecerán aquí.',
        count: recentlyAddedBooks.length,
      },
    ];

    return (
      <main className="mx-auto w-full max-w-6xl space-y-8 p-4 pb-28 sm:p-6 md:space-y-10 md:pb-8">
        {sections.map((section) => (
          <section key={section.title}>
            <SectionHeader title={section.title} actionLabel={section.actionLabel} onAction={section.onAction} count={section.count} />
            {section.books.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border)]/60 bg-[color-mix(in_srgb,var(--bg-surface)_42%,transparent)] px-6 py-8 text-center text-sm text-[var(--text-muted)]">
                {section.emptyText}
              </div>
            ) : (
              <BookList
                books={section.books}
                covers={covers}
                onOpenBook={onOpenBook}
                onContextMenu={onContextMenu}
                onBookMenuOpen={onLongPressBook}
                ariaLabel={section.title}
              />
            )}
          </section>
        ))}
      </main>
    );
  }

  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-8 p-4 pb-28 sm:p-6 md:pb-8 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] xl:gap-10">
      <section>
        <SectionHeader title="Lecturas recientes" actionLabel="Ver biblioteca" onAction={onOpenLibrary} count={recentBooks.length} />
        {recentBooks.length === 0 ? (
          <>
            <div className="hidden grid-cols-[1.25fr_1fr] gap-3 md:grid">
              <div
                aria-hidden="true"
                className="aspect-[2/3] min-h-[320px] rounded-2xl border border-dashed border-[var(--border)]/55 bg-[color-mix(in_srgb,var(--bg-card)_35%,transparent)]"
              />
              <div className="grid grid-cols-2 gap-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    aria-hidden="true"
                    className="aspect-[2/3] rounded-2xl border border-dashed border-[var(--border)]/55 bg-[color-mix(in_srgb,var(--bg-card)_35%,transparent)]"
                  />
                ))}
              </div>
            </div>
            <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 md:hidden">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={`slot-${i}`}
                  aria-hidden="true"
                  className="aspect-[2/3] w-[calc(50%-0.375rem)] shrink-0 snap-start rounded-2xl border border-dashed border-[var(--border)]/55 bg-[color-mix(in_srgb,var(--bg-card)_35%,transparent)]"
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
                        className="aspect-[2/3] rounded-2xl border border-dashed border-[var(--border)]/55 bg-[color-mix(in_srgb,var(--bg-card)_35%,transparent)]"
                      />
                    );
                  }
                  return <Fragment key={b.id}>{renderBookCard(b)}</Fragment>;
                })}
              </div>
            </div>
            <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 md:hidden">
              {recentBooks.slice(0, 10).map((b) => (
                <div key={b.id} className="w-[calc(50%-0.375rem)] shrink-0 snap-start">
                  {renderBookCard(b)}
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="space-y-8">
        <div>
          <SectionHeader title="Favoritos" actionLabel="Ver todos" onAction={onOpenFavorites} count={favoriteBooks.length} />
          {favoriteBooks.length === 0 ? (
            <EmptySlots
              count={3}
              className="hidden grid-cols-3 gap-3 md:grid"
              mobileClassName="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 md:hidden"
            />
          ) : (
            <>
              <div className="hidden grid-cols-3 gap-3 md:grid">
                {favoriteBooks.slice(0, 3).map((b) => (
                  <Fragment key={b.id}>{renderBookCard(b)}</Fragment>
                ))}
              </div>
              <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 md:hidden">
                {favoriteBooks.slice(0, 10).map((b) => (
                  <div key={b.id} className="w-[calc(50%-0.375rem)] shrink-0 snap-start">
                    {renderBookCard(b)}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
        <div>
          <SectionHeader title="Agregados recientemente" actionLabel="Ver biblioteca" onAction={onOpenLibrary} count={recentlyAddedBooks.length} />
          {recentlyAddedBooks.length === 0 ? (
            <EmptySlots
              count={3}
              className="hidden grid-cols-3 gap-3 md:grid"
              mobileClassName="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 md:hidden"
            />
          ) : (
            <>
              <div className="hidden grid-cols-3 gap-3 md:grid">
                {recentlyAddedBooks.slice(0, 3).map((b) => (
                  <Fragment key={b.id}>{renderBookCard(b)}</Fragment>
                ))}
              </div>
              <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 md:hidden">
                {recentlyAddedBooks.slice(0, 10).map((b) => (
                  <div key={b.id} className="w-[calc(50%-0.375rem)] shrink-0 snap-start">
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
