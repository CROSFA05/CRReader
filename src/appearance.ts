import { SETTINGS_STORAGE_KEY } from './constants/appConfig';
import type { AppearanceMode } from './types';

export function normalizeAppearanceMode(value: unknown): AppearanceMode {
  return value === 'editorial' || value === 'modern' ? 'editorial' : 'classic';
}

export function loadStoredAppearanceMode(): AppearanceMode {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return 'classic';
    const parsed = JSON.parse(raw) as { appearanceMode?: unknown } | null;
    return normalizeAppearanceMode(parsed?.appearanceMode);
  } catch {
    return 'classic';
  }
}

export function applyAppearanceMode(mode: AppearanceMode): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.appearance = normalizeAppearanceMode(mode);
}
