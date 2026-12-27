import { MENU_SURFACE_CLASS } from '../constants/appConfig';
import type { CSSProperties } from 'react';
import type { LibraryTab } from '../types';

interface BulkSelectionBarProps {
  selectedCount: number;
  allShelves: string[];
  bulkShelfName: string;
  tab: LibraryTab;
  sidebarOffset?: number;
  onSelectAllVisible: () => void;
  onBulkShelfNameChange: (value: string) => void;
  onApplyBulkShelf: (shelf: string, mode: 'add' | 'remove') => void;
  onApplyBulkFavorite: (favorite: boolean) => void;
  onApplyBulkCompleted: (completed: boolean) => void;
  onApplyBulkDelete: () => void;
  onClearSelection: () => void;
}

export function BulkSelectionBar({
  selectedCount,
  allShelves,
  bulkShelfName,
  tab,
  sidebarOffset = 84,
  onSelectAllVisible,
  onBulkShelfNameChange,
  onApplyBulkShelf,
  onApplyBulkFavorite,
  onApplyBulkCompleted,
  onApplyBulkDelete,
  onClearSelection,
}: BulkSelectionBarProps) {
  return (
    <div
      style={{ '--bulk-left': `${sidebarOffset}px` } as CSSProperties}
      className={`${MENU_SURFACE_CLASS} fixed right-0 bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] left-0 z-40 flex flex-nowrap items-center justify-between gap-3 overflow-x-auto px-4 py-3 text-xs transition-[left] duration-150 md:right-6 md:bottom-5 md:left-[var(--bulk-left)] md:flex-wrap md:overflow-visible`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-[var(--accent)]">
          {selectedCount} seleccionado(s)
        </span>

        <button
          type="button"
          onClick={onSelectAllVisible}
          className="rounded-md border border-[var(--border)] px-2.5 py-1 hover:bg-white/10"
        >
          Todos visibles
        </button>

        {allShelves.map((shelf) => (
          <div
            key={shelf}
            className="inline-flex items-center overflow-hidden rounded-full border border-[var(--border)] bg-[var(--bg-card)]"
          >
            <button
              type="button"
              onClick={() => onApplyBulkShelf(shelf, 'add')}
              className="px-2.5 py-1 hover:bg-white/10 hover:text-[var(--accent)]"
              title={`Agregar a ${shelf}`}
            >
              + {shelf}
            </button>
            <button
              type="button"
              onClick={() => onApplyBulkShelf(shelf, 'remove')}
              className="border-l border-[var(--border)]/70 px-1.5 py-1 text-[10px] text-[var(--text-muted)] hover:bg-white/10 hover:text-red-400"
              title={`Quitar de ${shelf}`}
            >
              −
            </button>
          </div>
        ))}

        <div className="flex items-center gap-1">
          <input
            type="text"
            value={bulkShelfName}
            onChange={(e) => onBulkShelfNameChange(e.target.value)}
            placeholder="Estantería nueva..."
            className="w-36 rounded-md border border-[var(--border)] bg-[var(--bg-app)] px-2 py-1 outline-none focus:border-[var(--accent)]"
          />
          <button
            type="button"
            onClick={() => {
              onApplyBulkShelf(bulkShelfName, 'add');
              onBulkShelfNameChange('');
            }}
            className="rounded-md bg-[var(--accent)] px-2.5 py-1 font-semibold text-black"
          >
            Asignar
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onApplyBulkFavorite(true)}
          className="rounded-md border border-[var(--border)] px-2.5 py-1 hover:bg-white/10"
        >
          Favoritos
        </button>
        <button
          type="button"
          onClick={() => onApplyBulkFavorite(false)}
          className="rounded-md border border-[var(--border)] px-2.5 py-1 hover:bg-white/10"
        >
          Quitar fav.
        </button>
        <button
          type="button"
          onClick={() => onApplyBulkCompleted(true)}
          className="rounded-md border border-[var(--border)] px-2.5 py-1 hover:bg-white/10"
        >
          Completados
        </button>
        {tab === 'completed' && (
          <button
            type="button"
            onClick={() => onApplyBulkCompleted(false)}
            className="rounded-md border border-[var(--border)] px-2.5 py-1 hover:bg-white/10"
          >
            No completados
          </button>
        )}
        <button
          type="button"
          onClick={onApplyBulkDelete}
          className="rounded-md border border-red-500/40 px-2.5 py-1 text-red-300 hover:bg-red-500/15"
        >
          Eliminar
        </button>
        <button
          type="button"
          onClick={onClearSelection}
          className="rounded-md border border-[var(--border)] px-2.5 py-1 text-[var(--text-muted)] hover:bg-white/10 hover:text-[var(--text-primary)]"
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
