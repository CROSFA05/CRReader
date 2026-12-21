import type { RefObject } from 'react';
import type { CoverSize } from '../constants/appConfig';
import type { BookRecord, SortField } from '../types';
import { SimpleIcon } from './Icons';

interface AppHeaderProps {
  activeBook: BookRecord | null;
  headerTitle: string;
  showSearchPopover: boolean;
  showDesignPopover: boolean;
  showDrawer: boolean;
  searchOpen: boolean;
  searchQuery: string;
  selectionMode: boolean;
  selectedCount: number;
  coverSize: CoverSize;
  sortBy: SortField;
  syncing: boolean;
  searchBtnRef: RefObject<HTMLButtonElement | null>;
  designBtnRef: RefObject<HTMLButtonElement | null>;
  drawerBtnRef: RefObject<HTMLButtonElement | null>;
  onCloseReader: () => void;
  onToggleRail: () => void;
  onToggleReaderSearch: () => void;
  onToggleDesignPopover: () => void;
  onToggleDrawer: () => void;
  onToggleFocusMode: () => void;
  onToggleLibrarySearch: () => void;
  onSearchQueryChange: (value: string) => void;
  onToggleSelectionMode: () => void;
  onCoverSizeChange: (size: CoverSize) => void;
  onSortByChange: (sort: SortField) => void;
  onImportClick: () => void;
  onOpenCantookModal: () => void;
  onSyncClick: () => void;
}

export function AppHeader({
  activeBook,
  headerTitle,
  showSearchPopover,
  showDesignPopover,
  showDrawer,
  searchOpen,
  searchQuery,
  selectionMode,
  selectedCount,
  coverSize,
  sortBy,
  syncing,
  searchBtnRef,
  designBtnRef,
  drawerBtnRef,
  onCloseReader,
  onToggleRail,
  onToggleReaderSearch,
  onToggleDesignPopover,
  onToggleDrawer,
  onToggleFocusMode,
  onToggleLibrarySearch,
  onSearchQueryChange,
  onToggleSelectionMode,
  onCoverSizeChange,
  onSortByChange,
  onImportClick,
  onOpenCantookModal,
  onSyncClick,
}: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-surface)_88%,transparent)] px-3 text-sm backdrop-blur-md">
      <div className="flex items-center gap-2.5">
        {activeBook ? (
          <button
            type="button"
            onClick={onCloseReader}
            className="flex items-center gap-2 rounded-md px-2.5 py-1.5 transition hover:bg-white/10"
          >
            <SimpleIcon name="menu" />
            <span>Biblioteca</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleRail}
            className="flex h-9 w-9 items-center justify-center rounded-md transition hover:bg-white/10"
            title="Alternar menú"
          >
            <SimpleIcon name="menu" />
          </button>
        )}
        <span className="text-[15px] font-medium">
          {activeBook ? activeBook.title : headerTitle}
        </span>
      </div>

      <div className="flex items-center gap-1">
        {activeBook ? (
          <>
            <button
              ref={searchBtnRef}
              type="button"
              onClick={onToggleReaderSearch}
              className={`flex h-9 w-9 items-center justify-center rounded-md transition hover:bg-white/10 ${
                showSearchPopover ? 'bg-[var(--accent)]/15 text-[var(--accent)]' : ''
              }`}
              title="Buscar en el libro"
            >
              <SimpleIcon name="search" />
            </button>
            <button
              ref={designBtnRef}
              type="button"
              onClick={onToggleDesignPopover}
              className={`flex h-9 w-9 items-center justify-center rounded-md transition hover:bg-white/10 ${
                showDesignPopover ? 'bg-[var(--accent)]/15 text-[var(--accent)]' : ''
              }`}
              title="Diseño del lector"
            >
              <SimpleIcon name="Aa" />
            </button>
            <button
              ref={drawerBtnRef}
              type="button"
              onClick={onToggleDrawer}
              className={`flex h-9 w-9 items-center justify-center rounded-md transition hover:bg-white/10 ${
                showDrawer ? 'bg-[var(--accent)]/15 text-[var(--accent)]' : ''
              }`}
              title="Índice y notas"
            >
              <SimpleIcon name="toc" />
            </button>
            <button
              type="button"
              onClick={onToggleFocusMode}
              className="flex h-9 w-9 items-center justify-center rounded-md transition hover:bg-white/10"
              title="Modo enfoque"
            >
              <SimpleIcon name="expand" />
            </button>
          </>
        ) : (
          <>
            {searchOpen && (
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder="Buscar..."
                className="mr-1 w-52 rounded-lg border border-[var(--border)] bg-[var(--bg-card)]/90 px-3 py-1.5 text-sm outline-none ring-0 transition focus:border-[var(--accent)]"
              />
            )}
            <button
              type="button"
              onClick={onToggleLibrarySearch}
              className="flex h-9 w-9 items-center justify-center rounded-md transition hover:bg-white/10"
              title="Buscar"
            >
              <SimpleIcon name="search" />
            </button>
            <button
              type="button"
              onClick={onToggleSelectionMode}
              className={`relative flex h-9 w-9 items-center justify-center rounded-md transition ${
                selectionMode ? 'bg-[var(--accent)] text-black' : 'hover:bg-white/10'
              }`}
              title={
                selectionMode
                  ? `Salir de selección múltiple (${selectedCount})`
                  : 'Selección múltiple'
              }
              aria-label="Selección múltiple"
            >
              <SimpleIcon name="select" />
              {selectionMode && selectedCount > 0 && (
                <span className="absolute -right-1 -bottom-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-black px-1 text-[10px] font-bold text-[var(--accent)]">
                  {selectedCount}
                </span>
              )}
            </button>
            <select
              value={coverSize}
              onChange={(e) => onCoverSizeChange(e.target.value as CoverSize)}
              title="Tamaño de carátulas"
              className="mx-0.5 rounded-md border border-[var(--border)] bg-[var(--bg-card)] px-2 py-1 text-xs"
            >
              <option value="compact">Carátulas: S</option>
              <option value="normal">Carátulas: M</option>
              <option value="large">Carátulas: L</option>
              <option value="xl">Carátulas: XL</option>
            </select>
            <select
              value={sortBy}
              onChange={(e) => onSortByChange(e.target.value as SortField)}
              className="mx-1 rounded-md border border-[var(--border)] bg-[var(--bg-card)] px-2 py-1 text-xs"
            >
              <option value="updatedAt">Recientes</option>
              <option value="title">Título</option>
              <option value="author">Autor</option>
              <option value="progress">Progreso</option>
            </select>
            <button
              type="button"
              onClick={onImportClick}
              className="flex h-9 w-9 items-center justify-center rounded-md transition hover:bg-white/10"
              title="Importar EPUB"
            >
              <SimpleIcon name="plus" />
            </button>
            <button
              type="button"
              onClick={onOpenCantookModal}
              className="rounded-md px-2.5 py-1.5 text-xs font-medium transition hover:bg-white/10"
            >
              Cantook
            </button>
            <button
              type="button"
              disabled={syncing}
              onClick={onSyncClick}
              className={`flex h-9 w-9 items-center justify-center rounded-md transition hover:bg-white/10 ${
                syncing ? 'animate-pulse text-[var(--accent)]' : ''
              }`}
              title="Sincronizar con Google Drive"
            >
              <SimpleIcon name="cloud" />
            </button>
          </>
        )}
      </div>
    </header>
  );
}
