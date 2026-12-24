export interface EpubFolderFileRef {
  name: string;
  path?: string;
  uri?: string;
  lastModified?: number;
  size?: number;
}

export interface EpubFolderAdapter {
  isSupported(): boolean;
  isLinked(): Promise<boolean>;
  pick(): Promise<{ name: string } | null>;
  describe(): Promise<{ name: string } | null>;
  unlink(): Promise<void>;
  listEpubs(): Promise<EpubFolderFileRef[]>;
  readEpub(file: EpubFolderFileRef): Promise<{ name: string; data: ArrayBuffer }>;
}

const DB_NAME = 'crreader_sync_db';
const DB_VERSION = 1;
const STORE = 'handles';
const FOLDER_KEY = 'epubFolder';

type DirHandle = {
  kind: 'directory';
  name: string;
  values?: () => AsyncIterable<unknown>;
  entries?: () => AsyncIterable<[string, unknown]>;
  getFileHandle?: (name: string) => Promise<FileHandle>;
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
};

type FileHandle = {
  kind: 'file';
  name: string;
  getFile: () => Promise<File>;
};

declare global {
  interface Window {
    showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<DirHandle>;
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB error'));
  });
}

async function getStoredDir(): Promise<DirHandle | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(FOLDER_KEY);
    req.onsuccess = () => resolve((req.result as DirHandle | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB error'));
  });
}

async function setStoredDir(handle: DirHandle | null): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    if (handle) tx.objectStore(STORE).put(handle, FOLDER_KEY);
    else tx.objectStore(STORE).delete(FOLDER_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB error'));
  });
}

async function ensureReadPermission(handle: DirHandle): Promise<boolean> {
  const options = { mode: 'read' as const };
  if (handle.queryPermission) {
    const status = await handle.queryPermission(options);
    if (status === 'granted') return true;
    if (status === 'denied') return false;
  }
  if (handle.requestPermission) {
    return (await handle.requestPermission(options)) === 'granted';
  }
  return true;
}

function hasNativeFolderBridge(): boolean {
  if (typeof window === 'undefined') return false;
  const b = window.CRReaderNative;
  return Boolean(b?.pickEpubFolder && b?.listEpubFolder && b?.readEpubFolderFile);
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export class NativeEpubFolderAdapter implements EpubFolderAdapter {
  isSupported(): boolean {
    return hasNativeFolderBridge();
  }
  async isLinked(): Promise<boolean> {
    if (!this.isSupported()) return false;
    try {
      const info = await window.CRReaderNative?.describeEpubFolder?.();
      return Boolean(info?.name);
    } catch {
      return false;
    }
  }
  async pick(): Promise<{ name: string } | null> {
    const picked = await window.CRReaderNative?.pickEpubFolder?.();
    if (!picked?.name) return null;
    return { name: picked.name };
  }
  async describe(): Promise<{ name: string } | null> {
    const info = await window.CRReaderNative?.describeEpubFolder?.();
    return info?.name ? { name: info.name } : null;
  }
  async unlink(): Promise<void> {
    await window.CRReaderNative?.unlinkEpubFolder?.();
  }
  async listEpubs(): Promise<EpubFolderFileRef[]> {
    const raw = await (window.CRReaderNative as any)?.listEpubFolder?.();
    const list = Array.isArray(raw) ? raw : Array.isArray(raw?.files) ? raw.files : [];
    return list
      .filter((f: any) => f && typeof f.name === 'string' && String(f.name).toLowerCase().endsWith('.epub'))
      .map((f: any) => ({ name: f.name, path: f.path, uri: f.uri, lastModified: f.lastModified, size: f.size }));
  }
  async readEpub(file: EpubFolderFileRef): Promise<{ name: string; data: ArrayBuffer }> {
    const res = await window.CRReaderNative?.readEpubFolderFile?.({
      path: file.path,
      uri: file.uri,
      name: file.name,
    });
    if (!res?.dataBase64) throw new Error('No se pudo leer el EPUB de la carpeta vinculada.');
    return { name: res.name || file.name, data: base64ToArrayBuffer(res.dataBase64) };
  }
}

export class BrowserEpubFolderAdapter implements EpubFolderAdapter {
  isSupported(): boolean {
    return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function' && typeof indexedDB !== 'undefined';
  }
  async isLinked(): Promise<boolean> {
    if (!this.isSupported()) return false;
    try {
      const handle = await getStoredDir();
      return Boolean(handle);
    } catch {
      return false;
    }
  }
  async pick(): Promise<{ name: string } | null> {
    if (!window.showDirectoryPicker) return null;
    const handle = await window.showDirectoryPicker({ mode: 'read' });
    if (!handle) return null;
    const granted = await ensureReadPermission(handle);
    if (!granted) throw new Error('Permiso denegado para leer la carpeta.');
    await setStoredDir(handle);
    return { name: handle.name };
  }
  async describe(): Promise<{ name: string } | null> {
    const handle = await getStoredDir();
    return handle ? { name: handle.name } : null;
  }
  async unlink(): Promise<void> {
    await setStoredDir(null);
  }
  async listEpubs(): Promise<EpubFolderFileRef[]> {
    const handle = await getStoredDir();
    if (!handle) return [];
    const granted = await ensureReadPermission(handle);
    if (!granted) throw new Error('Permiso denegado para leer la carpeta vinculada.');
    const files: EpubFolderFileRef[] = [];
    const anyHandle = handle as unknown as {
      values?: () => AsyncIterable<unknown>;
      entries?: () => AsyncIterable<[string, unknown]>;
    };
    const iterable = anyHandle.values ? anyHandle.values() : anyHandle.entries ? anyHandle.entries() : null;
    if (!iterable) return [];
    for await (const item of iterable) {
      const entry = (Array.isArray(item) ? item[1] : item) as { kind?: string; name?: string } | null;
      if (!entry || entry.kind !== 'file') continue;
      const name = String(entry.name ?? '');
      if (!name.toLowerCase().endsWith('.epub')) continue;
      files.push({ name });
    }
    files.sort((a, b) => a.name.localeCompare(b.name));
    return files;
  }
  async readEpub(file: EpubFolderFileRef): Promise<{ name: string; data: ArrayBuffer }> {
    const handle = await getStoredDir();
    if (!handle) throw new Error('No hay una carpeta vinculada.');
    const anyHandle = handle as unknown as { getFileHandle?: (name: string) => Promise<FileHandle> };
    if (typeof anyHandle.getFileHandle !== 'function') {
      throw new Error('Esta plataforma no permite leer archivos de la carpeta.');
    }
    const fileHandle = await anyHandle.getFileHandle(file.name);
    const f = await fileHandle.getFile();
    return { name: file.name, data: await f.arrayBuffer() };
  }
}

export function createEpubFolderAdapter(): EpubFolderAdapter {
  const native = new NativeEpubFolderAdapter();
  if (native.isSupported()) return native;
  return new BrowserEpubFolderAdapter();
}
