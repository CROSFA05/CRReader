import { describe, expect, it } from 'vitest';
import { normalizeChromeColor } from './windowChrome';

describe('normalizeChromeColor', () => {
  it('normaliza colores hexadecimales de 3 y 6 dígitos', () => {
    expect(normalizeChromeColor('#abc')).toBe('#aabbcc');
    expect(normalizeChromeColor('#17181D')).toBe('#17181d');
  });

  it('descarta el canal alfa en hexadecimal de 8 dígitos', () => {
    expect(normalizeChromeColor('#17181dcc')).toBe('#17181d');
  });

  it('convierte rgb y rgba a hexadecimal', () => {
    expect(normalizeChromeColor('rgb(23, 24, 29)')).toBe('#17181d');
    expect(normalizeChromeColor('rgba(240, 236, 228, 0.8)')).toBe('#f0ece4');
  });

  it('rechaza valores inválidos o vacíos', () => {
    expect(normalizeChromeColor('')).toBeNull();
    expect(normalizeChromeColor('  ')).toBeNull();
    expect(normalizeChromeColor('transparent')).toBeNull();
    expect(normalizeChromeColor(null)).toBeNull();
  });
});
