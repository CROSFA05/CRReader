import { useLayoutEffect, type RefObject } from 'react';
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
  onTogglePinned: (book: BookRecord) => void;
  onToggleCompleted: (book: BookRecord) => void;
  onToggleBookShelf: (book: BookRecord, shelf: string) => void;
  onOpenInfo: (book: BookRecord) => void;
  onOpenEdit: (book: BookRecord) => void;
  onRemoveBook: (book: BookRecord) => void;
  onToggleCloudSync: (book: BookRecord) => void;
  onSyncBookNow: (book: BookRecord) => void;
  onUploadBookFile: (book: BookRecord) => void;
  onDownloadBook: (book: BookRecord) => void;
}

const ITEM_CLASS =
  'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[var(--text-primary)] transition hover:bg-white/10';
const ICON_CLASS = 'h-4 w-4 shrink-0 text-[var(--text-muted)]';

export function LibraryContextMenu({
  book,
  x,
  y,
  allShelves,
  menuRef,
  onClose,
  onOpenBook,
  onToggleFavorite,
  onTogglePinned,
  onToggleCompleted,
  onToggleBookShelf,
  onOpenInfo,
  onOpenEdit,
  onRemoveBook,
  onToggleCloudSync,
  onSyncBookNow,
  onUploadBookFile,
  onDownloadBook,
}: LibraryContextMenuProps) {
  useLayoutEffect(() => {
    if (!book || !menuRef.current) return;
    const el = menuRef.current;
    el.style.top = `${y}px`;
    el.style.left = `${x}px`;
    const rect = el.getBoundingClientRect();
    const maxTop = window.innerHeight - rect.height - 12;
    const maxLeft = window.innerWidth - rect.width - 12;
    if (y > maxTop) el.style.top = `${Math.max(12, maxTop)}px`;
    if (x > maxLeft) el.style.left = `${Math.max(12, maxLeft)}px`;
  }, [book, menuRef, x, y]);

  if (!book) return null;

  return (
    <div
      ref={menuRef}
      role="menu"
      onPointerDown={(e) => e.stopPropagation()}
      style={{ left: x, top: y }}
      className={`${MENU_SURFACE_CLASS} fixed z-50 w-64 p-1.5 text-xs shadow-2xl`}
    >
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          onOpenBook(book);
        }}
        className={ITEM_CLASS}
      >
        <SimpleIcon name="books" className={ICON_CLASS} />
        <span className="font-medium">Abrir libro</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          onToggleFavorite(book);
        }}
        className={ITEM_CLASS}
      >
        <SimpleIcon name="heart" className={ICON_CLASS} />
        <span>{book.favorite ? 'Quitar de favoritos' : 'Agregar a favoritos'}</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          onTogglePinned(book);
        }}
        className={ITEM_CLASS}
      >
        <SimpleIcon name="pin" className={ICON_CLASS} />
        <span>{book.pinned ? 'Desanclar de Inicio' : 'Anclar en Inicio'}</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          onOpenInfo(book);
        }}
        className={ITEM_CLASS}
      >
        <SimpleIcon name="info" className={ICON_CLASS} />
        <span>Información del libro</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          onOpenEdit(book);
        }}
        className={ITEM_CLASS}
      >
        <SimpleIcon name="edit" className={ICON_CLASS} />
        <span>Editar información del libro</span>
      </button>

      <div className="my-1 border-t border-[var(--border)]/70" />

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          onToggleCompleted(book);
        }}
        className={ITEM_CLASS}
      >
        <SimpleIcon name="check" className={ICON_CLASS} />
        <span>{book.completed ? 'Marcar como no completado' : 'Marcar como completado'}</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          onRemoveBook(book);
        }}
        className={ITEM_CLASS}
      >
        <SimpleIcon name="trash" className={ICON_CLASS} />
        <span>Remover</span>
      </button>

      <div className="my-1 border-t border-[var(--border)]/70" />

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          onToggleCloudSync(book);
        }}
        className={ITEM_CLASS}
      >
        <SimpleIcon name={book.cloudSyncDisabled ? 'cloud' : 'cloudOff'} className={ICON_CLASS} />
        <span>
          {book.cloudSyncDisabled
            ? 'Habilitar sincronización en la nube'
            : 'Deshabilitar sincronización en la nube'}
        </span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          onSyncBookNow(book);
        }}
        className={ITEM_CLASS}
      >
        <SimpleIcon name="sync" className={ICON_CLASS} />
        <span>Sincronizar libro ahora</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          onUploadBookFile(book);
        }}
        className={ITEM_CLASS}
      >
        <SimpleIcon name="upload" className={ICON_CLASS} />
        <span>Subir archivo de libro</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          onDownloadBook(book);
        }}
        className={ITEM_CLASS}
      >
        <SimpleIcon name="download" className={ICON_CLASS} />
        <span>Descargar archivo EPUB</span>
      </button>

      {allShelves.length > 0 && (
        <div className="mt-1 rounded-lg border border-[var(--border)]/60 bg-[var(--bg-card)]/60 px-2.5 py-2">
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
    </div>
  );
}
