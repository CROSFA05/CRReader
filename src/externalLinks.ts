const ALLOWED_EXTERNAL_PROTOCOL = /^(https?:|mailto:|tel:)/i;

/** Abre un enlace externo de forma controlada (Android Browser / Electron / navegador). */
export function openExternalLink(rawUrl: string): boolean {
  let url = rawUrl.trim();
  if (!url) return false;
  if (url.startsWith('//')) url = `https:${url}`;
  if (!ALLOWED_EXTERNAL_PROTOCOL.test(url)) return false;

  const native = (
    window as Window & {
      CRReaderNative?: { openExternalUrl?: (url: string) => void | Promise<void> };
    }
  ).CRReaderNative;

  const openFallback = () => {
    try {
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {}
  };

  if (native?.openExternalUrl) {
    try {
      const result = native.openExternalUrl(url);
      if (result && typeof (result as Promise<void>).catch === 'function') {
        void (result as Promise<void>).catch(() => openFallback());
      }
      return true;
    } catch {
      // Fallback abajo.
    }
  }
  openFallback();
  return true;
}
