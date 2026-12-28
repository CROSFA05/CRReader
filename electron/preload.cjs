const { contextBridge, ipcRenderer } = require('electron');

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
});
