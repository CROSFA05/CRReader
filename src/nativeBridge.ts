import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';

interface SyncFilePlugin {
  pickSyncFile(o: { create: boolean }): Promise<{ name?: string } | null>;
  readSyncFile(): Promise<{ content: string | null }>;
  writeSyncFile(o: { content: string }): Promise<void>;
  unlinkSyncFile(): Promise<void>;
  describeSyncFile(): Promise<{ name?: string; lastModified?: number }>;
  backupSyncFile(o: { content: string }): Promise<void>;
  pickEpubFolder(): Promise<{ name?: string } | null>;
  describeEpubFolder(): Promise<{ name?: string }>;
  unlinkEpubFolder(): Promise<void>;
  listEpubFolder(): Promise<{
    files: Array<{ name: string; uri: string; lastModified?: number; size?: number }>;
  }>;
  readEpubFolderFile(o: {
    uri: string;
    name?: string;
  }): Promise<{ name: string; dataBase64: string }>;
}

const SyncFile = registerPlugin<SyncFilePlugin>('SyncFile');

if (Capacitor.isNativePlatform()) {
  (window as unknown as { CRReaderNative: unknown }).CRReaderNative = {
    pickSyncFile: async (options?: { create?: boolean }) => {
      const picked = await SyncFile.pickSyncFile({ create: Boolean(options?.create) });
      return picked && picked.name ? { name: picked.name } : null;
    },
    readSyncFile: async () => (await SyncFile.readSyncFile()).content ?? null,
    writeSyncFile: (content: string) => SyncFile.writeSyncFile({ content }),
    unlinkSyncFile: () => SyncFile.unlinkSyncFile(),
    describeSyncFile: async () => {
      const info = await SyncFile.describeSyncFile();
      return info && info.name ? info : null;
    },
    backupSyncFile: (content: string) => SyncFile.backupSyncFile({ content }),
    pickEpubFolder: async () => {
      const picked = await SyncFile.pickEpubFolder();
      return picked && picked.name ? { name: picked.name } : null;
    },
    describeEpubFolder: async () => {
      const info = await SyncFile.describeEpubFolder();
      return info && info.name ? { name: info.name } : null;
    },
    unlinkEpubFolder: () => SyncFile.unlinkEpubFolder(),
    listEpubFolder: async () => (await SyncFile.listEpubFolder()).files ?? [],
    readEpubFolderFile: (file: { uri?: string; path?: string; name?: string }) =>
      SyncFile.readEpubFolderFile({ uri: file.uri ?? '', name: file.name }),
    openExternalUrl: async (url: string) => {
      // mailto:/tel: se delegan al WebViewClient de Capacitor (ACTION_VIEW);
      // Browser.open está pensado para pestañas web http(s).
      if (/^(mailto:|tel:)/i.test(url)) {
        window.location.href = url;
        return;
      }
      try {
        await Browser.open({ url });
      } catch {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    },
  };

  // Botón atrás de Android: la app decide (cerrar menús, salir del lector,
  // volver a Inicio); si nadie lo maneja, se sale de la app.
  void App.addListener('backButton', async () => {
    const handled = !window.dispatchEvent(
      new CustomEvent('crreader:android-back', { cancelable: true })
    );
    if (!handled) {
      try {
        await App.exitApp();
      } catch {}
    }
  });
}
