import { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { BUILT_IN_THEME_META, LEGACY_THEME_MAP, type ThemeOption } from '../constants/appConfig';
import {
  loadLibraryThemeFromStorage,
  loadReaderFollowLibraryFromStorage,
  loadReaderThemeFromStorage,
  loadThemePrefsUpdatedAtFromStorage,
  saveLibraryThemeToStorage,
  saveReaderFollowLibraryToStorage,
  saveReaderThemeToStorage,
  saveThemePrefsUpdatedAtToStorage,
} from '../storage';
import type { CustomTheme, ThemeId } from '../types';
import { useEffect } from 'react';

export function useThemePreferences(customThemes: CustomTheme[], readerOpen: boolean) {
  const activeCustomThemes = useMemo(
    () => customThemes.filter((t) => !t.deletedAt),
    [customThemes]
  );
  const [libraryTheme, setLibraryTheme] = useState<ThemeId>(() => loadLibraryThemeFromStorage());
  const [readerTheme, setReaderTheme] = useState<ThemeId>(() => loadReaderThemeFromStorage());
  const [readerFollowLibrary, setReaderFollowLibrary] = useState<boolean>(() =>
    loadReaderFollowLibraryFromStorage()
  );
  const [themePrefsUpdatedAt, setThemePrefsUpdatedAt] = useState<string>(() =>
    loadThemePrefsUpdatedAtFromStorage()
  );

  const updateLibraryTheme = useCallback((id: ThemeId) => {
    setLibraryTheme(id);
    setThemePrefsUpdatedAt(new Date().toISOString());
  }, []);

  const updateReaderTheme = useCallback((id: ThemeId) => {
    setReaderTheme(id);
    setThemePrefsUpdatedAt(new Date().toISOString());
  }, []);

  const updateReaderFollowLibrary = useCallback((follow: boolean) => {
    setReaderFollowLibrary(follow);
    setThemePrefsUpdatedAt(new Date().toISOString());
  }, []);

  const themeOptions = useMemo<ThemeOption[]>(
    () => [
      ...BUILT_IN_THEME_META,
      ...activeCustomThemes.map((t) => ({ id: t.id as ThemeId, name: t.name, custom: t })),
    ],
    [activeCustomThemes]
  );

  const resolveThemeOption = useCallback(
    (id: ThemeId): ThemeOption => {
      const mapped = (LEGACY_THEME_MAP[id] ?? id) as ThemeId;
      return themeOptions.find((t) => t.id === mapped) ?? BUILT_IN_THEME_META[0];
    },
    [themeOptions]
  );

  const libraryThemeOption = useMemo(
    () => resolveThemeOption(libraryTheme),
    [libraryTheme, resolveThemeOption]
  );
  const effectiveReaderThemeId = readerFollowLibrary ? libraryTheme : readerTheme;
  const readerThemeOption = useMemo(
    () => resolveThemeOption(effectiveReaderThemeId),
    [effectiveReaderThemeId, resolveThemeOption]
  );
  const activeThemeOption = readerOpen ? readerThemeOption : libraryThemeOption;

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = activeThemeOption.id;
    const custom = activeThemeOption.custom;
    const cssVars = [
      ['--bg-app', custom?.bg],
      ['--bg-surface', custom?.surface],
      ['--bg-card', custom?.card],
      ['--text-primary', custom?.text],
      ['--text-muted', custom?.muted],
      ['--accent', custom?.accent],
      ['--border', custom?.border],
    ] as const;
    for (const [key, val] of cssVars) {
      if (val) root.style.setProperty(key, val);
      else root.style.removeProperty(key);
    }
  }, [activeThemeOption]);

  useEffect(() => saveLibraryThemeToStorage(libraryTheme), [libraryTheme]);
  useEffect(() => saveReaderThemeToStorage(readerTheme), [readerTheme]);
  useEffect(() => saveReaderFollowLibraryToStorage(readerFollowLibrary), [readerFollowLibrary]);
  useEffect(() => saveThemePrefsUpdatedAtToStorage(themePrefsUpdatedAt), [themePrefsUpdatedAt]);

  return {
    activeCustomThemes,
    libraryTheme,
    setLibraryTheme,
    readerTheme,
    setReaderTheme,
    readerFollowLibrary,
    setReaderFollowLibrary,
    themePrefsUpdatedAt,
    setThemePrefsUpdatedAt,
    updateLibraryTheme,
    updateReaderTheme,
    updateReaderFollowLibrary,
    themeOptions,
    resolveThemeOption,
    libraryThemeOption,
    readerThemeOption,
    activeThemeOption,
  };
}
