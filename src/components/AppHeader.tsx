import type { RefObject } from 'react';
import logoUrl from '../assets/logo.png';
import type { CoverSize } from '../constants/appConfig';
import { SORT_OPTIONS } from '../librarySort';
import type { BookRecord, LibraryViewMode, SortDirection, SortField } from '../types';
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
      className={`app-header-btn flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-lg px-2 text-xs transition md:h-8 md:min-w-0 ${className}`}
    >
      <SimpleIcon name={isAscending ? 'sortAsc' : 'sortDesc'} className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">{isAscending ? 'Asc' : 'Desc'}</span>
    </button>
  );
}

const MENU_ITEM_CLASS =
  'flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm transition hover:bg-[color-mix(in_srgb,var(--text-primary)_8%,transparent)] active:bg-[color-mix(in_srgb,var(--text-primary)_12%,transparent)] md:min-h-0 md:py-2 md:text-xs';

interface AppHeaderProps {
  activeBook: BookRecord | null;
  headerTitle: string;
  showSearchPopover: boolean;
  showDictionaryPopover: boolean;
  showDesignPopover: boolean;
  showTocPanel: boolean;
  showNotesPanel: boolean;
  searchOpen: boolean;
  searchQuery: string;
  selectionMode: boolean;
  selectedCount: number;
  coverSize: CoverSize;
  viewMode: LibraryViewMode;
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
  dictionaryBtnRef: RefObject<HTMLButtonElement | null>;
  designBtnRef: RefObject<HTMLButtonElement | null>;
  drawerBtnRef: RefObject<HTMLButtonElement | null>;
  syncBtnRef: RefObject<HTMLButtonElement | null>;
  syncMenuRef: RefObject<HTMLDivElement | null>;
  moreBtnRef: RefObject<HTMLButtonElement | null>;
  moreMenuRef: RefObject<HTMLDivElement | null>;
  onCloseReader: () => void;
  onToggleRail: () => void;
  onToggleReaderSearch: () => void;
  onToggleDictionarySearch: () => void;
  onToggleDesignPopover: () => void;
  onToggleDrawer: () => void;
  onToggleNotes: () => void;
  onToggleFocusMode: () => void;
  onToggleLibrarySearch: () => void;
  onSearchQueryChange: (value: string) => void;
  onToggleSelectionMode: () => void;
  onCoverSizeChange: (size: CoverSize) => void;
  onViewModeChange: (mode: LibraryViewMode) => void;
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
  showDictionaryPopover,
  showDesignPopover,
  showTocPanel,
  showNotesPanel,
  searchOpen,
  searchQuery,
  selectionMode,
  selectedCount,
  coverSize,
  viewMode,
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
  dictionaryBtnRef,
  designBtnRef,
  drawerBtnRef,
  syncBtnRef,
  syncMenuRef,
  moreBtnRef,
  moreMenuRef,
  onCloseReader,
  onToggleRail,
  onToggleReaderSearch,
  onToggleDictionarySearch,
  onToggleDesignPopover,
  onToggleDrawer,
  onToggleNotes,
  onToggleFocusMode,
  onToggleLibrarySearch,
  onSearchQueryChange,
  onToggleSelectionMode,
  onCoverSizeChange,
  onViewModeChange,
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
  const nextViewLabel =
    viewMode === 'grid' ? 'Cambiar a vista de lista' : 'Cambiar a vista de cuadrícula';

  return (
    <header className="app-header sticky top-0 z-30 flex shrink-0 items-center justify-between gap-2 text-sm">
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-2.5">
        {activeBook ? (
          <>
            <button
              type="button"
              onClick={onCloseReader}
              className="app-header-chip app-header-btn flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-xl px-2.5 py-2 text-sm font-medium sm:justify-start sm:px-3"
              aria-label="Volver a la biblioteca"
              title="Volver a la biblioteca"
            >
              <SimpleIcon name="menu" className="h-[18px] w-[18px]" />
              <span className="hidden sm:inline">Biblioteca</span>
            </button>
            <span
              className="mx-0.5 hidden h-6 w-px shrink-0 bg-[var(--border)]/80 sm:block"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <div className="app-header-eyebrow hidden text-[9px] font-semibold tracking-[0.2em] text-[var(--accent)] uppercase sm:block">
                Leyendo
              </div>
              <div className="truncate text-[13px] leading-tight font-semibold sm:text-sm">
                {activeBook.title}
              </div>
            </div>
          </>
        ) : (
          <>
            {!isAndroid && (
              <button
                type="button"
                onClick={onToggleRail}
                className="app-header-btn hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl transition md:flex"
                title="Alternar menú"
                aria-label="Alternar menú"
              >
                <SimpleIcon name="menu" />
              </button>
            )}
            <span className="app-header-chip flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl p-0.5">
              <img
                src={logoUrl}
                alt=""
                aria-hidden="true"
                className="h-full w-full rounded-[10px] object-cover"
              />
            </span>
            {searchOpen && (
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder="Buscar en tu biblioteca..."
                autoFocus
                className="app-header-search min-w-0 flex-1 px-3 py-2 text-sm outline-none md:hidden"
              />
            )}
            <div className={`${searchOpen ? 'hidden md:block' : 'block'} min-w-0`}>
              <div className="app-header-eyebrow hidden text-[9px] font-semibold tracking-[0.22em] text-[var(--accent)] uppercase md:block">
                CRReader
              </div>
              <div className="truncate text-[13px] leading-tight font-semibold md:text-[15px]">
                {headerTitle}
              </div>
            </div>
          </>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1 md:gap-0.5">
        {activeBook ? (
          <>
            <button
              ref={searchBtnRef}
              type="button"
              onClick={onToggleReaderSearch}
              className="app-header-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition md:h-9 md:w-9"
              title="Buscar en el libro"
              aria-label="Buscar en el libro"
              data-active={showSearchPopover}
            >
              <SimpleIcon name="search" />
            </button>
            <button
              ref={dictionaryBtnRef}
              type="button"
              onClick={onToggleDictionarySearch}
              className="app-header-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition md:h-9 md:w-9"
              title="Diccionario"
              aria-label="Buscar en el diccionario"
              data-active={showDictionaryPopover}
            >
              <SimpleIcon name="dictionary" />
            </button>
            <button
              ref={designBtnRef}
              type="button"
              onClick={onToggleDesignPopover}
              className="app-header-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition md:h-9 md:w-9"
              title="Diseño del lector"
              aria-label="Diseño del lector"
              data-active={showDesignPopover}
            >
              <SimpleIcon name="Aa" />
            </button>
            <button
              ref={drawerBtnRef}
              type="button"
              onClick={onToggleDrawer}
              className="app-header-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition md:h-9 md:w-9"
              title="Índice"
              aria-label="Índice"
              data-active={showTocPanel}
            >
              <SimpleIcon name="toc" />
            </button>
            <button
              type="button"
              onClick={onToggleNotes}
              className="app-header-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition md:h-9 md:w-9"
              title="Notas y subrayados"
              aria-label="Notas y subrayados"
              data-active={showNotesPanel}
            >
              <SimpleIcon name="edit" />
            </button>
            <button
              type="button"
              onClick={onToggleFocusMode}
              className="app-header-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition md:h-9 md:w-9"
              title="Modo enfoque"
              aria-label="Modo enfoque"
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
                placeholder="Buscar en tu biblioteca..."
                className="app-header-search hidden w-44 min-w-0 px-3 py-1.5 text-sm outline-none md:block xl:w-56"
              />
            )}

            <button
              type="button"
              onClick={onToggleLibrarySearch}
              className="app-header-btn hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl transition md:flex"
              title={searchOpen ? 'Cerrar búsqueda' : 'Buscar'}
              aria-label={searchOpen ? 'Cerrar búsqueda' : 'Buscar'}
              data-active={searchOpen}
            >
              <SimpleIcon name={searchOpen ? 'close' : 'search'} className="h-[18px] w-[18px]" />
            </button>

            {!searchOpen && (
              <>
                <button
                  type="button"
                  onClick={onImportClick}
                  className="app-header-btn hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--accent)] transition md:flex"
                  title="Importar EPUB"
                  aria-label="Importar EPUB"
                >
                  <SimpleIcon name="plus" className="h-[18px] w-[18px]" />
                </button>

                <button
                  type="button"
                  onClick={() => onViewModeChange(viewMode === 'grid' ? 'list' : 'grid')}
                  className="app-header-btn hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl transition md:flex"
                  title={nextViewLabel}
                  aria-label={nextViewLabel}
                >
                  <SimpleIcon name={viewMode === 'grid' ? 'list' : 'grid'} className="h-[18px] w-[18px]" />
                </button>
              </>
            )}

            {searchOpen ? (
              <button
                type="button"
                onClick={onToggleLibrarySearch}
                className="app-header-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition md:hidden"
                title="Cerrar búsqueda"
                aria-label="Cerrar búsqueda"
              >
                <SimpleIcon name="close" className="h-4 w-4" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onToggleLibrarySearch}
                  className="app-header-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition md:hidden"
                  title="Buscar"
                  aria-label="Buscar"
                >
                  <SimpleIcon name="search" />
                </button>
                <button
                  type="button"
                  onClick={() => onViewModeChange(viewMode === 'grid' ? 'list' : 'grid')}
                  className="app-header-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition md:hidden"
                  title={nextViewLabel}
                  aria-label={nextViewLabel}
                >
                  <SimpleIcon name={viewMode === 'grid' ? 'list' : 'grid'} />
                </button>
              </>
            )}

            {!searchOpen && (
              <div className="relative">
                <button
                  ref={moreBtnRef}
                  type="button"
                  onClick={onToggleMoreMenu}
                  aria-label="Más acciones"
                  aria-haspopup="menu"
                  aria-expanded={showMoreMenu}
                  data-active={showMoreMenu || selectionMode}
                  className="app-header-btn relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition md:h-9 md:w-9"
                  title={selectionMode ? `Más acciones (selección activa: ${selectedCount})` : 'Más acciones'}
                >
                  <SimpleIcon name="more" />
                  {selectionMode && (
                    <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[var(--accent)]" aria-hidden="true" />
                  )}
                </button>
                {showMoreMenu && (
                  <div
                    ref={moreMenuRef}
                    role="menu"
                    aria-label="Más acciones"
                    className="app-header-menu absolute top-full right-0 z-50 mt-2 w-[min(18.5rem,calc(100vw-1.5rem))] rounded-2xl p-2 text-xs"
                  >
                    <div className="px-2 pt-1 pb-2">
                      <div className="mb-1.5 text-[10px] font-semibold tracking-[0.16em] text-[var(--text-muted)] uppercase">
                        Ordenar por
                      </div>
                      <div className="flex items-center gap-1.5">
                        <SortSelect
                          value={sortBy}
                          onChange={onSortByChange}
                          className="min-h-11 min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg-app)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] md:min-h-9"
                        />
                        <SortDirectionButton
                          direction={sortDirection}
                          onToggle={onSortDirectionToggle}
                          className="app-header-chip min-w-11 shrink-0 rounded-xl px-3"
                        />
                      </div>
                    </div>

                    {viewMode === 'grid' && !isAndroid && (
                      <div className="px-2 pb-2">
                        <div className="mb-1.5 text-[10px] font-semibold tracking-[0.16em] text-[var(--text-muted)] uppercase">
                          Tamaño de carátulas
                        </div>
                        <select
                          value={coverSize}
                          onChange={(e) => onCoverSizeChange(e.target.value as CoverSize)}
                          aria-label="Tamaño de carátulas"
                          className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-app)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] md:min-h-9"
                        >
                          <option value="compact">Pequeñas (S)</option>
                          <option value="normal">Medianas (M)</option>
                          <option value="large">Grandes (L)</option>
                          <option value="xl">Extra grandes (XL)</option>
                        </select>
                      </div>
                    )}

                    <div className="my-1 border-t border-[var(--border)]/70" />

                    <button
                      type="button"
                      onClick={() => {
                        onToggleMoreMenu();
                        onToggleSelectionMode();
                      }}
                      className={MENU_ITEM_CLASS}
                    >
                      <SimpleIcon name="select" className="h-4 w-4 text-[var(--text-muted)]" />
                      <span className="font-medium">
                        {selectionMode ? 'Salir de selección múltiple' : 'Selección múltiple'}
                      </span>
                      {selectionMode && selectedCount > 0 && (
                        <span className="ml-auto rounded-full bg-[color-mix(in_srgb,var(--accent)_18%,transparent)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                          {selectedCount}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onToggleMoreMenu();
                        onImportClick();
                      }}
                      className={MENU_ITEM_CLASS + ' md:hidden'}
                    >
                      <SimpleIcon name="plus" className="h-4 w-4 text-[var(--accent)]" />
                      <span className="font-medium">Importar EPUB</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="relative md:ml-1">
              <button
                ref={syncBtnRef}
                type="button"
                disabled={syncing}
                onClick={onToggleSyncMenu}
                aria-label="Sincronización"
                aria-haspopup="menu"
                aria-expanded={showSyncMenu}
                data-active={showSyncMenu}
                className={`app-header-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition md:h-9 md:w-9 ${syncing ? 'animate-pulse text-[var(--accent)]' : ''}`}
                title="Sincronización"
              >
                <SimpleIcon name="cloud" />
              </button>
              {showSyncMenu && (
                <div
                  ref={syncMenuRef}
                  role="menu"
                  aria-label="Sincronización"
                  className="app-header-menu absolute top-full right-0 z-50 mt-2 w-[min(17rem,calc(100vw-1.5rem))] rounded-2xl p-2 text-xs"
                >
                  <div className="mb-1 flex items-center gap-2 px-3 py-2">
                    <span
                      className={`inline-block h-2 w-2 shrink-0 rounded-full ${syncLinked ? 'bg-green-400' : 'bg-[var(--text-muted)]'}`}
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
                          className={MENU_ITEM_CLASS}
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
                        className={MENU_ITEM_CLASS}
                      >
                        <SimpleIcon name="download" className="h-4 w-4 text-[var(--text-muted)]" />
                        <span className="font-medium">
                          {isAndroid
                            ? 'Vincular archivo de sincronización'
                            : 'Vincular archivo existente'}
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
                        className={`${MENU_ITEM_CLASS} disabled:opacity-50`}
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
                        className={MENU_ITEM_CLASS}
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
                        className={`${MENU_ITEM_CLASS} disabled:opacity-50`}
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
                    className={MENU_ITEM_CLASS}
                  >
                    <SimpleIcon name="settings" className="h-4 w-4 text-[var(--text-muted)]" />
                    <span>Configuración de sincronización</span>
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </header>
  );
}
