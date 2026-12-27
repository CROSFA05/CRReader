import type { RefObject } from 'react';
import logoUrl from '../assets/logo.png';
import type { CoverSize } from '../constants/appConfig';
import { SORT_OPTIONS } from '../librarySort';
import type { BookRecord, SortDirection, SortField } from '../types';
import { SimpleIcon } from './Icons';

interface SortSelectProps {
  value: SortField;
  onChange: (sort: SortField) => void;
  className: string;
}

function SortSelect({ value, onChange, className }: SortSelectProps) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as SortField)}
      aria-label="Ordenar libros por"
      title="Ordenar libros por"
      className={className}
    >
      {SORT_OPTIONS.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

interface SortDirectionButtonProps {
  direction: SortDirection;
  onToggle: () => void;
  className?: string;
}

function SortDirectionButton({ direction, onToggle, className = '' }: SortDirectionButtonProps) {
  const isAscending = direction === 'asc';
  const currentLabel = isAscending ? 'ascendente' : 'descendente';
  const nextLabel = isAscending ? 'descendente' : 'ascendente';
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={`Orden ${currentLabel}. Cambiar a orden ${nextLabel}`}
      title={`Orden ${currentLabel} · clic para cambiar a ${nextLabel}`}
      className={`flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg-card)] px-2 text-xs transition hover:border-[var(--accent)]/70 active:bg-white/15 hover:text-[var(--accent)] md:h-9 md:min-w-0 ${className}`}
    >
      <SimpleIcon name={isAscending ? 'sortAsc' : 'sortDesc'} className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">{isAscending ? 'Asc' : 'Desc'}</span>
    </button>
  );
}

interface AppHeaderProps {
  activeBook: BookRecord | null;
  headerTitle: string;
  showSearchPopover: boolean;
  showDesignPopover: boolean;
  showDrawer: boolean;
  drawerTab: 'toc' | 'notes';
  searchOpen: boolean;
  searchQuery: string;
  selectionMode: boolean;
  selectedCount: number;
  coverSize: CoverSize;
  sortBy: SortField;
  sortDirection: SortDirection;
  syncing: boolean;
  syncLinked: boolean;
  epubFolderLinked: boolean;
  scanningEpubFolder: boolean;
  showSyncMenu: boolean;
  showMoreMenu: boolean;
  isAndroid: boolean;
  searchBtnRef: RefObject<HTMLButtonElement | null>;
  designBtnRef: RefObject<HTMLButtonElement | null>;
  drawerBtnRef: RefObject<HTMLButtonElement | null>;
  syncBtnRef: RefObject<HTMLButtonElement | null>;
  syncMenuRef: RefObject<HTMLDivElement | null>;
  moreBtnRef: RefObject<HTMLButtonElement | null>;
  moreMenuRef: RefObject<HTMLDivElement | null>;
  onCloseReader: () => void;
  onToggleRail: () => void;
  onToggleReaderSearch: () => void;
  onToggleDesignPopover: () => void;
  onToggleDrawer: () => void;
  onToggleNotes: () => void;
  onToggleFocusMode: () => void;
  onToggleLibrarySearch: () => void;
  onSearchQueryChange: (value: string) => void;
  onToggleSelectionMode: () => void;
  onCoverSizeChange: (size: CoverSize) => void;
  onSortByChange: (sort: SortField) => void;
  onSortDirectionToggle: () => void;
  onImportClick: () => void;
  onToggleSyncMenu: () => void;
  onSyncLink: () => void;
  onSyncCreate: () => void;
  onSyncUnlink: () => void;
  onSyncNow: () => void;
  onScanEpubFolder: () => void;
  onGoToSyncSettings: () => void;
  onToggleMoreMenu: () => void;
}

export function AppHeader({
  activeBook,
  headerTitle,
  showSearchPopover,
  showDesignPopover,
  showDrawer,
  drawerTab,
  searchOpen,
  searchQuery,
  selectionMode,
  selectedCount,
  coverSize,
  sortBy,
  sortDirection,
  syncing,
  syncLinked,
  epubFolderLinked,
  scanningEpubFolder,
  showSyncMenu,
  showMoreMenu,
  isAndroid,
  searchBtnRef,
  designBtnRef,
  drawerBtnRef,
  syncBtnRef,
  syncMenuRef,
  moreBtnRef,
  moreMenuRef,
  onCloseReader,
  onToggleRail,
  onToggleReaderSearch,
  onToggleDesignPopover,
  onToggleDrawer,
  onToggleNotes,
  onToggleFocusMode,
  onToggleLibrarySearch,
  onSearchQueryChange,
  onToggleSelectionMode,
  onCoverSizeChange,
  onSortByChange,
  onSortDirectionToggle,
  onImportClick,
  onToggleSyncMenu,
  onSyncLink,
  onSyncCreate,
  onSyncUnlink,
  onSyncNow,
  onScanEpubFolder,
  onGoToSyncSettings,
  onToggleMoreMenu,
}: AppHeaderProps) {
  return (
    <header className="app-header sticky top-0 z-30 flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-surface)_88%,transparent)] px-3 text-sm backdrop-blur-md">
      <div className="flex min-w-0 items-center gap-2.5">
        {activeBook ? (
          <button
            type="button"
            onClick={onCloseReader}
            className="flex min-h-11 items-center gap-2 rounded-md px-3 py-2 transition hover:bg-white/10 active:bg-white/15"
          >
            <SimpleIcon name="menu" />
            <span className="hidden sm:inline">Biblioteca</span>
          </button>
        ) : (
          <>
            {!isAndroid && (
              <button
                type="button"
                onClick={onToggleRail}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md transition hover:bg-white/10 active:bg-white/15 md:h-9 md:w-9"
                title="Alternar menú"
              >
                <SimpleIcon name="menu" />
              </button>
            )}
            <img
              src={logoUrl}
              alt=""
              aria-hidden="true"
              className="h-7 w-7 shrink-0 rounded-md object-cover shadow-sm"
            />
          </>
        )}
        {!activeBook && searchOpen ? (
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder="Buscar..."
            autoFocus
            className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg-card)]/90 px-3 py-1.5 text-sm outline-none ring-0 transition focus:border-[var(--accent)] md:hidden"
          />
        ) : (
          <span
            className={`truncate text-[15px] font-medium ${!activeBook ? 'hidden md:inline' : ''}`}
          >
            {activeBook ? activeBook.title : headerTitle}
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {activeBook ? (
          <>
            <button
              ref={searchBtnRef}
              type="button"
              onClick={onToggleReaderSearch}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-md transition hover:bg-white/10 active:bg-white/15 md:h-9 md:w-9 ${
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
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-md transition hover:bg-white/10 active:bg-white/15 md:h-9 md:w-9 ${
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
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-md transition hover:bg-white/10 active:bg-white/15 md:h-9 md:w-9 ${
                showDrawer && drawerTab === 'toc' ? 'bg-[var(--accent)]/15 text-[var(--accent)]' : ''
              }`}
              title="?ndice"
            >
              <SimpleIcon name="toc" />
            </button>
            <button
              type="button"
              onClick={onToggleNotes}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-md transition hover:bg-white/10 active:bg-white/15 md:h-9 md:w-9 ${
                showDrawer && drawerTab === 'notes' ? 'bg-[var(--accent)]/15 text-[var(--accent)]' : ''
              }`}
              title="Notas y subrayados"
            >
              <SimpleIcon name="edit" />
            </button>
            <button
              type="button"
              onClick={onToggleFocusMode}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md transition hover:bg-white/10 active:bg-white/15 md:h-9 md:w-9"
              title="Modo enfoque"
            >
              <SimpleIcon name="expand" />
            </button>
          </>
        ) : (
          <>
            <div className="hidden items-center gap-1 md:flex">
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
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md transition hover:bg-white/10 active:bg-white/15 md:h-9 md:w-9"
                title="Buscar"
              >
                <SimpleIcon name="search" />
              </button>
              <button
                type="button"
                onClick={onToggleSelectionMode}
                className={`relative flex h-11 w-11 md:h-9 md:w-9 items-center justify-center rounded-md transition ${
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
                className="mx-0.5 h-9 rounded-md border border-[var(--border)] bg-[var(--bg-card)] px-2 py-1 text-xs"
              >
                <option value="compact">Carátulas: S</option>
                <option value="normal">Carátulas: M</option>
                <option value="large">Carátulas: L</option>
                <option value="xl">Carátulas: XL</option>
              </select>
              <SortSelect
                value={sortBy}
                onChange={onSortByChange}
                className="mx-1 h-9 rounded-md border border-[var(--border)] bg-[var(--bg-card)] px-2 py-1 text-xs"
              />
              <SortDirectionButton direction={sortDirection} onToggle={onSortDirectionToggle} />
              <button
                type="button"
                onClick={onImportClick}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md transition hover:bg-white/10 active:bg-white/15 md:h-9 md:w-9"
                title="Importar EPUB"
              >
                <SimpleIcon name="plus" />
              </button>
            </div>

            {searchOpen ? (
              <button
                type="button"
                onClick={onToggleLibrarySearch}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md transition hover:bg-white/10 active:bg-white/15 md:h-9 md:w-9 md:hidden"
                title="Cerrar búsqueda"
              >
                <SimpleIcon name="trash" className="h-4 w-4" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onToggleLibrarySearch}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md transition hover:bg-white/10 active:bg-white/15 md:h-9 md:w-9 md:hidden"
                  title="Buscar"
                >
                  <SimpleIcon name="search" />
                </button>
                <SortSelect
                  value={sortBy}
                  onChange={onSortByChange}
                  className="mx-0.5 h-11 max-w-28 rounded-md border border-[var(--border)] bg-[var(--bg-card)] px-2 text-sm md:hidden"
                />
                <SortDirectionButton
                  direction={sortDirection}
                  onToggle={onSortDirectionToggle}
                  className="md:hidden"
                />
              </>
            )}

            {
              <div className={`relative ${searchOpen && !activeBook ? 'hidden md:block' : ''}`}>
                <button
                  ref={syncBtnRef}
                  type="button"
                  disabled={syncing}
                  onClick={onToggleSyncMenu}
                  aria-label="Sincronización"
                  aria-haspopup="menu"
                  aria-expanded={showSyncMenu}
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-md transition hover:bg-white/10 active:bg-white/15 md:h-9 md:w-9 ${
                    syncing
                      ? 'animate-pulse text-[var(--accent)]'
                      : showSyncMenu
                        ? 'bg-[var(--accent)]/15 text-[var(--accent)]'
                        : ''
                  }`}
                  title="Sincronización"
                >
                  <SimpleIcon name="cloud" />
                </button>
                {showSyncMenu && (
                  <div
                    ref={syncMenuRef}
                    role="menu"
                    aria-label="Sincronización"
                    className="absolute top-full right-0 z-50 mt-1 w-[min(17rem,calc(100vw-1.5rem))] rounded-xl border border-[var(--border)]/80 bg-[var(--bg-surface)]/95 p-1.5 text-xs shadow-2xl backdrop-blur-md"
                  >
                    <div className="mb-1 flex items-center gap-2 px-3 py-2">
                      <span
                        className={`inline-block h-2 w-2 shrink-0 rounded-full ${
                          syncLinked ? 'bg-green-400' : 'bg-[var(--text-muted)]'
                        }`}
                      />
                      <span className="text-[var(--text-muted)]">
                        {syncLinked ? 'Vinculado a un archivo' : 'No vinculado'}
                      </span>
                    </div>
                    <div className="my-1 border-t border-[var(--border)]/70" />
                    {!syncLinked ? (
                      <>
                        {!isAndroid && (
                          <button
                            type="button"
                            onClick={() => {
                              onToggleSyncMenu();
                              onSyncCreate();
                            }}
                            className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm transition hover:bg-white/10 active:bg-white/15 md:min-h-0 md:py-2 md:text-xs"
                          >
                            <SimpleIcon name="plus" className="h-4 w-4 text-[var(--text-muted)]" />
                            <span className="font-medium">Crear archivo nuevo</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onToggleSyncMenu();
                            onSyncLink();
                          }}
                          className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm transition hover:bg-white/10 active:bg-white/15 md:min-h-0 md:py-2 md:text-xs"
                        >
                          <SimpleIcon name="download" className="h-4 w-4 text-[var(--text-muted)]" />
                          <span className="font-medium">
                            {isAndroid ? 'Vincular archivo de sincronización' : 'Vincular archivo existente'}
                          </span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={syncing}
                          onClick={() => {
                            onToggleSyncMenu();
                            onSyncNow();
                          }}
                          className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm transition hover:bg-white/10 active:bg-white/15 md:min-h-0 md:py-2 md:text-xs disabled:opacity-50"
                        >
                          <SimpleIcon name="cloud" className="h-4 w-4 text-[var(--text-muted)]" />
                          <span className="font-medium">
                            {syncing ? 'Sincronizando...' : 'Sincronizar ahora'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onToggleSyncMenu();
                            onSyncUnlink();
                          }}
                          className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm transition hover:bg-white/10 active:bg-white/15 md:min-h-0 md:py-2 md:text-xs"
                        >
                          <SimpleIcon name="trash" className="h-4 w-4 text-[var(--text-muted)]" />
                          <span>Desvincular</span>
                        </button>
                      </>
                    )}
                    {epubFolderLinked && (
                      <>
                        <div className="my-1 border-t border-[var(--border)]/70" />
                        <button
                          type="button"
                          disabled={scanningEpubFolder}
                          onClick={() => {
                            onToggleSyncMenu();
                            onScanEpubFolder();
                          }}
                          className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm transition hover:bg-white/10 active:bg-white/15 md:min-h-0 md:py-2 md:text-xs disabled:opacity-50"
                        >
                          <SimpleIcon name="books" className="h-4 w-4 text-[var(--text-muted)]" />
                          <span className="font-medium">
                            {scanningEpubFolder ? 'Importando libros...' : 'Importar libros de carpeta'}
                          </span>
                        </button>
                      </>
                    )}
                    <div className="my-1 border-t border-[var(--border)]/70" />
                    <button
                      type="button"
                      onClick={() => {
                        onToggleSyncMenu();
                        onGoToSyncSettings();
                      }}
                      className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm transition hover:bg-white/10 active:bg-white/15 md:min-h-0 md:py-2 md:text-xs"
                    >
                      <SimpleIcon name="settings" className="h-4 w-4 text-[var(--text-muted)]" />
                      <span>Configuración de sincronización</span>
                    </button>
                  </div>
                )}
              </div>
            }

            {!searchOpen && (
              <div className="relative md:hidden">
                <button
                  ref={moreBtnRef}
                  type="button"
                  onClick={onToggleMoreMenu}
                  aria-label="Más acciones"
                  aria-haspopup="menu"
                  aria-expanded={showMoreMenu}
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-md transition hover:bg-white/10 active:bg-white/15 md:h-9 md:w-9 ${
                    showMoreMenu ? 'bg-[var(--accent)]/15 text-[var(--accent)]' : ''
                  }`}
                  title="Más acciones"
                >
                  <SimpleIcon name="toc" />
                </button>
                {showMoreMenu && (
                  <div
                    ref={moreMenuRef}
                    role="menu"
                    aria-label="Más acciones"
                    className="absolute top-full right-0 z-50 mt-1 w-[min(15rem,calc(100vw-1.5rem))] rounded-xl border border-[var(--border)]/80 bg-[var(--bg-surface)]/95 p-1.5 text-xs shadow-2xl backdrop-blur-md"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onToggleMoreMenu();
                        onToggleSelectionMode();
                      }}
                      className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm transition hover:bg-white/10 active:bg-white/15 md:min-h-0 md:py-2 md:text-xs"
                    >
                      <SimpleIcon name="select" className="h-4 w-4 text-[var(--text-muted)]" />
                      <span className="font-medium">Selección múltiple</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onToggleMoreMenu();
                        onImportClick();
                      }}
                      className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm transition hover:bg-white/10 active:bg-white/15 md:min-h-0 md:py-2 md:text-xs"
                    >
                      <SimpleIcon name="plus" className="h-4 w-4 text-[var(--text-muted)]" />
                      <span className="font-medium">Importar EPUB</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </header>
  );
}