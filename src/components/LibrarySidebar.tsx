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

  const shelfCount =
    activeBooks.filter((b) => !hideCompletedBooks || !b.completed).length;

  return (
    <>
      <aside
        style={{ width: railExpanded ? 240 : 68, minWidth: railExpanded ? 240 : 68 }}
        className="desktop-sidebar no-scrollbar hidden h-full shrink-0 flex-col justify-between overflow-y-auto transition-[width] duration-150 md:flex"
      >
        <div className="flex flex-col gap-1 px-3 py-3.5">
          {railExpanded && (
            <div className="sidebar-section-label px-2.5 pb-2 text-[10px] font-semibold tracking-[0.2em] text-[var(--text-muted)] uppercase">
              Explorar
            </div>
          )}
          {TOP_NAV.map((item) => {
            const active = isNavActive(item.key);
            return (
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
                  aria-current={active ? 'page' : undefined}
                  data-active={active}
                  className={`sidebar-nav ${active ? 'sidebar-nav-active' : ''} ${
                    railExpanded ? '' : 'justify-center px-0'
                  }`}
                >
                  <SimpleIcon name={item.icon} className="h-[19px] w-[19px] shrink-0" />
                  {railExpanded && (
                    <>
                      <span className="min-w-0 flex-1 truncate text-[13px] font-medium">
                        {item.label}
                      </span>
                      {item.key === 'shelves' && (
                        <SimpleIcon
                          name="chevron"
                          className={`h-3.5 w-3.5 shrink-0 opacity-60 transition-transform duration-150 ${
                            shelvesExpanded ? 'rotate-90' : ''
                          }`}
                        />
                      )}
                    </>
                  )}
                </button>

                {item.key === 'shelves' && railExpanded && shelvesExpanded && (
                  <div className="sidebar-shelves mx-1 mt-1.5 space-y-0.5 rounded-xl p-1.5 text-xs">
                    {allShelves.length === 0 ? (
                      <div className="px-2 py-1.5 text-[11px] text-[var(--text-muted)]">
                        Sin estanterías
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onSelectShelf('Todas')}
                          className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left transition ${
                            tab === 'shelves' && selectedShelf === 'Todas'
                              ? 'sidebar-shelf-active bg-[color-mix(in_srgb,var(--accent)_16%,transparent)] font-semibold text-[var(--accent)]'
                              : 'text-[var(--text-muted)] hover:bg-[color-mix(in_srgb,var(--text-primary)_6%,transparent)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <span className="truncate">Todas</span>
                          <span className="sidebar-count">{shelfCount}</span>
                        </button>

                        {allShelves.map((shelf) => {
                          const count = activeBooks.filter(
                            (b) =>
                              (!hideCompletedBooks || !b.completed) &&
                              b.shelves.includes(shelf)
                          ).length;
                          const selected = tab === 'shelves' && selectedShelf === shelf;
                          return (
                            <div
                              key={shelf}
                              className={`group/shelf flex w-full items-center rounded-lg transition ${
                                selected
                                  ? 'sidebar-shelf-active bg-[color-mix(in_srgb,var(--accent)_16%,transparent)] font-semibold text-[var(--accent)]'
                                  : 'text-[var(--text-muted)] hover:bg-[color-mix(in_srgb,var(--text-primary)_6%,transparent)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => onSelectShelf(shelf)}
                                className="flex min-w-0 flex-1 items-center justify-between gap-2 px-2 py-1.5 text-left"
                              >
                                <span className="truncate">{shelf}</span>
                                <span className="sidebar-count">{count}</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteShelf(shelf);
                                }}
                                title={`Eliminar estantería "${shelf}"`}
                                aria-label={`Eliminar estantería ${shelf}`}
                                className="mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] opacity-0 transition hover:bg-red-500/15 hover:text-red-400 group-hover/shelf:opacity-100 focus-visible:opacity-100"
                              >
                                <SimpleIcon name="close" className="h-3 w-3" />
                              </button>
                            </div>
                          );
                        })}
                      </>
                    )}

                    <div className="flex items-center gap-1.5 px-0.5 pt-1.5">
                      <input
                        type="text"
                        value={newShelfName}
                        onChange={(e) => onNewShelfNameChange(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') onCreateShelf();
                        }}
                        placeholder="Nueva estantería..."
                        aria-label="Nueva estantería"
                        className="min-h-8 min-w-0 flex-1 rounded-lg border border-[var(--border)]/80 bg-[var(--bg-app)]/70 px-2.5 py-1 text-[11px] outline-none transition placeholder:text-[var(--text-muted)]/70 focus:border-[var(--accent)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--accent)_16%,transparent)]"
                      />
                      <button
                        type="button"
                        onClick={onCreateShelf}
                        title="Crear estantería"
                        aria-label="Crear estantería"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-black transition hover:brightness-110 active:scale-95"
                      >
                        <SimpleIcon name="plus" className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          <div className="mx-2 my-1.5 h-px bg-[color-mix(in_srgb,var(--border)_70%,transparent)]" />

          <button
            type="button"
            onClick={onSelectCompleted}
            title="Completados"
            aria-current={tab === 'completed' ? 'page' : undefined}
            data-active={tab === 'completed'}
            className={`sidebar-nav ${tab === 'completed' ? 'sidebar-nav-active' : ''} ${
              railExpanded ? '' : 'justify-center px-0'
            }`}
          >
            <SimpleIcon name="check" className="h-[19px] w-[19px] shrink-0" />
            {railExpanded && (
              <>
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium">
                  Completados
                </span>
                <span className="sidebar-count">{completedCount}</span>
              </>
            )}
          </button>
        </div>

        <div className="mt-2 border-t border-[color-mix(in_srgb,var(--border)_70%,transparent)] px-3 py-3">
          {railExpanded && (
            <div className="sidebar-section-label px-2.5 pb-2 text-[10px] font-semibold tracking-[0.2em] text-[var(--text-muted)] uppercase">
              Sistema
            </div>
          )}
          <button
            type="button"
            onClick={onSelectSettings}
            title="Configuración"
            aria-current={tab === 'settings' ? 'page' : undefined}
            data-active={tab === 'settings'}
            className={`sidebar-nav ${tab === 'settings' ? 'sidebar-nav-active' : ''} ${
              railExpanded ? '' : 'justify-center px-0'
            }`}
          >
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition ${tab === 'settings' ? 'bg-[color-mix(in_srgb,var(--accent)_16%,transparent)] text-[var(--accent)]' : 'bg-[color-mix(in_srgb,var(--text-primary)_5%,transparent)] text-[var(--text-muted)]'}`}>
              <SimpleIcon name="settings" className="h-[18px] w-[18px]" />
            </span>
            {railExpanded && (
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium">Configuración</span>
                <span className="block truncate text-[11px] text-[var(--text-muted)]">Preferencias y sincronización</span>
              </span>
            )}
          </button>
        </div>
      </aside>

      <nav aria-label="Navegación principal" className="mobile-bottom-nav fixed inset-x-0 bottom-0 z-30 flex items-stretch border-t border-[var(--border)]/80 bg-[color-mix(in_srgb,var(--bg-surface)_88%,transparent)] px-2 pt-1.5 backdrop-blur-xl md:hidden" style={{ paddingBottom: 'max(0.35rem, env(safe-area-inset-bottom, 0px))' }}>
        {[
          { key: 'home' as const, icon: 'home' as const, label: 'Inicio', active: tab === 'home', onClick: () => onSelectNav('home') },
          { key: 'all' as const, icon: 'books' as const, label: 'Biblioteca', active: tab === 'all' && !favoritesOnly, onClick: () => onSelectNav('all') },
          { key: 'shelves' as const, icon: 'shelves' as const, label: 'Estanterías', active: tab === 'shelves', onClick: () => onSelectNav('shelves') },
          { key: 'settings' as const, icon: 'settings' as const, label: 'Ajustes', active: tab === 'settings', onClick: onSelectSettings },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={item.onClick}
            aria-current={item.active ? 'page' : undefined}
            className={`mx-0.5 flex min-h-[3.5rem] flex-1 flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 transition ${
              item.active
                ? 'bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[var(--accent)] shadow-[inset_0_1px_0_color-mix(in_srgb,white_7%,transparent)]'
                : 'text-[var(--text-muted)] active:bg-[color-mix(in_srgb,var(--text-primary)_6%,transparent)]'
            }`}
          >
            <SimpleIcon name={item.icon} className="h-[22px] w-[22px]" />
            <span className={`text-[10px] sm:text-[11px] ${item.active ? 'font-semibold' : 'font-medium'}`}>{item.label}</span>
          </button>
        ))}
      </nav>
    </>
  );
}