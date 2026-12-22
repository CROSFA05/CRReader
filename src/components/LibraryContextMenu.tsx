import { useLayoutEffect, useRef, type RefObject } from 'react';
import { MENU_SURFACE_CLASS } from '../constants/appConfig';
import type { BookRecord } from '../types';
import { SimpleIcon } from './Icons';

interface LibraryContextMenuProps {
  book: BookRecord | null;
  x: number;
  y: number;
  allShelves: string[];
  menuRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onOpenBook: (book: BookRecord) => void;
  onToggleFavorite: (book: BookRecord) => void;
  onToggleCompleted: (book: BookRecord) => void;
  onToggleBookShelf: (book: BookRecord, shelf: string) => void;
  onOpenInfo: (book: BookRecord) => void;
  onOpenEdit: (book: BookRecord) => void;
  onRemoveBook: (book: BookRecord) => void;
  onSyncBook: (book: BookRecord) => void;
  onDownloadBook: (book: BookRecord) => void;
}

export function LibraryContextMenu({
  book,
  x,
  y,
  allShelves,
  menuRef,
  onClose,
  onOpenBook,
  onToggleFavorite,
  onToggleCompleted,
  onToggleBookShelf,
  onOpenInfo,
  onOpenEdit,
  onRemoveBook,
  onSyncBook,
  onDownloadBook,
}: LibraryContextMenuProps) {
  const localRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (!book || !localRef.current) return;
    const el = localRef.current;
    const rect = el.getBoundingClientRect();
    const maxTop = window.innerHeight - rect.height - 12;
    const maxLeft = window.innerWidth - rect.width - 12;
    if (y > maxTop) el.style.top = `${Math.max(12, maxTop)}px`;
    if (x > maxLeft) el.style.left = `${Math.max(12, maxLeft)}px`;
  }, [book, x, y]);

  if (!book) return null;

  return (
    <div
      ref={(node) => {
        localRef.current = node;
        if (menuRef && typeof menuRef === 'object') {
          (menuRef as React.MutableRefObject<HTMLDivElement | null>).current = node;
        }
      }}
      onPointerDown={(e) => e.stopPropagation()}
      style={{ left: x, top: y }}
      className={`${MENU_SURFACE_CLASS} fixed z-50 w-64 p-1.5 text-xs shadow-2xl`}
    >
      <button
        type="button"
        onClick={() => {
          onClose();
          onOpenBook(book);
        }}
        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition hover:bg-white/10"
      >
        <SimpleIcon name="books" className="h-4 w-4 text-[var(--text-muted)]" />
        <span className="font-medium">Abrir libro</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onClose();
          onToggleFavorite(book);
        }}
        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition hover:bg-white/10"
      >
        <SimpleIcon name="heart" className="h-4 w-4 text-[var(--text-muted)]" />
        <span>{book.favorite ? 'Quitar de favoritos' : 'Agregar a favoritos'}</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onClose();
          onToggleCompleted(book);
        }}
        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition hover:bg-white/10"
      >
        <SimpleIcon name="check" className="h-4 w-4 text-[var(--text-muted)]" />
        <span>{book.completed ? 'Marcar como no completado' : 'Marcar como completado'}</span>
      </button>

      {allShelves.length > 0 && (
        <div className="my-1 rounded-lg border border-[var(--border)]/60 bg-[var(--bg-card)]/60 px-2.5 py-2">
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Estanterías
          </div>
          <div className="flex flex-wrap gap-1">
            {allShelves.map((shelf) => {
              const active = book.shelves.includes(shelf);
              return (
                <button
                  key={shelf}
                  type="button"
                  onClick={() => onToggleBookShelf(book, shelf)}
                  className={`rounded-full border px-2 py-0.5 text-[11px] transition ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent)]/20 text-[var(--accent)]'
                      : 'border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {shelf}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => {
          onClose();
          onOpenInfo(book);
        }}
        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition hover:bg-white/10"
      >
        <SimpleIcon name="settings" className="h-4 w-4 text-[var(--text-muted)]" />
        <span>Información del libro</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onClose();
          onOpenEdit(book);
        }}
        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition hover:bg-white/10"
      >
        <SimpleIcon name="edit" className="h-4 w-4 text-[var(--text-muted)]" />
        <span>Editar información del libro</span>
      </button>

      <div className="my-1 border-t border-[var(--border)]/70" />

      <button
        type="button"
        onClick={() => {
          onClose();
          onRemoveBook(book);
        }}
        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition hover:bg-white/10"
      >
        <SimpleIcon name="trash" className="h-4 w-4 text-[var(--text-muted)]" />
        <span>Remover</span>
      </button>

      <div className="my-1 border-t border-[var(--border)]/70" />

      <button
        type="button"
        onClick={() => {
          onClose();
          onSyncBook(book);
        }}
        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition hover:bg-white/10"
      >
        <SimpleIcon name="cloud" className="h-4 w-4 text-[var(--text-muted)]" />
        <span>Sincronizar libro ahora</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onClose();
          onDownloadBook(book);
        }}
        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition hover:bg-white/10"
      >
        <SimpleIcon name="download" className="h-4 w-4 text-[var(--text-muted)]" />
        <span>Descargar archivo EPUB</span>
      </button>
    </div>
  );
}