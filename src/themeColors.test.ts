import { describe, expect, it } from 'vitest';
import {
  contrastLevel,
  contrastRatio,
  hexToHsv,
  hsvToHex,
  normalizeHexColor,
  readableTextColor,
} from './themeColors';

describe('themeColors', () => {
  it('normaliza colores hex válidos y rechaza inválidos', () => {
    expect(normalizeHexColor('#ABC')).toBe('#aabbcc');
    expect(normalizeHexColor('e3b362')).toBe('#e3b362');
    expect(normalizeHexColor('#12345')).toBeNull();
    expect(normalizeHexColor('nope')).toBeNull();
  });

  it('convierte hex a HSV y de vuelta sin perder el color', () => {
    for (const color of ['#e3b362', '#111215', '#ffffff', '#000000', '#3d6b8c']) {
      expect(hsvToHex(hexToHsv(color))).toBe(color);
    }
  });

  it('calcula contraste y elige texto legible', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 0);
    expect(readableTextColor('#ffffff')).toBe('#111111');
    expect(readableTextColor('#111215')).toBe('#ffffff');
  });

  it('clasifica el contraste según el mínimo exigido', () => {
    expect(contrastLevel(8, 4.5)).toEqual({ label: 'Excelente', tone: 'good' });
    expect(contrastLevel(4.6, 4.5)).toEqual({ label: 'Bien', tone: 'good' });
    expect(contrastLevel(3.5, 4.5)).toEqual({ label: 'Mejorable', tone: 'warn' });
    expect(contrastLevel(2, 4.5)).toEqual({ label: 'Bajo', tone: 'bad' });
    expect(contrastLevel(3.1, 3)).toEqual({ label: 'Bien', tone: 'good' });
  });
});
