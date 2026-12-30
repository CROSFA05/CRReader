import type { HighlightColor } from './types';

export const HIGHLIGHT_PALETTE: Record<
  HighlightColor,
  {
    label: string;
    swatchClass: string;
    rgba: string;
    hex: string;
    fg: string;
    fillOpacity: number;
  }
> = {
  amber: {
    label: 'Ámbar',
    swatchClass: 'bg-[#ffcc00]',
    rgba: 'rgba(255, 204, 0, 0.35)',
    hex: '#ffcc00',
    fg: '#111111',
    fillOpacity: 0.35,
  },
  rose: {
    label: 'Rosa',
    swatchClass: 'bg-[#ff2d75]',
    rgba: 'rgba(255, 45, 117, 0.35)',
    hex: '#ff2d75',
    fg: '#ffffff',
    fillOpacity: 0.35,
  },
  mint: {
    label: 'Menta',
    swatchClass: 'bg-[#00e676]',
    rgba: 'rgba(0, 230, 118, 0.35)',
    hex: '#00e676',
    fg: '#111111',
    fillOpacity: 0.35,
  },
  sky: {
    label: 'Cielo',
    swatchClass: 'bg-[#00b0ff]',
    rgba: 'rgba(0, 176, 255, 0.35)',
    hex: '#00b0ff',
    fg: '#111111',
    fillOpacity: 0.35,
  },
};

function normalizeChannel(v: string): number {
  return Math.max(0, Math.min(255, Number(v)));
}

export function resolveHighlightColorName(
  color: string | undefined | null
): HighlightColor {
  const normalized = normalizeHighlightColor(color);
  if (normalized in HIGHLIGHT_PALETTE) {
    return normalized as HighlightColor;
  }
  const rgbaMatch = normalized.match(/^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)/i);
  if (rgbaMatch) {
    const r = normalizeChannel(rgbaMatch[1]);
    const g = normalizeChannel(rgbaMatch[2]);
    const b = normalizeChannel(rgbaMatch[3]);
    for (const [name, entry] of Object.entries(HIGHLIGHT_PALETTE)) {
      const m = entry.rgba.match(/^rgba\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)/i);
      if (!m) continue;
      if (normalizeChannel(m[1]) === r && normalizeChannel(m[2]) === g && normalizeChannel(m[3]) === b) {
        return name as HighlightColor;
      }
    }
  }
  return 'amber';
}

export function normalizeHighlightColor(color: string | undefined | null): string {
  if (!color) return HIGHLIGHT_PALETTE.amber.rgba;
  const raw = String(color).trim();
  const lower = raw.toLowerCase();
  if (lower in HIGHLIGHT_PALETTE) return HIGHLIGHT_PALETTE[lower as HighlightColor].rgba;

  const rgbaMatch = raw.match(/^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)/i);
  if (rgbaMatch) {
    const r = normalizeChannel(rgbaMatch[1]);
    const g = normalizeChannel(rgbaMatch[2]);
    const b = normalizeChannel(rgbaMatch[3]);
    for (const entry of Object.values(HIGHLIGHT_PALETTE)) {
      const m = entry.rgba.match(/^rgba\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)/i);
      if (!m) continue;
      if (normalizeChannel(m[1]) === r && normalizeChannel(m[2]) === g && normalizeChannel(m[3]) === b) {
        return entry.rgba;
      }
    }
  }

  const hex = raw.replace('#', '').toLowerCase();
  for (const entry of Object.values(HIGHLIGHT_PALETTE)) {
    if (entry.hex.replace('#', '').toLowerCase() === hex) return entry.rgba;
  }
  return raw;
}

export const READER_HIGHLIGHT_CSS = `
svg[data-cr-overlay], svg.foliate-overlayer, svg[part="overlayer"] {
  pointer-events: none !important;
}
::highlight(cr-amber),
mark[data-cr-color="amber"],
.cr-highlight-amber {
  background-color: rgba(255, 204, 0, 0.35) !important;
}

::highlight(cr-rose),
mark[data-cr-color="rose"],
.cr-highlight-rose {
  background-color: rgba(255, 45, 117, 0.35) !important;
}

::highlight(cr-mint),
mark[data-cr-color="mint"],
.cr-highlight-mint {
  background-color: rgba(0, 230, 118, 0.35) !important;
}

::highlight(cr-sky),
mark[data-cr-color="sky"],
.cr-highlight-sky {
  background-color: rgba(0, 176, 255, 0.35) !important;
}

mark[data-cr-color],
.cr-highlight-amber,
.cr-highlight-rose,
.cr-highlight-mint,
.cr-highlight-sky {
  color: inherit !important;
}

svg[data-cr-overlay] {
  mix-blend-mode: normal !important;
  opacity: 1 !important;
}

svg[data-cr-overlay] g {
  mix-blend-mode: normal !important;
  opacity: 1 !important;
}

svg[data-cr-overlay] rect,
svg[data-cr-overlay] path,
.foliate-highlight {
  mix-blend-mode: normal !important;
}
`;