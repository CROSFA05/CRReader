import { describe, expect, it } from 'vitest';
import {
  getDefaultSortDirection,
  normalizeSortDirection,
  normalizeSortField,
  resolveInitialSort,
  sortBooks,
} from './librarySort';
import type { BookRecord } from './types';

function makeBook(overrides: Partial<BookRecord> & Pick<BookRecord, 'id'>): BookRecord {
  const { id, ...rest } = overrides;
  return {
    id,
    bookHash: `hash-${id}`,
    title: 'Sin título',
    author: 'Anónimo',
    shelves: [],
    favorite: false,
    progress: 0,
    chapterIndex: 0,
    locatorCfi: '',
    completed: false,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...rest,
  };
}

const books = [
  makeBook({
    id: 'b',
    title: 'Ballena',
    author: 'Zoe',
    shelves: ['Poesía'],
    progress: 25,
    addedAt: '2026-01-02T00:00:00.000Z',
    updatedAt: '2026-01-05T00:00:00.000Z',
    lastOpenedAt: '2026-01-06T00:00:00.000Z',
  }),
  makeBook({
    id: 'a',
    title: 'abeja',
    author: 'Ana',
    shelves: [],
    progress: 100,
    completed: true,
    favorite: true,
    addedAt: '2026-01-03T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    lastOpenedAt: '2026-01-04T00:00:00.000Z',
  }),
  makeBook({
    id: 'c',
    title: 'Cielo',
    author: 'Ana',
    shelves: ['Novela', 'Clásicos'],
    progress: 0,
    addedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-03T00:00:00.000Z',
  }),
];

const ids = (list: BookRecord[]) => list.map((book) => book.id);

describe('librarySort', () => {
  it('ordena títulos y autores en ambos sentidos', () => {
    expect(ids(sortBooks(books, 'title', 'asc'))).toEqual(['a', 'b', 'c']);
    expect(ids(sortBooks(books, 'title', 'desc'))).toEqual(['c', 'b', 'a']);
    expect(ids(sortBooks(books, 'author', 'asc'))).toEqual(['a', 'c', 'b']);
    expect(ids(sortBooks(books, 'author', 'desc'))).toEqual(['b', 'a', 'c']);
  });

  it('ordena fechas de modificación, alta y última apertura', () => {
    expect(ids(sortBooks(books, 'updatedAt', 'desc'))).toEqual(['b', 'c', 'a']);
    expect(ids(sortBooks(books, 'updatedAt', 'asc'))).toEqual(['a', 'c', 'b']);
    expect(ids(sortBooks(books, 'addedAt', 'desc'))).toEqual(['a', 'b', 'c']);
    expect(ids(sortBooks(books, 'addedAt', 'asc'))).toEqual(['c', 'b', 'a']);
    expect(ids(sortBooks(books, 'lastOpenedAt', 'desc'))).toEqual(['b', 'a', 'c']);
    expect(ids(sortBooks(books, 'lastOpenedAt', 'asc'))).toEqual(['a', 'b', 'c']);
  });

  it('mantiene las fechas ausentes al final en ambos sentidos', () => {
    const withoutLastOpen = [
      makeBook({ id: 'sin', lastOpenedAt: undefined }),
      makeBook({ id: 'viejo', lastOpenedAt: '2026-01-01T00:00:00.000Z' }),
      makeBook({ id: 'nuevo', lastOpenedAt: '2026-02-01T00:00:00.000Z' }),
    ];
    expect(ids(sortBooks(withoutLastOpen, 'lastOpenedAt', 'desc'))).toEqual([
      'nuevo',
      'viejo',
      'sin',
    ]);
    expect(ids(sortBooks(withoutLastOpen, 'lastOpenedAt', 'asc'))).toEqual([
      'viejo',
      'nuevo',
      'sin',
    ]);
  });

  it('ordena progreso, estado de lectura y favoritos', () => {
    expect(ids(sortBooks(books, 'progress', 'desc'))).toEqual(['a', 'b', 'c']);
    expect(ids(sortBooks(books, 'progress', 'asc'))).toEqual(['c', 'b', 'a']);
    expect(ids(sortBooks(books, 'readingStatus', 'asc'))).toEqual(['c', 'b', 'a']);
    expect(ids(sortBooks(books, 'readingStatus', 'desc'))).toEqual(['a', 'b', 'c']);
    expect(ids(sortBooks(books, 'favorite', 'desc'))).toEqual(['a', 'b', 'c']);
    expect(ids(sortBooks(books, 'favorite', 'asc'))).toEqual(['b', 'c', 'a']);
  });

  it('ordena por estantería y deja sin estantería al final', () => {
    expect(ids(sortBooks(books, 'shelves', 'asc'))).toEqual(['c', 'b', 'a']);
    expect(ids(sortBooks(books, 'shelves', 'desc'))).toEqual(['b', 'c', 'a']);
  });

  it('usa título como desempate estable sin alterar el orden solicitado', () => {
    const sameAuthor = [
      makeBook({ id: '2', title: 'Zeta', author: 'Ana' }),
      makeBook({ id: '1', title: 'Alfa', author: 'Ana' }),
    ];
    expect(ids(sortBooks(sameAuthor, 'author', 'desc'))).toEqual(['1', '2']);
  });

  it('propone una dirección inicial por criterio y normaliza preferencias', () => {
    expect(getDefaultSortDirection('title')).toBe('asc');
    expect(getDefaultSortDirection('updatedAt')).toBe('desc');
    expect(getDefaultSortDirection('addedAt')).toBe('desc');
    expect(normalizeSortField('lastOpenedAt')).toBe('lastOpenedAt');
    expect(normalizeSortField('desconocido')).toBe('updatedAt');
    expect(normalizeSortDirection('asc')).toBe('asc');
    expect(normalizeSortDirection('otra', 'desc')).toBe('desc');
  });

  it('la dirección inicial respeta el criterio guardado si no hay dirección guardada', () => {
    expect(resolveInitialSort('title', null)).toEqual({ field: 'title', direction: 'asc' });
    expect(resolveInitialSort('title', 'desc')).toEqual({ field: 'title', direction: 'desc' });
    expect(resolveInitialSort('updatedAt', undefined)).toEqual({
      field: 'updatedAt',
      direction: 'desc',
    });
    expect(resolveInitialSort('desconocido', 'asc')).toEqual({
      field: 'updatedAt',
      direction: 'asc',
    });
  });
});
