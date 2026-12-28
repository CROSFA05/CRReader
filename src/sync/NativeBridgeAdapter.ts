import type { NativeUpdateBridge } from '../appUpdates';
import type { SyncFileAdapter } from './SyncFileAdapter';

export interface NativeEpubFolderFile {
  name: string;
  path?: string;
  uri?: string;
  lastModified?: number;
  size?: number;
}

export interface NativeSyncBridge extends NativeUpdateBridge {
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
  isDesktop?: boolean;
  platform?: string;
  setWindowChrome?: (options: {
    color?: string;
    symbolColor?: string;
    height?: number;
  }) => Promise<boolean> | boolean;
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

export function isSyncPermissionError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? '');
  return /permiso denegado/i.test(message);
}

export function isSyncLinkLostError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? '');
  return SYNC_LINK_LOST_PATTERNS.some((pattern) => pattern.test(message));
}

export function hasNativeSyncBridge(): boolean {
  if (typeof window === 'undefined') return false;
  const bridge = window.CRReaderNative;
  return Boolean(bridge?.pickSyncFile && bridge?.readSyncFile && bridge?.writeSyncFile);
}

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
