import { useCallback, useEffect, useRef, useState } from 'react';
import { createEpubFolderAdapter } from '../sync/epubFolder';
import { isSyncLinkLostError } from '../sync/NativeBridgeAdapter';
import type { useToasts } from './useToasts';

interface UseEpubFolderOptions {
  importEpubEntries: (
    entries: Array<{ name: string; getData: () => Promise<ArrayBuffer> }>,
    options?: { skipExisting?: boolean }
  ) => Promise<{ imported: number; failed: number; skipped: number; filled: number }>;
  pushToast: ReturnType<typeof useToasts>['pushToast'];
}

export function useEpubFolder({ importEpubEntries, pushToast }: UseEpubFolderOptions) {
  const [epubFolderAdapter] = useState(() => createEpubFolderAdapter());
  const [epubFolderLinked, setEpubFolderLinked] = useState(false);
  const [epubFolderName, setEpubFolderName] = useState<string | null>(null);
  const [epubFolderScanning, setEpubFolderScanning] = useState(false);
  const importRef = useRef(importEpubEntries);

  useEffect(() => {
    importRef.current = importEpubEntries;
  }, [importEpubEntries]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const linked = await epubFolderAdapter.isLinked().catch(() => false);
        if (cancelled) return;
        setEpubFolderLinked(linked);
        if (!linked) return;
        const info = await epubFolderAdapter.describe().catch(() => null);
        if (cancelled) return;
        setEpubFolderName(info?.name ?? null);
      } catch (err) {
        if (!cancelled) console.warn('No se pudo inicializar la carpeta de EPUBs', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [epubFolderAdapter]);

  const scanEpubFolder = useCallback(
    async (options?: { silent?: boolean }) => {
      const silent = Boolean(options?.silent);
      if (!epubFolderAdapter.isSupported()) {
        if (!silent) {
          pushToast('La carpeta de EPUBs no está disponible en esta plataforma.', 'info');
        }
        return;
      }
      const linked = await epubFolderAdapter.isLinked().catch(() => false);
      if (!linked) {
        if (!silent) pushToast('No hay una carpeta de EPUBs vinculada.', 'info');
        return;
      }
      setEpubFolderScanning(true);
      try {
        const files = await epubFolderAdapter.listEpubs();
        if (!files.length) {
          if (!silent) pushToast('No se encontraron EPUBs en la carpeta vinculada.', 'info');
          return;
        }
        const result = await importRef.current(
          files.map((file) => ({
            name: file.name,
            getData: async () => (await epubFolderAdapter.readEpub(file)).data,
          })),
          { skipExisting: true }
        );
        if (!silent) {
          pushToast(
            result.failed > 0
              ? `Importación de carpeta completada: ${result.imported} nuevo(s), ${result.filled} completado(s), ${result.skipped} ya en la biblioteca, ${result.failed} con error.`
              : result.imported + result.filled > 0
                ? `Importación de carpeta completada: ${result.imported} libro(s) nuevo(s), ${result.filled} completado(s) con su archivo/portada, ${result.skipped} ya en la biblioteca.`
                : `Sin novedades: los ${result.skipped} EPUBs de la carpeta ya están en tu biblioteca.`,
            result.failed > 0 ? 'info' : 'success'
          );
        }
      } catch (err) {
        if (isSyncLinkLostError(err)) {
          setEpubFolderLinked(false);
          setEpubFolderName(null);
        }
        if (!silent) {
          pushToast(
            `No se pudo importar la carpeta de EPUBs: ${
              err instanceof Error ? err.message : 'error desconocido'
            }`,
            'error'
          );
        } else {
          console.warn('No se pudo escanear la carpeta de EPUBs al iniciar', err);
        }
      } finally {
        setEpubFolderScanning(false);
      }
    },
    [epubFolderAdapter, pushToast]
  );

  const handlePickEpubFolder = useCallback(async () => {
    if (!epubFolderAdapter.isSupported()) {
      pushToast('La selección de carpeta no está disponible en esta plataforma.', 'info');
      return;
    }
    try {
      const picked = await epubFolderAdapter.pick();
      if (!picked) return;
      setEpubFolderLinked(true);
      setEpubFolderName(picked.name);
      pushToast(`Carpeta vinculada: ${picked.name}`, 'success');
      await scanEpubFolder({ silent: false });
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') return;
      pushToast(
        `No se pudo vincular la carpeta de EPUBs: ${
          err instanceof Error ? err.message : 'error desconocido'
        }`,
        'error'
      );
    }
  }, [epubFolderAdapter, pushToast, scanEpubFolder]);

  const handleUnlinkEpubFolder = useCallback(async () => {
    try {
      await epubFolderAdapter.unlink();
      setEpubFolderLinked(false);
      setEpubFolderName(null);
      pushToast('Carpeta de EPUBs desvinculada.', 'info');
    } catch (err) {
      pushToast(
        `No se pudo desvincular la carpeta: ${
          err instanceof Error ? err.message : 'error desconocido'
        }`,
        'error'
      );
    }
  }, [epubFolderAdapter, pushToast]);

  return {
    epubFolderSupported: epubFolderAdapter.isSupported(),
    epubFolderLinked,
    epubFolderName,
    epubFolderScanning,
    scanEpubFolder,
    handlePickEpubFolder,
    handleUnlinkEpubFolder,
  };
}
