const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let mainWindow = null;
const distDir = path.join(__dirname, '..', 'dist');
const distIndexPath = path.join(distDir, 'index.html');
const distUrlPrefix = `${pathToFileURL(distDir).href.replace(/\/?$/, '/')}`;

function isAppFileUrl(url) {
  return typeof url === 'string' && url.startsWith(distUrlPrefix);
}

function statePath() {
  return path.join(app.getPath('userData'), 'sync-state.json');
}

function backupPath() {
  return path.join(app.getPath('userData'), 'backups', 'crreader-sync.backup.json');
}

function epubFolderStatePath() {
  return path.join(app.getPath('userData'), 'epub-folder.json');
}

function loadEpubFolderState() {
  try {
    const raw = fs.readFileSync(epubFolderStatePath(), 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed.folderPath === 'string' ? parsed : {};
  } catch {
    return {};
  }
}

function saveEpubFolderState(state) {
  try {
    fs.mkdirSync(path.dirname(epubFolderStatePath()), { recursive: true });
    fs.writeFileSync(epubFolderStatePath(), JSON.stringify(state, null, 2), 'utf8');
  } catch (error) {
    console.error('No se pudo guardar la carpeta de EPUBs', error);
  }
}

function getEpubFolderPath() {
  const state = loadEpubFolderState();
  return typeof state.folderPath === 'string' && state.folderPath ? state.folderPath : null;
}

function loadState() {
  try {
    const raw = fs.readFileSync(statePath(), 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed.filePath === 'string' ? parsed : {};
  } catch {
    return {};
  }
}

function saveState(state) {
  try {
    fs.mkdirSync(path.dirname(statePath()), { recursive: true });
    fs.writeFileSync(statePath(), JSON.stringify(state, null, 2), 'utf8');
  } catch (error) {
    console.error('No se pudo guardar el estado de sincronización', error);
  }
}

function getSyncFilePath() {
  const state = loadState();
  return typeof state.filePath === 'string' && state.filePath ? state.filePath : null;
}

function writeTextFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp-${process.pid}`;
  try {
    fs.writeFileSync(tmpPath, content, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch {
    try {
      fs.writeFileSync(filePath, content, 'utf8');
    } finally {
      try {
        fs.unlinkSync(tmpPath);
      } catch {}
    }
  }
}

function isPathInside(parentDir, candidatePath) {
  const relative = path.relative(parentDir, candidatePath);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function registerSyncIpc() {
  ipcMain.handle('crreader:sync:pick', async (_event, options) => {
    const create = Boolean(options && options.create);
    const result = create
      ? await dialog.showSaveDialog(mainWindow, {
          title: 'Crear archivo de sincronización',
          defaultPath: 'crreader-sync.json',
          filters: [{ name: 'Sincronización CRReader', extensions: ['json'] }],
        })
      : await dialog.showOpenDialog(mainWindow, {
          title: 'Vincular archivo de sincronización',
          properties: ['openFile'],
          filters: [{ name: 'Sincronización CRReader', extensions: ['json'] }],
        });
    const canceled = result.canceled;
    const filePath = create ? result.filePath : result.filePaths && result.filePaths[0];
    if (canceled || !filePath) return null;
    saveState({ filePath });
    if (create) {
      writeTextFile(filePath, '');
    }
    return { name: path.basename(filePath) };
  });

  ipcMain.handle('crreader:sync:read', async () => {
    const filePath = getSyncFilePath();
    if (!filePath) return null;
    try {
      return fs.readFileSync(filePath, 'utf8');
    } catch (error) {
      if (error && error.code === 'ENOENT') return null;
      throw error;
    }
  });

  ipcMain.handle('crreader:sync:write', async (_event, content) => {
    const filePath = getSyncFilePath();
    if (!filePath) throw new Error('No hay un archivo de sincronización vinculado.');
    if (typeof content !== 'string') throw new Error('Contenido de sincronización inválido.');
    writeTextFile(filePath, content);
  });

  ipcMain.handle('crreader:sync:unlink', async () => {
    saveState({});
    return true;
  });

  ipcMain.handle('crreader:sync:describe', async () => {
    const filePath = getSyncFilePath();
    if (!filePath) return null;
    try {
      const stat = fs.statSync(filePath);
      if (!stat.isFile()) return null;
      return { name: path.basename(filePath), lastModified: stat.mtimeMs };
    } catch {
      return null;
    }
  });

  ipcMain.handle('crreader:open-external', async (_event, url) => {
    if (typeof url === 'string' && /^(https?:|mailto:|tel:)/i.test(url)) {
      await shell.openExternal(url);
    }
    return true;
  });

  ipcMain.handle('crreader:sync:backup', async (_event, previousContent) => {
    if (typeof previousContent !== 'string' || !previousContent.trim()) return;
    try {
      writeTextFile(backupPath(), previousContent);
    } catch (error) {
      console.warn('No se pudo guardar el respaldo de sincronización', error);
    }
  });

  ipcMain.handle('crreader:folder:pick', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Seleccionar carpeta de EPUBs',
      properties: ['openDirectory'],
    });
    if (result.canceled) return null;
    const folderPath = result.filePaths && result.filePaths[0];
    if (!folderPath) return null;
    saveEpubFolderState({ folderPath });
    return { name: path.basename(folderPath), path: folderPath };
  });

  ipcMain.handle('crreader:folder:describe', async () => {
    const folderPath = getEpubFolderPath();
    if (!folderPath) return null;
    try {
      const stat = fs.statSync(folderPath);
      if (!stat.isDirectory()) return null;
      return { name: path.basename(folderPath), path: folderPath };
    } catch {
      return null;
    }
  });

  ipcMain.handle('crreader:folder:unlink', async () => {
    saveEpubFolderState({});
    return true;
  });

  ipcMain.handle('crreader:folder:list', async () => {
    const folderPath = getEpubFolderPath();
    if (!folderPath) return [];
    const entries = fs.readdirSync(folderPath, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      if (!entry.name.toLowerCase().endsWith('.epub')) continue;
      const fullPath = path.join(folderPath, entry.name);
      try {
        const stat = fs.statSync(fullPath);
        if (!stat.isFile()) continue;
        files.push({
          name: entry.name,
          path: fullPath,
          size: stat.size,
          lastModified: stat.mtimeMs,
        });
      } catch {
        // Ignorar archivos inaccesibles.
      }
    }
    return files;
  });

  ipcMain.handle('crreader:folder:read', async (_event, fileRef) => {
    const folderPath = getEpubFolderPath();
    if (!folderPath) throw new Error('No hay una carpeta de EPUBs vinculada.');
    const requested = typeof fileRef?.path === 'string' ? fileRef.path : '';
    if (!requested) throw new Error('Archivo EPUB invalido.');
    const resolved = path.resolve(requested);
    if (!isPathInside(folderPath, resolved)) {
      throw new Error('El archivo solicitado esta fuera de la carpeta vinculada.');
    }
    if (!resolved.toLowerCase().endsWith('.epub')) {
      throw new Error('Solo se pueden importar archivos EPUB.');
    }
    const data = fs.readFileSync(resolved);
    return {
      name: path.basename(resolved),
      path: resolved,
      dataBase64: data.toString('base64'),
    };
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 820,
    // La UI cambia a modo movil por debajo de 768 px de ancho. Con 784 px
    // (768 de contenido + marco de Windows) se puede reducir la ventana todo
    // lo posible sin activar nunca la UI de Android.
    useContentSize: true,
    minWidth: 784,
    minHeight: 420,
    backgroundColor: '#111215',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?:|mailto:|tel:)/i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env.VITE_DEV_SERVER_URL;
    if (devUrl && url.startsWith(devUrl)) return;
    if (isAppFileUrl(url)) return;
    event.preventDefault();
    if (/^(https?:|mailto:|tel:)/i.test(url)) void shell.openExternal(url);
  });

  mainWindow.webContents.on('did-finish-load', () => {
    mainWindow?.webContents.setZoomFactor(1);
    void mainWindow?.webContents.setVisualZoomLevelLimits(1, 1).catch(() => undefined);
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    void mainWindow.loadFile(distIndexPath);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    registerSyncIpc();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
