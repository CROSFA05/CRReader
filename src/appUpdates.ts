export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseName: string;
  releaseUrl: string;
  publishedAt: string;
  notes: string;
  assetName: string;
  assetUrl: string;
  assetSize: number;
  canAutoUpdate: boolean;
  platform: 'desktop' | 'android';
}

export interface UpdateInstallResult {
  status: 'up-to-date' | 'permission-required' | 'installing';
  currentVersion?: string;
  version?: string;
}

export interface UpdateProgress {
  percent: number;
  downloadedBytes?: number;
  totalBytes?: number;
}

export interface NativeUpdateBridge {
  checkForUpdate?: () => Promise<UpdateCheckResult>;
  installUpdate?: () => Promise<UpdateInstallResult>;
  onUpdateProgress?: (callback: (progress: UpdateProgress) => void) => void;
  removeUpdateProgress?: () => void;
}

export const APP_VERSION: string =
  typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';

export function compareVersions(a: string, b: string): number {
  const left = String(a || '')
    .split('.')
    .map((part) => {
      const match = String(part).match(/^\d+/);
      return match ? Number(match[0]) : 0;
    });
  const right = String(b || '')
    .split('.')
    .map((part) => {
      const match = String(part).match(/^\d+/);
      return match ? Number(match[0]) : 0;
    });
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const x = left[i] || 0;
    const y = right[i] || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

export function isVersionNewer(latest: string, current: string): boolean {
  const normalizedLatest = String(latest || '').trim().replace(/^v/i, '');
  const normalizedCurrent = String(current || '').trim().replace(/^v/i, '');
  return compareVersions(normalizedLatest, normalizedCurrent) > 0;
}

function updateBridge(): NativeUpdateBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as unknown as { CRReaderNative?: NativeUpdateBridge }).CRReaderNative;
  return bridge ?? null;
}

export function hasNativeUpdateBridge(): boolean {
  const bridge = updateBridge();
  return Boolean(bridge?.checkForUpdate && bridge?.installUpdate);
}

export async function checkForUpdates(): Promise<UpdateCheckResult> {
  const bridge = updateBridge();
  if (!bridge?.checkForUpdate) {
    throw new Error('La actualización automática no está disponible en este entorno.');
  }
  return bridge.checkForUpdate();
}

export async function installUpdate(): Promise<UpdateInstallResult> {
  const bridge = updateBridge();
  if (!bridge?.installUpdate) {
    throw new Error('La actualización automática no está disponible en este entorno.');
  }
  return bridge.installUpdate();
}

export function subscribeUpdateProgress(listener: (progress: UpdateProgress) => void): () => void {
  const bridge = updateBridge();
  if (!bridge?.onUpdateProgress) return () => {};
  bridge.onUpdateProgress(listener);
  return () => bridge.removeUpdateProgress?.();
}

export function getUpdateErrorMessage(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : error && typeof error === 'object' && 'message' in error
          ? String((error as { message?: unknown }).message ?? '')
          : '';
  const message = raw
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^Error:\s*/i, '')
    .trim();
  return message || 'No se pudo completar la operación. Inténtalo de nuevo.';
}
