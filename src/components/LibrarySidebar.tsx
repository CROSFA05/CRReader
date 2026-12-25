import type { NavKey } from '../constants/appConfig';
import type { BookRecord, LibraryTab } from '../types';
import { SimpleIcon, type IconName } from './Icons';

const TOP_NAV: Array<{ key: NavKey; icon: IconName; label: string }> = [
  { key: 'home', icon: 'home', label: 'Inicio' },
  { key: 'all', icon: 'books', label: 'Biblioteca' },
  { key: 'shelves', icon: 'shelves', label: 'Estanterías' },
  { key: 'favorites', icon: 'heart', label: 'Favoritos' },
];

interface LibrarySidebarProps {
  railExpanded: boolean;
  shelvesExpanded: boolean;
  tab: LibraryTab;
  favoritesOnly: boolean;
  selectedShelf: string;
  allShelves: string[];
  activeBooks: BookRecord[];
  completedCount: number;
  hideCompletedBooks: boolean;
  newShelfName: string;
  onToggleShelvesExpanded: () => void;
  onSelectNav: (key: NavKey) => void;
  onSelectShelf: (shelf: string) => void;
  onDeleteShelf: (shelf: string) => void;
  onNewShelfNameChange: (value: string) => void;
  onCreateShelf: () => void;
  onSelectCompleted: () => void;
  onSelectSettings: () => void;
}

export function LibrarySidebar({
  railExpanded,
  shelvesExpanded,
  tab,
  favoritesOnly,
  selectedShelf,
  allShelves,
  activeBooks,
  completedCount,
  hideCompletedBooks,
  newShelfName,
  onToggleShelvesExpanded,
  onSelectNav,
  onSelectShelf,
  onDeleteShelf,
  onNewShelfNameChange,
  onCreateShelf,
  onSelectCompleted,
  onSelectSettings,
}: LibrarySidebarProps) {
  const isNavActive = (key: NavKey) =>
    key === 'favorites' ? favoritesOnly && tab === 'all' : tab === key && !favoritesOnly;

  return (
    <>
      {/* ===== Sidebar escritorio (>= md) ===== */}
      <aside
        style={{ width: railExpanded ? 236 : 56, minWidth: railExpanded ? 236 : 56 }}
        className="no-scrollbar hidden h-full shrink-0 flex-col justify-between overflow-y-auto border-r border-[var(--border)] bg-[var(--bg-surface)] transition-[width] duration-150 md:flex"
      >
        <div className="py-1.5">
          {TOP_NAV.map((item) => (
            <div key={item.key}>
              <button
                type="button"
                onClick={() => {
                  if (item.key === 'shelves' && tab === 'shelves' && railExpanded) {
                    onToggleShelvesExpanded();
                  } else {
                    onSelectNav(item.key);
                  }
                }}
                title={item.label}
                className={`flex h-10 w-full items-center ${
                  railExpanded ? 'justify-between px-3' : 'justify-center'
                } transition ${
                  isNavActive(item.key)
                    ? 'border-l-2 border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                    : 'text-[var(--text-muted)] hover:bg-white/5 hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <SimpleIcon name={item.icon} className="h-5 w-5 shrink-0" />
                  {railExpanded && <span className="text-sm">{item.label}</span>}
                </span>
                {railExpanded && item.key === 'shelves' && (
                  <span className="text-xs opacity-75">{shelvesExpanded ? '▾' : '▸'}</span>
                )}
              </button>

              {item.key === 'shelves' && railExpanded && shelvesExpanded && (
                <div className="space-y-1 border-y border-[var(--border)]/60 bg-black/15 py-2 pr-2 pl-7 text-xs">
                  {allShelves.length === 0 ? (
                    <div className="px-2 py-1.5 text-[11px] text-[var(--text-muted)]">
                      Sin estanterías
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onSelectShelf('Todas')}
                        className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left transition ${
                          tab === 'shelves' && selectedShelf === 'Todas'
                            ? 'bg-[var(--accent)]/20 font-semibold text-[var(--accent)]'
                            : 'text-[var(--text-muted)] hover:bg-white/5 hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span>Todas</span>
                        <span>
                          {
                            activeBooks.filter((b) => !hideCompletedBooks || !b.completed)
                              .length
                          }
                        </span>
                      </button>

                      {allShelves.map((shelf) => {
                        const count = activeBooks.filter(
                          (b) =>
                            (!hideCompletedBooks || !b.completed) && b.shelves.includes(shelf)
                        ).length;
                        return (
                          <div
                            key={shelf}
                            className={`group flex w-full items-center rounded-md transition ${
                              tab === 'shelves' && selectedShelf === shelf
                                ? 'bg-[var(--accent)]/20 font-semibold text-[var(--accent)]'
                                : 'text-[var(--text-muted)] hover:bg-white/5 hover:text-[var(--text-primary)]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => onSelectShelf(shelf)}
                              className="flex min-w-0 flex-1 items-center justify-between px-2 py-1.5 text-left"
                            >
                              <span className="truncate">{shelf}</span>
                              <span className="ml-2 shrink-0">{count}</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteShelf(shelf);
                              }}
                              title={`Eliminar estantería "${shelf}"`}
                              aria-label={`Eliminar estantería ${shelf}`}
                              className="mr-1 rounded px-1 py-0.5 text-[10px] opacity-60 transition hover:bg-red-500/20 hover:text-red-300 group-hover:opacity-100"
                            >
                              ✕
                            </button>
                          </div>
                        );
                      })}
                    </>
                  )}

                  <div className="mt-1.5 flex items-center gap-1 pt-1">
                    <input
                      type="text"
                      value={newShelfName}
                      onChange={(e) => onNewShelfNameChange(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') onCreateShelf();
                      }}
                      placeholder="Nueva..."
                      className="min-w-0 flex-1 rounded border border-[var(--border)] bg-[var(--bg-app)] px-2 py-1 text-[11px] outline-none focus:border-[var(--accent)]"
                    />
                    <button
                      type="button"
                      onClick={onCreateShelf}
                      className="rounded bg-[var(--accent)] px-2 py-1 text-[11px] font-semibold text-black"
                      title="Crear estantería"
                    >
                      +
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}

          <button
            type="button"
            onClick={onSelectCompleted}
            title="Completados"
            className={`flex h-10 w-full items-center ${
              railExpanded ? 'justify-between px-3' : 'justify-center'
            } transition ${
              tab === 'completed'
                ? 'border-l-2 border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                : 'text-[var(--text-muted)] hover:bg-white/5 hover:text-[var(--text-primary)]'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <SimpleIcon name="check" className="h-5 w-5 shrink-0" />
              {railExpanded && <span className="text-sm">Completados</span>}
            </span>
            {railExpanded && <span className="text-xs opacity-75">{completedCount}</span>}
          </button>
        </div>

        <div className="border-t border-[var(--border)] py-1.5">
          <button
            type="button"
            onClick={onSelectSettings}
            title="Configuración"
            className={`flex h-10 w-full items-center ${
              railExpanded ? 'gap-2.5 px-3' : 'justify-center'
            } transition ${
              tab === 'settings'
                ? 'border-l-2 border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                : 'text-[var(--text-muted)] hover:bg-white/5 hover:text-[var(--text-primary)]'
            }`}
          >
            <SimpleIcon name="settings" className="h-5 w-5 shrink-0" />
            {railExpanded && <span className="text-sm">Configuración</span>}
          </button>
        </div>
      </aside>

      {/* ===== Barra inferior móvil (< md) ===== */}
      <nav aria-label="Navegación principal" className="mobile-bottom-nav fixed right-0 bottom-0 left-0 z-30 flex items-stretch border-t border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-surface)_94%,transparent)] backdrop-blur-md md:hidden">
        <button
          type="button"
          onClick={() => onSelectNav('home')}
          aria-current={tab === 'home' ? 'page' : undefined}
          className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-1 px-1 py-2 transition active:opacity-70 ${
            tab === 'home' ? 'bg-[var(--accent)]/10 font-semibold text-[var(--accent)]' : 'text-[var(--text-muted)]'
          }`}
        >
          <SimpleIcon name="home" className="h-6 w-6" />
          <span className="text-[11px] font-medium">Inicio</span>
        </button>
        <button
          type="button"
          onClick={() => onSelectNav('all')}
          aria-current={tab === 'all' && !favoritesOnly ? 'page' : undefined}
          className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-1 px-1 py-2 transition active:opacity-70 ${
            tab === 'all' && !favoritesOnly
              ? 'bg-[var(--accent)]/10 font-semibold text-[var(--accent)]'
              : 'text-[var(--text-muted)]'
          }`}
        >
          <SimpleIcon name="books" className="h-6 w-6" />
          <span className="text-[10px] font-medium sm:text-[11px]">Biblioteca</span>
        </button>
        <button
          type="button"
          onClick={() => onSelectNav('shelves')}
          aria-current={tab === 'shelves' ? 'page' : undefined}
          className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-1 px-1 py-2 transition active:opacity-70 ${
            tab === 'shelves' ? 'bg-[var(--accent)]/10 font-semibold text-[var(--accent)]' : 'text-[var(--text-muted)]'
          }`}
        >
          <SimpleIcon name="shelves" className="h-6 w-6" />
          <span className="text-[10px] font-medium sm:text-[11px]">Estanterías</span>
        </button>
        <button
          type="button"
          onClick={() => onSelectNav('favorites')}
          aria-current={tab === 'all' && favoritesOnly ? 'page' : undefined}
          className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-1 px-1 py-2 transition active:opacity-70 ${
            tab === 'all' && favoritesOnly
              ? 'bg-[var(--accent)]/10 font-semibold text-[var(--accent)]'
              : 'text-[var(--text-muted)]'
          }`}
        >
          <SimpleIcon name="heart" className="h-6 w-6" />
          <span className="text-[10px] font-medium sm:text-[11px]">Favoritos</span>
        </button>
        <button
          type="button"
          onClick={onSelectSettings}
          aria-current={tab === 'settings' ? 'page' : undefined}
          className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-1 px-1 py-2 transition active:opacity-70 ${
            tab === 'settings' ? 'bg-[var(--accent)]/10 font-semibold text-[var(--accent)]' : 'text-[var(--text-muted)]'
          }`}
        >
          <SimpleIcon name="settings" className="h-6 w-6" />
          <span className="text-[10px] font-medium sm:text-[11px]">Configuración</span>
        </button>
      </nav>
    </>
  );
}