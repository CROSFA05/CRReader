import type { SyncFileAdapter } from './SyncFileAdapter';

const SYNC_DB_NAME = 'crreader_sync_db';
const SYNC_DB_VERSION = 1;
const SYNC_STORE = 'handles';
const SYNC_HANDLE_KEY = 'syncFile';
const SYNC_BACKUP_KEY = 'lastGoodBackup';

interface FilePickerAcceptType {
  description?: string;
  accept: Record<string, string[]>;
}

interface OpenFilePickerOptions {
  multiple?: boolean;
  types?: FilePickerAcceptType[];
  excludeAcceptAllOption?: boolean;
}

interface SaveFilePickerOptions {
  suggestedName?: string;
  types?: FilePickerAcceptType[];
  excludeAcceptAllOption?: boolean;
}

interface FileSystemFileHandle {
  kind: 'file';
  name: string;
  getFile(): Promise<File>;
  createWritable(options?: { keepExistingData?: boolean }): Promise<FileSystemWritableFileStream>;
  queryPermission(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
  requestPermission(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
}

interface FileSystemWritableFileStream {
  write(data: string | Blob | BufferSource): Promise<void>;
  close(): Promise<void>;
}

declare global {
  interface Window {
    showOpenFilePicker?: (options?: OpenFilePickerOptions) => Promise<FileSystemFileHandle[]>;
    showSaveFilePicker?: (options?: SaveFilePickerOptions) => Promise<FileSystemFileHandle>;
  }
}

function isFileSystemAccessSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.showOpenFilePicker === 'function' &&
    typeof indexedDB !== 'undefined'
  );
}

function openSyncDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SYNC_DB_NAME, SYNC_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SYNC_STORE)) {
        db.createObjectStore(SYNC_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB error'));
  });
}

async function getStoredHandle(): Promise<FileSystemFileHandle | null> {
  const db = await openSyncDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SYNC_STORE, 'readonly');
    const req = tx.objectStore(SYNC_STORE).get(SYNC_HANDLE_KEY);
    req.onsuccess = () => resolve((req.result as FileSystemFileHandle | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB error'));
  });
}

async function setStoredHandle(handle: FileSystemFileHandle | null): Promise<void> {
  const db = await openSyncDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SYNC_STORE, 'readwrite');
    if (handle) {
      tx.objectStore(SYNC_STORE).put(handle, SYNC_HANDLE_KEY);
    } else {
      tx.objectStore(SYNC_STORE).delete(SYNC_HANDLE_KEY);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB error'));
  });
}

async function storeBackup(content: string): Promise<void> {
  const db = await openSyncDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SYNC_STORE, 'readwrite');
    tx.objectStore(SYNC_STORE).put(content, SYNC_BACKUP_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB error'));
  });
}

async function ensurePermission(
  handle: FileSystemFileHandle,
  mode: 'read' | 'readwrite'
): Promise<boolean> {
  try {
    const current = await handle.queryPermission({ mode });
    if (current === 'granted') return true;
    const requested = await handle.requestPermission({ mode });
    return requested === 'granted';
  } catch {
    return false;
  }
}

export class BrowserFsAdapter implements SyncFileAdapter {
  private cachedHandle: FileSystemFileHandle | null = null;

  private async getHandle(): Promise<FileSystemFileHandle | null> {
    if (this.cachedHandle) return this.cachedHandle;
    const handle = await getStoredHandle();
    if (handle) this.cachedHandle = handle;
    return handle;
  }

  async isLinked(): Promise<boolean> {
    if (!isFileSystemAccessSupported()) return false;
    try {
      return (await this.getHandle()) !== null;
    } catch {
      return false;
    }
  }

  async link(options?: { create?: boolean }): Promise<void> {
    if (!isFileSystemAccessSupported()) {
      throw new Error(
        'La File System Access API no está soportada en este navegador. Usa Chrome o Edge.'
      );
    }
    const types = [
      {
        description: 'Archivo de sincronización',
        accept: { 'application/json': ['.json'] },
      },
    ];
    let handle: FileSystemFileHandle | undefined;
    if (options?.create) {
      if (typeof window.showSaveFilePicker !== 'function') {
        throw new Error('Este navegador no permite crear el archivo de sincronización.');
      }
      handle = await window.showSaveFilePicker({
        suggestedName: 'crreader-sync.json',
        types,
        excludeAcceptAllOption: false,
      });
    } else {
      const handles = await window.showOpenFilePicker!({
        multiple: false,
        types,
        excludeAcceptAllOption: false,
      });
      handle = handles[0];
    }
    if (!handle) return;
    const granted = await ensurePermission(handle, 'readwrite');
    if (!granted) {
      throw new Error('Permiso denegado para leer/escribir el archivo.');
    }
    await setStoredHandle(handle);
    this.cachedHandle = handle;
  }

  async unlink(): Promise<void> {
    this.cachedHandle = null;
    await setStoredHandle(null);
  }

  async read(): Promise<string | null> {
    if (!isFileSystemAccessSupported()) return null;
    const handle = await this.getHandle();
    if (!handle) return null;
    const granted = await ensurePermission(handle, 'read');
    if (!granted) {
      throw new Error('Permiso denegado para leer el archivo de sincronización.');
    }
    const file = await handle.getFile();
    return await file.text();
  }

  async write(content: string): Promise<void> {
    if (!isFileSystemAccessSupported()) {
      throw new Error('La File System Access API no está soportada en este navegador.');
    }
    const handle = await this.getHandle();
    if (!handle) {
      throw new Error('No hay archivo de sincronización vinculado.');
    }
    const granted = await ensurePermission(handle, 'readwrite');
    if (!granted) {
      throw new Error('Permiso denegado para escribir el archivo.');
    }
    const writable = await handle.createWritable();
    await writable.write(content);
    await writable.close();
  }

  async backup(content: string): Promise<void> {
    try {
      await storeBackup(content);
    } catch {
      // El respaldo local es best-effort; no debe bloquear la sincronización.
    }
  }

  async describe(): Promise<{ name: string; lastModified?: number } | null> {
    if (!isFileSystemAccessSupported()) return null;
    try {
      const handle = await this.getHandle();
      if (!handle) return null;
      const granted = await ensurePermission(handle, 'read');
      if (!granted) return null;
      const file = await handle.getFile();
      return { name: file.name, lastModified: file.lastModified };
    } catch {
      return null;
    }
  }
}