import { Fragment, useRef, type MouseEvent, type PointerEvent } from 'react';
import logoUrl from '../assets/logo.png';
import { BookCover } from '../BookCover';
import type { BookRecord, LibraryViewMode } from '../types';
import { BookList } from './BookList';
import { SimpleIcon, type IconName } from './Icons';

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
    <div className="section-header mb-4 flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          className="section-header-bar h-5 w-1 shrink-0 rounded-full bg-[linear-gradient(180deg,var(--accent),color-mix(in_srgb,var(--accent)_25%,transparent))]"
          aria-hidden="true"
        />
        <h2 className="section-header-title text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] sm:text-[17px]">
          {title}
        </h2>
        {typeof count === 'number' && count > 0 && (
          <span className="section-header-count rounded-full border border-[var(--border)]/70 bg-[color-mix(in_srgb,var(--bg-card)_65%,transparent)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
            {count}
          </span>
        )}
      </div>
      <button
        type="button"
        onClick={onAction}
        className="section-header-action shrink-0 rounded-xl px-2.5 py-1.5 text-[13px] font-medium text-[var(--text-muted)] transition hover:bg-[color-mix(in_srgb,var(--accent)_10%,transparent)] hover:text-[var(--accent)]"
      >
        {actionLabel}
      </button>
    </div>
  );
}

function SectionEmpty({ icon, text }: { icon: IconName; text: string }) {
  return (
    <div className="home-empty-slot">
      <span className="home-empty-slot-icon" aria-hidden="true">
        <SimpleIcon name={icon} className="h-4 w-4" />
      </span>
      <p className="min-w-0">{text}</p>
    </div>
  );
}

const HOME_GRID_CLASS = 'grid grid-cols-2 gap-3 px-3 sm:gap-4 sm:px-0 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5';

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

  const bookButtonProps = (book: BookRecord) => ({
    type: 'button' as const,
    onClick: () => {
      if (consumeLongPress(book.id)) return;
      onOpenBook(book);
    },
    onContextMenu: (e: MouseEvent) => onContextMenu(e, book),
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => handlePointerDown(e, book),
    onPointerMove: handlePointerMove,
    onPointerUp: handlePointerUpOrCancel,
    onPointerCancel: handlePointerUpOrCancel,
    onPointerLeave: handlePointerUpOrCancel,
  });

  const renderBookCard = (book: BookRecord) => (
    <div className="group relative min-w-0">
      <button
        {...bookButtonProps(book)}
        className="book-card block w-full overflow-hidden rounded-2xl border border-[var(--border)]/80 bg-[var(--bg-card)] text-left shadow-[0_8px_24px_-18px_rgba(0,0,0,0.7)] transition duration-200 hover:-translate-y-1 hover:border-[color-mix(in_srgb,var(--accent)_45%,var(--border))] hover:shadow-[0_18px_36px_-20px_rgba(0,0,0,0.75)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
      >
        <BookCover
          bookHash={book.bookHash}
          title={book.title}
          author={book.author}
          coverUrl={covers[book.bookHash]}
        />
      </button>
      <div className="book-card-meta mt-2 min-w-0 px-0.5">
        <div className="book-card-title line-clamp-2 text-[13px] font-medium leading-snug text-[var(--text-primary)]">
          {book.title}
        </div>
        <div className="book-card-author mt-0.5 line-clamp-1 text-[11px] text-[var(--text-muted)]">
          {book.author?.trim() || 'Autor desconocido'}
        </div>
      </div>
    </div>
  );

  const isEmptyLibrary =
    recentBooks.length === 0 && favoriteBooks.length === 0 && recentlyAddedBooks.length === 0;

  if (isEmptyLibrary && onImportClick) {
    return (
      <main className="p-4 pb-28 sm:p-6 md:pb-8">
        <section className="home-empty-hero mx-auto flex max-w-2xl flex-col items-center rounded-3xl border border-[var(--border)]/70 bg-[linear-gradient(180deg,color-mix(in_srgb,var(--bg-surface)_88%,white_4%),color-mix(in_srgb,var(--bg-surface)_72%,transparent))] px-6 py-10 text-center shadow-[0_24px_60px_-34px_rgba(0,0,0,0.75)] sm:px-10 sm:py-14">
          <div className="home-empty-hero-logo mb-5 rounded-3xl border border-[var(--border)]/70 bg-[var(--bg-card)] p-2 shadow-lg shadow-black/10">
            <img
              src={logoUrl}
              alt="CRReader"
              className="h-20 w-20 rounded-2xl object-cover sm:h-24 sm:w-24"
            />
          </div>
          <p className="home-empty-hero-eyebrow text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--accent)]">
            Tu biblioteca
          </p>
          <h1 className="mt-3 text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-3xl">
            Empieza tu colección
          </h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-[var(--text-muted)] sm:text-[15px]">
            Importa tus primeros EPUBs para empezar a leer. Tus libros, progreso y notas se guardan
            localmente en este dispositivo.
          </p>
          <button
            type="button"
            onClick={onImportClick}
            className="home-empty-hero-btn mt-7 inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-black shadow-[0_10px_24px_-12px_color-mix(in_srgb,var(--accent)_70%,transparent)] transition hover:brightness-105 active:scale-[0.98]"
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
        emptyIcon: 'books' as const,
        count: recentBooks.length,
      },
      {
        title: 'Favoritos',
        actionLabel: 'Ver todos',
        onAction: onOpenFavorites,
        books: favoriteBooks.slice(0, 5),
        emptyText: 'Marca libros como favoritos para verlos aquí.',
        emptyIcon: 'heart' as const,
        count: favoriteBooks.length,
      },
      ...(recentlyAddedBooks.length > 0
        ? [
            {
              title: 'Agregados recientemente',
              actionLabel: 'Ver biblioteca',
              onAction: onOpenLibrary,
              books: recentlyAddedBooks.slice(0, 5),
              emptyText: 'Los libros que importes aparecerán aquí.',
              emptyIcon: 'books' as const,
              count: recentlyAddedBooks.length,
            },
          ]
        : []),
    ];

    return (
      <main className="home-view mx-auto w-full max-w-6xl space-y-9 p-4 pb-28 sm:p-6 md:space-y-11 md:pb-8">
        {sections.map((section) => (
          <section key={section.title}>
            <SectionHeader
              title={section.title}
              actionLabel={section.actionLabel}
              onAction={section.onAction}
              count={section.count}
            />
            {section.books.length === 0 ? (
              <SectionEmpty icon={section.emptyIcon} text={section.emptyText} />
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

  const featured = recentBooks[0];
  const featuredProgress = featured
    ? Math.max(0, Math.min(100, Math.round(featured.progress ?? 0)))
    : 0;
  const moreRecent = recentBooks.slice(1, 5);

  return (
    <main className="home-view mx-auto w-full max-w-7xl space-y-9 p-4 pb-28 sm:p-6 md:space-y-12 md:pb-8">
      <section>
        <SectionHeader
          title="Lecturas recientes"
          actionLabel="Ver biblioteca"
          onAction={onOpenLibrary}
          count={recentBooks.length}
        />
        {featured ? (
          <div className="home-featured">
            <button {...bookButtonProps(featured)} className="home-continue">
              <span className="home-continue-cover">
                <BookCover
                  bookHash={featured.bookHash}
                  title={featured.title}
                  author={featured.author}
                  coverUrl={covers[featured.bookHash]}
                  className="aspect-[2/3] h-full w-full"
                />
              </span>
              <span className="home-continue-body">
                <span className="home-continue-eyebrow">
                  {featured.completed ? 'Lectura completada' : 'Continuar leyendo'}
                </span>
                <span className="home-continue-title">{featured.title}</span>
                <span className="home-continue-author">
                  {featured.author?.trim() || 'Autor desconocido'}
                </span>
                <span className="home-continue-progress">
                  <span className="home-continue-track">
                    <span style={{ width: `${featuredProgress}%` }} />
                  </span>
                  <span className="home-continue-pct">{featuredProgress}%</span>
                </span>
                <span className="home-continue-footer">
                  <span className="home-continue-meta">
                    {featured.completed ? 'Lo terminaste' : 'Tu progreso está guardado'}
                  </span>
                  <span className="home-continue-cta">
                    Abrir libro
                    <SimpleIcon name="chevron" className="h-3.5 w-3.5" />
                  </span>
                </span>
              </span>
            </button>
            {moreRecent.length > 0 ? (
              <div className="home-recent-grid grid grid-cols-2 gap-3 px-3 sm:gap-4 sm:px-0 md:grid-cols-4">
                {moreRecent.map((book) => (
                  <Fragment key={book.id}>{renderBookCard(book)}</Fragment>
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <SectionEmpty icon="books" text="Aún no has abierto ningún libro." />
        )}
      </section>

      <section>
        <SectionHeader
          title="Favoritos"
          actionLabel="Ver todos"
          onAction={onOpenFavorites}
          count={favoriteBooks.length}
        />
        {favoriteBooks.length === 0 ? (
          <SectionEmpty icon="heart" text="Marca libros como favoritos para verlos aquí." />
        ) : (
          <div className={HOME_GRID_CLASS}>
            {favoriteBooks.slice(0, 5).map((book) => (
              <Fragment key={book.id}>{renderBookCard(book)}</Fragment>
            ))}
          </div>
        )}
      </section>

      {recentlyAddedBooks.length > 0 ? (
        <section>
          <SectionHeader
            title="Agregados recientemente"
            actionLabel="Ver biblioteca"
            onAction={onOpenLibrary}
            count={recentlyAddedBooks.length}
          />
          <div className={HOME_GRID_CLASS}>
            {recentlyAddedBooks.slice(0, 5).map((book) => (
              <Fragment key={book.id}>{renderBookCard(book)}</Fragment>
            ))}
          </div>
        </section>
      ) : null}
    </main>
  );
}
