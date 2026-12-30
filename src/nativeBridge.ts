import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import type { UpdateCheckResult, UpdateInstallResult, UpdateProgress } from './appUpdates';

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
  lookupDictionary(o: { word: string; wordNorm: string }): Promise<{
    entries: Array<{ word: string; word_norm: string; pos: string; definition: string }>;
  }>;
}

interface AppUpdaterPlugin {
  checkUpdate(): Promise<UpdateCheckResult>;
  downloadAndInstallUpdate(): Promise<UpdateInstallResult>;
  addListener(
    eventName: 'updateProgress',
    listener: (progress: UpdateProgress) => void
  ): Promise<PluginListenerHandle>;
}

const SyncFile = registerPlugin<SyncFilePlugin>('SyncFile');
const AppUpdater = registerPlugin<AppUpdaterPlugin>('AppUpdater');

if (Capacitor.isNativePlatform()) {
  let updateProgressListener: PluginListenerHandle | null = null;
  let updateProgressToken = 0;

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
    lookupDictionary: async (query: { word: string; wordNorm: string }) => {
      const res = await SyncFile.lookupDictionary({
        word: query?.word ?? '',
        wordNorm: query?.wordNorm ?? '',
      });
      return Array.isArray(res?.entries) ? res.entries : [];
    },
    checkForUpdate: () => AppUpdater.checkUpdate(),
    installUpdate: () => AppUpdater.downloadAndInstallUpdate(),
    onUpdateProgress: (callback: (progress: UpdateProgress) => void) => {
      const token = ++updateProgressToken;
      if (updateProgressListener) {
        void updateProgressListener.remove().catch(() => {});
        updateProgressListener = null;
      }
      void AppUpdater.addListener('updateProgress', (progress) => {
        if (token !== updateProgressToken) return;
        callback(progress);
      })
        .then((handle) => {
          if (token !== updateProgressToken) {
            void handle.remove().catch(() => {});
            return;
          }
          updateProgressListener = handle;
        })
        .catch(() => {});
    },
    removeUpdateProgress: () => {
      updateProgressToken += 1;
      if (updateProgressListener) {
        void updateProgressListener.remove().catch(() => {});
        updateProgressListener = null;
      }
    },
  };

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
