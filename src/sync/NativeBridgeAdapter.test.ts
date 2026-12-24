import { describe, expect, it } from 'vitest';
import { isSyncLinkLostError } from './NativeBridgeAdapter';

describe('isSyncLinkLostError', () => {
  it('detecta el error SAF de Android cuando el archivo ya no existe', () => {
    expect(
      isSyncLinkLostError(
        new Error(
          'A requested file or directory could not be found at the time an operation was processed.'
        )
      )
    ).toBe(true);
    expect(
      isSyncLinkLostError(
        new Error(
          'El archivo de sincronización vinculado ya no existe o se movió. Vuelve a vincularlo en Configuración > Sincronización.'
        )
      )
    ).toBe(true);
    expect(isSyncLinkLostError(new Error('java.io.FileNotFoundException: /tree/...'))).toBe(true);
  });

  it('no marca errores transitorios o ajenos al vínculo', () => {
    expect(isSyncLinkLostError(new Error('Network request failed'))).toBe(false);
    expect(isSyncLinkLostError(new Error('El archivo de sincronización está dañado'))).toBe(false);
    expect(isSyncLinkLostError(null)).toBe(false);
    expect(isSyncLinkLostError(undefined)).toBe(false);
  });
});
