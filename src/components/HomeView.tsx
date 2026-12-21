import type { MouseEvent } from 'react';
import { BookCover } from '../BookCover';
import type { BookRecord } from '../types';

interface HomeViewProps {
  recentBooks: BookRecord[];
  favoriteBooks: BookRecord[];
  recentlyAddedBooks: BookRecord[];
  covers: Record<string, string>;
  onOpenBook: (book: BookRecord) => void;
  onContextMenu: (e: MouseEvent, book: BookRecord) => void;
  onOpenLibrary: () => void;
  onOpenFavorites: () => void;
}

export function HomeView({
  recentBooks,
  favoriteBooks,
  recentlyAddedBooks,
  covers,
  onOpenBook,
  onContextMenu,
  onOpenLibrary,
  onOpenFavorites,
}: HomeViewProps) {
  return (
    <main className="grid grid-cols-1 gap-6 p-5 lg:grid-cols-[1.08fr_1fr]">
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
          <div className="grid grid-cols-[1.25fr_1fr] gap-3">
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
        ) : (
          <div className="grid grid-cols-[1.25fr_1fr] gap-3">
            <button
              type="button"
              onClick={() => onOpenBook(recentBooks[0]!)}
              onContextMenu={(e) => onContextMenu(e, recentBooks[0]!)}
              className="overflow-hidden border border-[var(--border)] text-left"
            >
              <BookCover
                bookHash={recentBooks[0]!.bookHash}
                title={recentBooks[0]!.title}
                author={recentBooks[0]!.author}
                coverUrl={covers[recentBooks[0]!.bookHash]}
                className="h-full min-h-[320px] w-full"
              />
            </button>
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
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onOpenBook(b)}
                    onContextMenu={(e) => onContextMenu(e, b)}
                    className="overflow-hidden border border-[var(--border)]"
                  >
                    <BookCover
                      bookHash={b.bookHash}
                      title={b.title}
                      author={b.author}
                      coverUrl={covers[b.bookHash]}
                    />
                  </button>
                );
              })}
            </div>
          </div>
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
            <div className="grid grid-cols-3 gap-2.5">
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={`fav-slot-${i}`}
                  aria-hidden="true"
                  className="aspect-[2/3] w-full rounded-md border border-dashed border-[var(--border)]/60 bg-white/[0.02]"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2.5">
              {favoriteBooks.slice(0, 3).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onOpenBook(b)}
                  onContextMenu={(e) => onContextMenu(e, b)}
                  className="flex aspect-[2/3] w-full items-center justify-center overflow-hidden rounded-md border border-[var(--border)] bg-black/20"
                >
                  <BookCover
                    bookHash={b.bookHash}
                    title={b.title}
                    author={b.author}
                    coverUrl={covers[b.bookHash]}
                    className="h-full w-full object-contain"
                  />
                </button>
              ))}
            </div>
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
            <div className="grid grid-cols-3 gap-2.5">
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={`added-slot-${i}`}
                  aria-hidden="true"
                  className="aspect-[2/3] w-full rounded-md border border-dashed border-[var(--border)]/60 bg-white/[0.02]"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2.5">
              {recentlyAddedBooks.slice(0, 3).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onOpenBook(b)}
                  onContextMenu={(e) => onContextMenu(e, b)}
                  className="flex aspect-[2/3] w-full items-center justify-center overflow-hidden rounded-md border border-[var(--border)] bg-black/20"
                >
                  <BookCover
                    bookHash={b.bookHash}
                    title={b.title}
                    author={b.author}
                    coverUrl={covers[b.bookHash]}
                    className="h-full w-full object-contain"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
