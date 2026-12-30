import { describe, expect, it } from 'vitest';
import { normalizeAppearanceMode } from './appearance';
import { normalizeDictionaryWord } from './dictionaryLookup';

describe('normalizeDictionaryWord', () => {
  it('normaliza mayúsculas, acentos y puntuación en los bordes', () => {
    expect(normalizeDictionaryWord('  ¡Japonés! ')).toEqual({
      word: 'japonés',
      wordNorm: 'japones',
    });
  });

  it('acepta una sola letra como palabra', () => {
    expect(normalizeDictionaryWord('A')).toEqual({ word: 'a', wordNorm: 'a' });
  });

  it('acepta espacios y los elimina para facilitar la selección', () => {
    expect(normalizeDictionaryWord('  hola  ')).toEqual({ word: 'hola', wordNorm: 'hola' });
    expect(normalizeDictionaryWord('ho la')).toEqual({ word: 'hola', wordNorm: 'hola' });
    expect(normalizeDictionaryWord('dos\nlíneas')).toEqual({ word: 'doslíneas', wordNorm: 'doslineas' });
  });

  it('rechaza selecciones sin letras ni números', () => {
    expect(normalizeDictionaryWord('...')).toBeNull();
    expect(normalizeDictionaryWord('   ')).toBeNull();
  });
});

describe('normalizeAppearanceMode', () => {
  it('usa el modo clásico por defecto y acepta editorial (incluido el antiguo modern)', () => {
    expect(normalizeAppearanceMode('editorial')).toBe('editorial');
    expect(normalizeAppearanceMode('modern')).toBe('editorial');
    expect(normalizeAppearanceMode('classic')).toBe('classic');
    expect(normalizeAppearanceMode('otro')).toBe('classic');
    expect(normalizeAppearanceMode(undefined)).toBe('classic');
  });
});
