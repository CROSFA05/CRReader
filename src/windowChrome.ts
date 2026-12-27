const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

/**
 * Converts a CSS color value (hex or rgb/rgba) to the opaque #rrggbb format
 * required by Electron's window chrome APIs.
 */
export function normalizeChromeColor(input: string | null | undefined): string | null {
  if (!input) return null;
  const value = input.trim();
  if (!value) return null;
  if (/^#[0-9a-f]{3}$/i.test(value)) {
    const [, r, g, b] = value;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  if (/^#[0-9a-f]{6}$/i.test(value)) return value.toLowerCase();
  if (/^#[0-9a-f]{8}$/i.test(value)) return `#${value.slice(1, 7)}`.toLowerCase();
  const rgb = value.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (rgb) {
    const toHex = (part: string) =>
      Math.max(0, Math.min(255, Math.round(Number(part))))
        .toString(16)
        .padStart(2, '0');
    return `#${toHex(rgb[1])}${toHex(rgb[2])}${toHex(rgb[3])}`;
  }
  return null;
}

export function isDesktopShell(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.CRReaderNative?.isDesktop);
}

export function markDesktopDocument(): void {
  if (typeof document === 'undefined') return;
  const bridge = typeof window !== 'undefined' ? window.CRReaderNative : undefined;
  const isDesktop = Boolean(bridge?.isDesktop);
  document.documentElement.classList.toggle('desktop-window', isDesktop);
  if (bridge?.platform) {
    document.documentElement.dataset.platform = bridge.platform;
  }
}

export function syncDesktopWindowChrome(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const bridge = window.CRReaderNative;
  if (!bridge?.isDesktop || !bridge.setWindowChrome) return;
  const styles = getComputedStyle(document.documentElement);
  const color =
    normalizeChromeColor(styles.getPropertyValue('--bg-surface')) ?? '#17181d';
  const symbolColor =
    normalizeChromeColor(styles.getPropertyValue('--text-primary')) ?? '#f0ece4';
  if (!HEX_COLOR_PATTERN.test(color) || !HEX_COLOR_PATTERN.test(symbolColor)) return;
  try {
    void Promise.resolve(
      bridge.setWindowChrome({
        color,
        symbolColor,
        height: 60,
      })
    ).catch(() => undefined);
  } catch {
    // La ventana puede no exponer controles nativos (web/Android).
  }
}
