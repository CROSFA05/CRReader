const { contextBridge, ipcRenderer } = require('electron');

let updateProgressListener = null;

contextBridge.exposeInMainWorld('CRReaderNative', {
  isDesktop: true,
  platform: process.platform,
  setWindowChrome: (options) => ipcRenderer.invoke('crreader:window:set-chrome', options),
  setFullscreen: (enabled) => ipcRenderer.invoke('crreader:window:set-fullscreen', enabled),
  getFullscreen: () => ipcRenderer.invoke('crreader:window:get-fullscreen'),
  pickSyncFile: (options) => ipcRenderer.invoke('crreader:sync:pick', options),
  readSyncFile: () => ipcRenderer.invoke('crreader:sync:read'),
  writeSyncFile: (content) => ipcRenderer.invoke('crreader:sync:write', content),
  unlinkSyncFile: () => ipcRenderer.invoke('crreader:sync:unlink'),
  describeSyncFile: () => ipcRenderer.invoke('crreader:sync:describe'),
  backupSyncFile: (content) => ipcRenderer.invoke('crreader:sync:backup', content),
  pickEpubFolder: () => ipcRenderer.invoke('crreader:folder:pick'),
  describeEpubFolder: () => ipcRenderer.invoke('crreader:folder:describe'),
  unlinkEpubFolder: () => ipcRenderer.invoke('crreader:folder:unlink'),
  listEpubFolder: () => ipcRenderer.invoke('crreader:folder:list'),
  readEpubFolderFile: (fileRef) => ipcRenderer.invoke('crreader:folder:read', fileRef),
  openExternalUrl: (url) => ipcRenderer.invoke('crreader:open-external', url),
  lookupDictionary: (query) => ipcRenderer.invoke('crreader:dictionary:lookup', query),
  checkForUpdate: () => ipcRenderer.invoke('crreader:update:check'),
  installUpdate: () => ipcRenderer.invoke('crreader:update:install'),
  onUpdateProgress: (callback) => {
    if (typeof callback !== 'function') return;
    if (updateProgressListener) {
      ipcRenderer.removeListener('crreader:update:progress', updateProgressListener);
    }
    updateProgressListener = (_event, progress) => callback(progress);
    ipcRenderer.on('crreader:update:progress', updateProgressListener);
  },
  removeUpdateProgress: () => {
    if (!updateProgressListener) return;
    ipcRenderer.removeListener('crreader:update:progress', updateProgressListener);
    updateProgressListener = null;
  },
});
