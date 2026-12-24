import type { BookRecord, SortDirection, SortField } from './types';

export interface SortOption {
  value: SortField;
  label: string;
  defaultDirection: SortDirection;
}

export const SORT_OPTIONS: readonly SortOption[] = [
  { value: 'updatedAt', label: 'Recientes', defaultDirection: 'desc' },
  { value: 'addedAt', label: 'Añadidos', defaultDirection: 'desc' },
  { value: 'lastOpenedAt', label: 'Último abierto', defaultDirection: 'desc' },
  { value: 'title', label: 'Título', defaultDirection: 'asc' },
  { value: 'author', label: 'Autor', defaultDirection: 'asc' },
  { value: 'progress', label: 'Progreso', defaultDirection: 'desc' },
  { value: 'readingStatus', label: 'Estado', defaultDirection: 'asc' },
  { value: 'shelves', label: 'Estantería', defaultDirection: 'asc' },
  { value: 'favorite', label: 'Favoritos', defaultDirection: 'desc' },
];

const SORT_FIELDS = new Set<SortField>(SORT_OPTIONS.map((option) => option.value));
const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true });

export function isSortField(value: unknown): value is SortField {
  return typeof value === 'string' && SORT_FIELDS.has(value as SortField);
}

export function normalizeSortField(value: unknown, fallback: SortField = 'updatedAt'): SortField {
  return isSortField(value) ? value : fallback;
}

export function getDefaultSortDirection(field: SortField): SortDirection {
  return SORT_OPTIONS.find((option) => option.value === field)?.defaultDirection ?? 'desc';
}

export function normalizeSortDirection(
  value: unknown,
  fallback: SortDirection = 'desc'
): SortDirection {
  return value === 'asc' || value === 'desc' ? value : fallback;
}

export function resolveInitialSort(
  field: unknown,
  direction: unknown
): { field: SortField; direction: SortDirection } {
  const normalizedField = normalizeSortField(field);
  return {
    field: normalizedField,
    direction: normalizeSortDirection(direction, getDefaultSortDirection(normalizedField)),
  };
}

function compareText(a: string, b: string): number {
  return collator.compare(a, b);
}

function directionSign(direction: SortDirection): 1 | -1 {
  return direction === 'asc' ? 1 : -1;
}

function parseTimestamp(value?: string): number | null {
  if (!value) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

/** Ordena valores ausentes al final sin importar la dirección elegida. */
function compareNullable<T>(
  a: T | null,
  b: T | null,
  compare: (left: T, right: T) => number,
  direction: SortDirection
): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return compare(a, b) * directionSign(direction);
}

function bookProgress(book: BookRecord): number | null {
  if (book.completed) return 100;
  const progress = Number(book.progress);
  if (!Number.isFinite(progress)) return null;
  return Math.max(0, Math.min(100, progress));
}

function readingStatusRank(book: BookRecord): number {
  const progress = bookProgress(book);
  if (book.completed || (progress !== null && progress >= 100)) return 2;
  if (progress !== null && progress > 0) return 1;
  return 0;
}

function shelfKey(book: BookRecord): string | null {
  const shelves = (Array.isArray(book.shelves) ? book.shelves : [])
    .map((shelf) => (typeof shelf === 'string' ? shelf.trim() : ''))
    .filter(Boolean)
    .sort(compareText);
  return shelves.length ? shelves.join(' / ') : null;
}

function compareByField(
  a: BookRecord,
  b: BookRecord,
  field: SortField,
  direction: SortDirection
): number {
  switch (field) {
    case 'updatedAt':
      return compareNullable(
        parseTimestamp(a.updatedAt),
        parseTimestamp(b.updatedAt),
        (left, right) => left - right,
        direction
      );
    case 'addedAt':
      return compareNullable(
        parseTimestamp(a.addedAt ?? a.updatedAt),
        parseTimestamp(b.addedAt ?? b.updatedAt),
        (left, right) => left - right,
        direction
      );
    case 'lastOpenedAt':
      return compareNullable(
        parseTimestamp(a.lastOpenedAt),
        parseTimestamp(b.lastOpenedAt),
        (left, right) => left - right,
        direction
      );
    case 'title':
      return compareText(a.title ?? '', b.title ?? '') * directionSign(direction);
    case 'author':
      return compareText(a.author ?? '', b.author ?? '') * directionSign(direction);
    case 'progress':
      return compareNullable(bookProgress(a), bookProgress(b), (left, right) => left - right, direction);
    case 'readingStatus':
      return (readingStatusRank(a) - readingStatusRank(b)) * directionSign(direction);
    case 'shelves':
      return compareNullable(shelfKey(a), shelfKey(b), compareText, direction);
    case 'favorite':
      return (Number(Boolean(a.favorite)) - Number(Boolean(b.favorite))) * directionSign(direction);
  }
}

function compareTieBreakers(a: BookRecord, b: BookRecord, field: SortField): number {
  if (field !== 'title') {
    const byTitle = compareText(a.title ?? '', b.title ?? '');
    if (byTitle !== 0) return byTitle;
  }
  const byAuthor = compareText(a.author ?? '', b.author ?? '');
  if (byAuthor !== 0) return byAuthor;
  const byId = compareText(a.id ?? '', b.id ?? '');
  if (byId !== 0) return byId;
  return compareText(a.bookHash ?? '', b.bookHash ?? '');
}

export function sortBooks(
  books: readonly BookRecord[],
  field: SortField,
  direction: SortDirection
): BookRecord[] {
  return [...books].sort((a, b) => {
    const primary = compareByField(a, b, field, direction);
    if (primary !== 0) return primary;
    return compareTieBreakers(a, b, field);
  });
}
