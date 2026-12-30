const { app, BrowserWindow, Menu, dialog, ipcMain, shell, screen } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { registerUpdateIpc } = require('./updater.cjs');

let mainWindow = null;
const distDir = path.join(__dirname, '..', 'dist');
const distIndexPath = path.join(distDir, 'index.html');
const distUrlPrefix = `${pathToFileURL(distDir).href.replace(/\/?$/, '/')}`;
const WINDOW_HEADER_HEIGHT = 60;
const DEFAULT_CHROME_COLOR = '#17181d';
const DEFAULT_CHROME_SYMBOL = '#f0ece4';
const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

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

let dictionaryDb = null;
let dictionaryDbAttempted = false;

function resolveDictionaryDbPath() {
  const candidates = [
    path.join(process.resourcesPath || '', 'dict', 'dictionary.db'),
    path.join(process.resourcesPath || '', 'resources', 'dict', 'dictionary.db'),
    path.join(__dirname, '..', 'resources', 'dict', 'dictionary.db'),
    path.join(app.getPath('userData'), 'dict', 'dictionary.db'),
  ];
  for (const candidate of candidates) {
    try {
      if (candidate && fs.existsSync(candidate)) return candidate;
    } catch {}
  }
  return null;
}

function getDictionaryDb() {
  if (dictionaryDb) return dictionaryDb;
  if (dictionaryDbAttempted) return null;
  dictionaryDbAttempted = true;
  const dbPath = resolveDictionaryDbPath();
  if (!dbPath) return null;
  try {
    // Prefer Node built-in sqlite (Node 22+ / Electron with modern Node)
    const { DatabaseSync } = require('node:sqlite');
    dictionaryDb = new DatabaseSync(dbPath, { readOnly: true });
    return dictionaryDb;
  } catch {}
  try {
    const BetterSqlite3 = require('better-sqlite3');
    dictionaryDb = new BetterSqlite3(dbPath, { readonly: true });
    return dictionaryDb;
  } catch (error) {
    console.error('No se pudo abrir dictionary.db', error);
    return null;
  }
}

function registerDictionaryIpc() {
  ipcMain.handle('crreader:dictionary:lookup', async (_event, query) => {
    const word = typeof query?.word === 'string' ? query.word.trim().toLowerCase() : '';
    const wordNorm = typeof query?.wordNorm === 'string' ? query.wordNorm.trim().toLowerCase() : '';
    if (!word && !wordNorm) return [];
    const db = getDictionaryDb();
    if (!db) return [];
    try {
      const stmt = db.prepare(
        `SELECT word, word_norm, pos, definition
         FROM entries
         WHERE word = ? OR word_norm = ?
         ORDER BY CASE WHEN word = ? THEN 0 ELSE 1 END, id
         LIMIT 12`
      );
      const rows = stmt.all(word, wordNorm || word, word);
      return Array.isArray(rows) ? rows : [];
    } catch (error) {
      console.error('Error consultando dictionary.db', error);
      return [];
    }
  });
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

  ipcMain.handle('crreader:window:set-fullscreen', async (_event, enabled) => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    const next = typeof enabled === 'boolean' ? enabled : !mainWindow.isFullScreen();
    mainWindow.setFullScreen(next);
    return mainWindow.isFullScreen();
  });
  ipcMain.handle('crreader:window:get-fullscreen', async () => {
    return !!(mainWindow && !mainWindow.isDestroyed() && mainWindow.isFullScreen());
  });

  ipcMain.handle('crreader:window:set-chrome', async (_event, options) => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    const color = typeof options?.color === 'string' && HEX_COLOR_PATTERN.test(options.color)
      ? options.color
      : DEFAULT_CHROME_COLOR;
    const symbolColor = typeof options?.symbolColor === 'string' && HEX_COLOR_PATTERN.test(options.symbolColor)
      ? options.symbolColor
      : DEFAULT_CHROME_SYMBOL;
    try {
      mainWindow.setBackgroundColor(color);
      if (process.platform === 'win32') {
        mainWindow.setTitleBarOverlay({
          color,
          symbolColor,
          height: WINDOW_HEADER_HEIGHT,
        });
      }
      return true;
    } catch {
      return false;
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

function getWindowStatePath() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function isWindowPositionVisible(x, y, width, height) {
  const displays = screen.getAllDisplays();
  if (!displays.length) return false;
  const midX = x + Math.round(width / 2);
  const midY = y + Math.round(height / 2);
  return displays.some((display) => {
    const area = display.workArea;
    return midX >= area.x && midX < area.x + area.width && midY >= area.y && midY < area.y + area.height;
  });
}

function loadWindowState() {
  try {
    const raw = fs.readFileSync(getWindowStatePath(), 'utf8');
    const data = JSON.parse(raw);
    const width = Number.isFinite(Number(data?.width)) && Number(data.width) >= 784 ? Math.round(Number(data.width)) : 1180;
    const height = Number.isFinite(Number(data?.height)) && Number(data.height) >= 420 ? Math.round(Number(data.height)) : 820;
    const x = Number.isFinite(Number(data?.x)) ? Math.round(Number(data.x)) : undefined;
    const y = Number.isFinite(Number(data?.y)) ? Math.round(Number(data.y)) : undefined;
    const hasPosition = typeof x === 'number' && typeof y === 'number' && isWindowPositionVisible(x, y, width, height);
    return {
      width,
      height,
      x: hasPosition ? x : undefined,
      y: hasPosition ? y : undefined,
      isMaximized: Boolean(data?.isMaximized),
    };
  } catch {
    return { width: 1180, height: 820, isMaximized: false };
  }
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const isMaximized = win.isMaximized();
    const bounds = isMaximized ? win.getNormalBounds() : win.getBounds();
    const state = {
      width: bounds.width,
      height: bounds.height,
      x: bounds.x,
      y: bounds.y,
      isMaximized,
    };
    fs.mkdirSync(path.dirname(getWindowStatePath()), { recursive: true });
    fs.writeFileSync(getWindowStatePath(), JSON.stringify(state), 'utf8');
  } catch {
    // ignore persistence errors
  }
}

function createWindow() {
  const windowState = loadWindowState();
  const isWindows = process.platform === 'win32';
  const windowOptions = {
    width: windowState.width,
    height: windowState.height,
    x: windowState.x,
    y: windowState.y,
    useContentSize: true,
    minWidth: 784,
    minHeight: 420,
    backgroundColor: '#111215',
    autoHideMenuBar: true,
    ...(isWindows
      ? {
          titleBarStyle: 'hidden',
          titleBarOverlay: {
            color: DEFAULT_CHROME_COLOR,
            symbolColor: DEFAULT_CHROME_SYMBOL,
            height: WINDOW_HEADER_HEIGHT,
          },
        }
      : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  };
  const iconPath = path.join(distDir, 'favicon.ico');
  if (fs.existsSync(iconPath)) windowOptions.icon = iconPath;
  mainWindow = new BrowserWindow(windowOptions);

  if (windowState.isMaximized) {
    mainWindow.maximize();
  }

  let saveWindowStateTimer = null;
  const scheduleSaveWindowState = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (saveWindowStateTimer) clearTimeout(saveWindowStateTimer);
    saveWindowStateTimer = setTimeout(() => {
      saveWindowStateTimer = null;
      saveWindowState(mainWindow);
    }, 250);
  };
  mainWindow.on('resize', scheduleSaveWindowState);
  mainWindow.on('move', scheduleSaveWindowState);
  mainWindow.on('maximize', () => saveWindowState(mainWindow));
  mainWindow.on('unmaximize', () => saveWindowState(mainWindow));
  mainWindow.on('close', () => {
    if (saveWindowStateTimer) {
      clearTimeout(saveWindowStateTimer);
      saveWindowStateTimer = null;
    }
    saveWindowState(mainWindow);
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
    if (process.platform === 'win32') {
      app.setAppUserModelId('com.crreader.app');
    }
    Menu.setApplicationMenu(null);
    registerSyncIpc();
    registerDictionaryIpc();
    registerUpdateIpc();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
