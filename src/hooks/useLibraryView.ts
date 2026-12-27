import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  type NavKey,
  type SettingsSection,
} from '../constants/appConfig';
import {
  getDefaultSortDirection,
  normalizeSortDirection,
  normalizeSortField,
  sortBooks,
} from '../librarySort';
import {
  loadRailExpandedPreference,
  loadSelectedShelfPreference,
  loadSortDirectionPreference,
  loadSortPreference,
  saveRailExpandedPreference,
  saveSelectedShelfPreference,
  saveSortDirectionPreference,
  saveSortPreference,
} from '../storage';
import type { BookRecord, LibraryTab, SortDirection, SortField } from '../types';

interface UseLibraryViewOptions {
  activeBooks: BookRecord[];
  customShelves: string[];
  hideCompletedBooks: boolean;
}

export function useLibraryView({
  activeBooks,
  customShelves,
  hideCompletedBooks,
}: UseLibraryViewOptions) {
  const [tab, setTab] = useState<LibraryTab>('home');
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('reader');
  const [selectedShelf, setSelectedShelf] = useState<string>(() =>
    loadSelectedShelfPreference('Todas')
  );
  const [sortBy, setSortBy] = useState<SortField>(() =>
    normalizeSortField(loadSortPreference<SortField>('title'), 'title')
  );
  const [sortDirection, setSortDirection] = useState<SortDirection>(() => {
    const field = normalizeSortField(loadSortPreference<SortField>('title'), 'title');
    return normalizeSortDirection(
      loadSortDirectionPreference(getDefaultSortDirection(field)),
      getDefaultSortDirection(field)
    );
  });
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [completedOnly, setCompletedOnly] = useState(false);
  const [railExpanded, setRailExpanded] = useState(() => loadRailExpandedPreference(true));
  const [shelvesExpanded, setShelvesExpanded] = useState(true);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedBookIds, setSelectedBookIds] = useState<string[]>([]);
  const [bulkShelfName, setBulkShelfName] = useState('');

  const recentBooks = useMemo(
    () =>
      activeBooks
        .filter(
          (b) =>
            Boolean(b.lastOpenedAt) ||
            b.progress > 0 ||
            Boolean(b.locatorCfi) ||
            Boolean(b.pinned)
        )
        .filter((b) => !hideCompletedBooks || !b.completed)
        .sort((a, b) => {
          const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
          if (pinDiff !== 0) return pinDiff;
          const aTime = Date.parse(a.lastOpenedAt ?? '') || Date.parse(a.updatedAt) || 0;
          const bTime = Date.parse(b.lastOpenedAt ?? '') || Date.parse(b.updatedAt) || 0;
          return bTime - aTime;
        }),
    [activeBooks, hideCompletedBooks]
  );

  const favoriteBooks = useMemo(
    () =>
      activeBooks
        .filter((b) => Boolean(b.favorite))
        .filter((b) => !hideCompletedBooks || !b.completed),
    [activeBooks, hideCompletedBooks]
  );

  const [recentlyAddedCutoff] = useState(() => Date.now() - 5 * 24 * 60 * 60 * 1000);
  const recentlyAddedBooks = useMemo(
    () =>
      [...activeBooks]
        .filter((b) => !hideCompletedBooks || !b.completed)
        .filter((b) => {
          const addedAt = Date.parse(b.addedAt ?? b.updatedAt ?? '');
          return Number.isFinite(addedAt) && addedAt >= recentlyAddedCutoff;
        })
        .sort((a, b) => (Date.parse(b.addedAt ?? b.updatedAt ?? '') || 0) - (Date.parse(a.addedAt ?? a.updatedAt ?? '') || 0)),
    [activeBooks, hideCompletedBooks, recentlyAddedCutoff]
  );

  const completedBooks = useMemo(
    () => activeBooks.filter((b) => Boolean(b.completed)),
    [activeBooks]
  );

  const allShelves = useMemo(() => {
    const set = new Set<string>(customShelves);
    activeBooks.forEach((b) => b.shelves.forEach((s) => set.add(s)));
    return Array.from(set);
  }, [customShelves, activeBooks]);

  const sortBookList = useCallback(
    (list: BookRecord[]) => sortBooks(list, sortBy, sortDirection),
    [sortBy, sortDirection]
  );

  const handleSortByChange = useCallback((nextSort: SortField) => {
    setSortBy(nextSort);
  }, []);

  const toggleSortDirection = useCallback(() => {
    setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
  }, []);

  const matchesLibraryFilters = useCallback(
    (b: BookRecord, q: string) => {
      if (favoritesOnly && !b.favorite) return false;
      if (tab === 'completed' || completedOnly) {
        if (!b.completed) return false;
      } else if (hideCompletedBooks && b.completed) {
        return false;
      }
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.shelves.some((s) => s.toLowerCase().includes(q))
      );
    },
    [favoritesOnly, completedOnly, hideCompletedBooks, tab]
  );

  const visibleBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = activeBooks.filter((b) => {
      if (!matchesLibraryFilters(b, q)) return false;
      if (tab === 'shelves' && selectedShelf !== 'Todas' && !b.shelves.includes(selectedShelf)) {
        return false;
      }
      return true;
    });
    return sortBookList(list);
  }, [activeBooks, tab, selectedShelf, searchQuery, sortBookList, matchesLibraryFilters]);

  const groupedShelves = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const groups: Array<{ name: string; books: BookRecord[] }> = allShelves.map((shelf) => ({
      name: shelf,
      books: sortBookList(
        activeBooks.filter((b) => b.shelves.includes(shelf) && matchesLibraryFilters(b, q))
      ),
    }));

    const unassigned = sortBookList(
      activeBooks.filter(
        (b) => (!b.shelves || b.shelves.length === 0) && matchesLibraryFilters(b, q)
      )
    );
    if (unassigned.length > 0) {
      groups.push({ name: 'Sin estantería', books: unassigned });
    }
    return groups;
  }, [activeBooks, allShelves, searchQuery, sortBookList, matchesLibraryFilters]);

  const toggleBookSelection = useCallback((bookId: string) => {
    setSelectedBookIds((prev) =>
      prev.includes(bookId) ? prev.filter((id) => id !== bookId) : [...prev, bookId]
    );
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedBookIds([]);
    setSelectionMode(false);
  }, []);

  const toggleFavoritesFilter = () => {
    setFavoritesOnly((v) => !v);
    setCompletedOnly(false);
  };

  const toggleCompletedFilter = () => {
    setCompletedOnly((v) => !v);
    setFavoritesOnly(false);
  };

  const selectNav = (key: NavKey) => {
    if (key === 'favorites') {
      setFavoritesOnly(true);
      setCompletedOnly(false);
      setTab('all');
    } else {
      setFavoritesOnly(false);
      setCompletedOnly(false);
      setTab(key);
      if (key === 'shelves') {
        setShelvesExpanded(true);
      }
    }
    setRailExpanded(false);
    setSelectedBookIds([]);
  };

  const headerTitle =
    tab === 'home'
      ? 'Lecturas recientes'
      : tab === 'shelves'
        ? selectedShelf === 'Todas'
          ? 'Estanterías'
          : `Estantería · ${selectedShelf}`
        : tab === 'completed'
          ? `Completados (${completedBooks.length})`
          : tab === 'settings'
            ? 'Configuración'
            : favoritesOnly
              ? 'Libros favoritos'
              : completedOnly
                ? 'Libros completados'
                : 'Todos los libros';

  useEffect(() => saveSortPreference(sortBy), [sortBy]);
  useEffect(() => saveSortDirectionPreference(sortDirection), [sortDirection]);
  useEffect(() => saveSelectedShelfPreference(selectedShelf), [selectedShelf]);
  useEffect(() => saveRailExpandedPreference(railExpanded), [railExpanded]);

  return {
    tab,
    setTab,
    settingsSection,
    setSettingsSection,
    selectedShelf,
    setSelectedShelf,
    sortBy,
    setSortBy,
    sortDirection,
    setSortDirection,
    searchOpen,
    setSearchOpen,
    searchQuery,
    setSearchQuery,
    favoritesOnly,
    setFavoritesOnly,
    completedOnly,
    setCompletedOnly,
    railExpanded,
    setRailExpanded,
    shelvesExpanded,
    setShelvesExpanded,
    selectionMode,
    setSelectionMode,
    selectedBookIds,
    setSelectedBookIds,
    bulkShelfName,
    setBulkShelfName,
    recentBooks,
    favoriteBooks,
    recentlyAddedBooks,
    completedBooks,
    allShelves,
    sortBookList,
    handleSortByChange,
    toggleSortDirection,
    visibleBooks,
    groupedShelves,
    toggleBookSelection,
    clearSelection,
    toggleFavoritesFilter,
    toggleCompletedFilter,
    selectNav,
    headerTitle,
  };
}
