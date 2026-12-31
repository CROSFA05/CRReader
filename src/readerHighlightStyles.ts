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
    swatchClass: 'bg-[#ffd000]',
    rgba: 'rgba(255, 208, 0, 0.42)',
    hex: '#ffd000',
    fg: '#111111',
    fillOpacity: 0.42,
  },
  rose: {
    label: 'Rosa',
    swatchClass: 'bg-[#ff3d8b]',
    rgba: 'rgba(255, 61, 139, 0.42)',
    hex: '#ff3d8b',
    fg: '#ffffff',
    fillOpacity: 0.42,
  },
  mint: {
    label: 'Menta',
    swatchClass: 'bg-[#00e86d]',
    rgba: 'rgba(0, 232, 109, 0.42)',
    hex: '#00e86d',
    fg: '#111111',
    fillOpacity: 0.42,
  },
  sky: {
    label: 'Cielo',
    swatchClass: 'bg-[#00b8ff]',
    rgba: 'rgba(0, 184, 255, 0.42)',
    hex: '#00b8ff',
    fg: '#111111',
    fillOpacity: 0.42,
  },
  violet: {
    label: 'Violeta',
    swatchClass: 'bg-[#b84dff]',
    rgba: 'rgba(184, 77, 255, 0.42)',
    hex: '#b84dff',
    fg: '#ffffff',
    fillOpacity: 0.42,
  },
};

function normalizeChannel(v: string): number {
  return Math.max(0, Math.min(255, Number(v)));
}

const LEGACY_HIGHLIGHT_RGBA: Record<string, HighlightColor> = {
  '255,204,0': 'amber',
  '255,45,117': 'rose',
  '0,230,118': 'mint',
  '0,176,255': 'sky',
};

function matchHighlightColorByRgb(r: number, g: number, b: number): HighlightColor | null {
  for (const [name, entry] of Object.entries(HIGHLIGHT_PALETTE)) {
    const m = entry.rgba.match(/^rgba\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)/i);
    if (!m) continue;
    if (normalizeChannel(m[1]) === r && normalizeChannel(m[2]) === g && normalizeChannel(m[3]) === b) {
      return name as HighlightColor;
    }
  }
  const legacy = LEGACY_HIGHLIGHT_RGBA[`${r},${g},${b}`];
  return legacy ?? null;
}

export function resolveHighlightColorName(
  color: string | undefined | null
): HighlightColor {
  const raw = String(color ?? '').trim().toLowerCase();
  if (raw in HIGHLIGHT_PALETTE) return raw as HighlightColor;

  const rgbaMatch = raw.match(/^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)/i);
  if (rgbaMatch) {
    const r = normalizeChannel(rgbaMatch[1]);
    const g = normalizeChannel(rgbaMatch[2]);
    const b = normalizeChannel(rgbaMatch[3]);
    const match = matchHighlightColorByRgb(r, g, b);
    if (match) return match;
  }

  const hex = raw.replace('#', '');
  for (const [name, entry] of Object.entries(HIGHLIGHT_PALETTE)) {
    if (entry.hex.replace('#', '').toLowerCase() === hex) return name as HighlightColor;
  }

  const normalized = normalizeHighlightColor(color);
  if (normalized in HIGHLIGHT_PALETTE) return normalized as HighlightColor;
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
    const match = matchHighlightColorByRgb(r, g, b);
    if (match) return HIGHLIGHT_PALETTE[match].rgba;
  }

  const hex = raw.replace('#', '').toLowerCase();
  for (const entry of Object.values(HIGHLIGHT_PALETTE)) {
    if (entry.hex.replace('#', '').toLowerCase() === hex) return entry.rgba;
  }
  return raw;
}

export const READER_HIGHLIGHT_CSS = `
::highlight(cr-amber),
mark[data-cr-color="amber"],
.cr-highlight-amber {
  background-color: rgba(255, 208, 0, 0.42) !important;
}

::highlight(cr-rose),
mark[data-cr-color="rose"],
.cr-highlight-rose {
  background-color: rgba(255, 61, 139, 0.42) !important;
}

::highlight(cr-mint),
mark[data-cr-color="mint"],
.cr-highlight-mint {
  background-color: rgba(0, 232, 109, 0.42) !important;
}

::highlight(cr-sky),
mark[data-cr-color="sky"],
.cr-highlight-sky {
  background-color: rgba(0, 184, 255, 0.42) !important;
}

::highlight(cr-violet),
mark[data-cr-color="violet"],
.cr-highlight-violet {
  background-color: rgba(184, 77, 255, 0.42) !important;
}

mark[data-cr-color],
.cr-highlight-amber,
.cr-highlight-rose,
.cr-highlight-mint,
.cr-highlight-sky,
.cr-highlight-violet {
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
