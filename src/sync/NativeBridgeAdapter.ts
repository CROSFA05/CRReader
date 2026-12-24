import type { SyncFileAdapter } from './SyncFileAdapter';

export interface NativeEpubFolderFile {
  name: string;
  path?: string;
  uri?: string;
  lastModified?: number;
  size?: number;
}

export interface NativeSyncBridge {
  pickSyncFile?: (options?: { create?: boolean }) => Promise<{ name?: string } | null>;
  readSyncFile?: () => Promise<string | null>;
  writeSyncFile?: (content: string) => Promise<void>;
  unlinkSyncFile?: () => Promise<void>;
  describeSyncFile?: () => Promise<{ name: string; lastModified?: number } | null>;
  backupSyncFile?: (content: string) => Promise<void>;
  pickEpubFolder?: () => Promise<{ name?: string } | null>;
  describeEpubFolder?: () => Promise<{ name?: string } | null>;
  unlinkEpubFolder?: () => Promise<void>;
  listEpubFolder?: () => Promise<NativeEpubFolderFile[]>;
  readEpubFolderFile?: (fileRef: {
    path?: string;
    uri?: string;
    name?: string;
  }) => Promise<{ dataBase64: string; name: string } | null>;
  openExternalUrl?: (url: string) => void | Promise<void>;
}

declare global {
  interface Window {
    CRReaderNative?: NativeSyncBridge;
  }
}

const SYNC_LINK_LOST_PATTERNS = [
  /ya no existe/i,
  /se movi[óo]/i,
  /vuelve a vincular/i,
  /could not be found/i,
  /FileNotFound/i,
  /no such file/i,
];

/** El navegador exige un gesto del usuario para conceder el permiso (FS Access). */
export function isSyncPermissionError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? '');
  return /permiso denegado/i.test(message);
}

/** Error de SAF/Electron que indica que el URI/ruta vinculado ya no sirve. */
export function isSyncLinkLostError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? '');
  return SYNC_LINK_LOST_PATTERNS.some((pattern) => pattern.test(message));
}

export function hasNativeSyncBridge(): boolean {
  if (typeof window === 'undefined') return false;
  const bridge = window.CRReaderNative;
  return Boolean(bridge?.pickSyncFile && bridge?.readSyncFile && bridge?.writeSyncFile);
}

/**
 * Adaptador para contenedores nativos (Electron en Windows, WebView Android con
 * un puente JS). El puente debe exponer window.CRReaderNative con los métodos
 * de NativeSyncBridge. Así la app puede leer/escribir el archivo de sync
 * elegido por el usuario en una carpeta de nube sin File System Access API.
 */
export class NativeBridgeAdapter implements SyncFileAdapter {
  private linked = false;

  private bridge(): NativeSyncBridge {
    const bridge = typeof window !== 'undefined' ? window.CRReaderNative : undefined;
    if (!bridge) {
      throw new Error('El puente nativo de sincronización no está disponible.');
    }
    return bridge;
  }

  async isLinked(): Promise<boolean> {
    if (!hasNativeSyncBridge()) return false;
    const bridge = this.bridge();
    if (!bridge.describeSyncFile) return this.linked;
    try {
      const info = await bridge.describeSyncFile();
      this.linked = Boolean(info && typeof info.name === 'string' && info.name.trim());
      return this.linked;
    } catch {
      return false;
    }
  }

  async link(options?: { create?: boolean }): Promise<void> {
    const bridge = this.bridge();
    if (!bridge.pickSyncFile) {
      throw new Error('El puente nativo no permite elegir archivo de sincronización.');
    }
    const picked = await bridge.pickSyncFile({ create: Boolean(options?.create) });
    if (!picked || typeof picked.name !== 'string' || !picked.name) return;
    this.linked = true;
    if (options?.create) {
      // Deja el archivo creado y vacío; el flujo de vinculación escribirá el estado.
      await bridge.writeSyncFile?.('');
    }
  }

  async unlink(): Promise<void> {
    await this.bridge().unlinkSyncFile?.();
    this.linked = false;
  }

  async read(): Promise<string | null> {
    if (!hasNativeSyncBridge()) return null;
    try {
      const value = await this.bridge().readSyncFile?.();
      if (typeof value === 'string') return value;
      // null/undefined no es "archivo vacío": es una lectura inválida.
      // Lanzar evita sobrescribir el archivo remoto con estado local incompleto.
      throw new Error('No se pudo leer el contenido del archivo de sincronización.');
    } catch (err) {
      if (isSyncLinkLostError(err)) this.linked = false;
      throw err;
    }
  }

  async write(content: string): Promise<void> {
    const bridge = this.bridge();
    if (!bridge.writeSyncFile) {
      throw new Error('El puente nativo no permite escribir el archivo de sincronización.');
    }
    try {
      await bridge.writeSyncFile(content);
    } catch (err) {
      if (isSyncLinkLostError(err)) this.linked = false;
      throw err;
    }
  }

  async backup(content: string): Promise<void> {
    try {
      await this.bridge().backupSyncFile?.(content);
    } catch {
      // El respaldo es best-effort.
    }
  }

  async describe(): Promise<{ name: string; lastModified?: number } | null> {
    if (!hasNativeSyncBridge()) return null;
    try {
      const info = await window.CRReaderNative?.describeSyncFile?.();
      if (!info || typeof info.name !== 'string' || !info.name.trim()) return null;
      return typeof info.lastModified === 'number'
        ? { name: info.name, lastModified: info.lastModified }
        : { name: info.name };
    } catch {
      return null;
    }
  }
}
