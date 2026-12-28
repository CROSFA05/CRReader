import { describe, expect, it } from 'vitest';
import { compareVersions, getUpdateErrorMessage, isVersionNewer } from './appUpdates';

describe('compareVersions', () => {
  it('compara versiones numéricas componente a componente', () => {
    expect(compareVersions('1.3.6', '1.3.5')).toBe(1);
    expect(compareVersions('1.3.5', '1.3.6')).toBe(-1);
    expect(compareVersions('1.3', '1.3.0')).toBe(0);
    expect(compareVersions('2.0', '1.9.9')).toBe(1);
    expect(compareVersions('1.10.0', '1.9.9')).toBe(1);
  });

  it('detecta versiones más recientes ignorando el prefijo v', () => {
    expect(isVersionNewer('v1.4.0', '1.3.6')).toBe(true);
    expect(isVersionNewer('1.3.6', '1.3.6')).toBe(false);
    expect(isVersionNewer('1.3.5', '1.3.6')).toBe(false);
  });
});

describe('getUpdateErrorMessage', () => {
  it('limpia el prefijo de errores IPC de Electron', () => {
    expect(
      getUpdateErrorMessage(
        new Error("Error invoking remote method 'crreader:update:check': Error: Sin conexión")
      )
    ).toBe('Sin conexión');
    expect(getUpdateErrorMessage(new Error('Error: Falló la descarga'))).toBe('Falló la descarga');
    expect(getUpdateErrorMessage(null)).toMatch(/No se pudo completar/);
  });
});
