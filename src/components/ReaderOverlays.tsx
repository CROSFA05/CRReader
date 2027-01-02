import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, Dispatch, ReactNode, RefObject, SetStateAction } from 'react';
import {
  FONT_OPTIONS,
  MENU_SURFACE_CLASS,
  type ReaderDrawerTab,
  type ThemeOption,
} from '../constants/appConfig';
import type { ReaderSearchHit } from '../FoliateReaderStage';
import { HIGHLIGHT_PALETTE } from '../readerHighlightStyles';
import type {
  AnnotationRecord,
  CRReaderSettings,
  HighlightColor,
  ReaderTypography,
  SearchEngineId,
  ThemeId,
} from '../types';
import { MenuCloseButton, SimpleIcon } from './Icons';

const PALETTE_ENTRIES = (Object.keys(HIGHLIGHT_PALETTE) as HighlightColor[]).map(
  (id) => ({ id, ...HIGHLIGHT_PALETTE[id] })
);

function swatchStyle(hex: string): CSSProperties {
  return { '--swatch': hex } as CSSProperties;
}

function noteStyle(hex: string): CSSProperties {
  return { '--note-color': hex } as CSSProperties;
}

function rangeStyle(value: number, min: number, max: number): CSSProperties {
  const pct = max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0;
  return { '--fill': `${pct}%` } as CSSProperties;
}

function themeButtonStyle(theme: ThemeOption): CSSProperties | undefined {
  if (!theme.custom) return undefined;
  return {
    '--bg-app': theme.custom.bg,
    '--bg-surface': theme.custom.surface,
    '--bg-card': theme.custom.card,
    '--text-primary': theme.custom.text,
    '--text-muted': theme.custom.muted,
    '--accent': theme.custom.accent,
    '--border': theme.custom.border,
  } as CSSProperties;
}

function useClampedMenuPosition<T extends HTMLElement>(
  ref: RefObject<T | null>,
  x: number,
  y: number,
  open: boolean,
  anchor?: { top: number; bottom: number }
): { x: number; y: number } {
  const [pos, setPos] = useState({ x, y });

  useLayoutEffect(() => {
    if (!open) return;
    const el = ref.current;
    if (!el) return;
    const place = () => {
      const width = el.offsetWidth;
      const height = el.offsetHeight;
      const margin = 8;
      const gap = 10;
      const maxX = Math.max(margin, window.innerWidth - width - margin);
      const maxY = Math.max(margin, window.innerHeight - height - margin);
      const nx = Math.max(margin, Math.min(x, maxX));

      let ny = Math.max(margin, Math.min(y, maxY));
      if (anchor) {
        const below = anchor.bottom + gap;
        const above = anchor.top - height - gap;
        const fitsBelow = below + height <= window.innerHeight - margin;
        const fitsAbove = above >= margin;
        if (fitsBelow) ny = below;
        else if (fitsAbove) ny = above;
        else ny = below; // fallback; will be clamped
        ny = Math.max(margin, Math.min(ny, maxY));
      }

      setPos((prev) => (prev.x === nx && prev.y === ny ? prev : { x: nx, y: ny }));
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open, ref, x, y, anchor]);

  return open ? pos : { x, y };
}

interface ReaderPopupStackProps {
  open: boolean;
  x: number;
  y: number;
  anchorTop?: number;
  anchorBottom?: number;
  children: ReactNode;
}

/**
 * Coloca los popups de selección (menú contextual + diccionario) como un
 * único bloque para que nunca se superpongan: en fila cuando hay ancho
 * suficiente y apilados en vertical en pantallas estrechas.
 */
export function ReaderPopupStack({
  open,
  x,
  y,
  anchorTop,
  anchorBottom,
  children,
}: ReaderPopupStackProps) {
  const stackRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ x, y });

  useLayoutEffect(() => {
    if (!open) return;
    const el = stackRef.current;
    if (!el) return;
    let frame = 0;
    const place = () => {
      const width = el.offsetWidth;
      const height = el.offsetHeight;
      const margin = 8;
      const gap = 10;
      const maxX = Math.max(margin, window.innerWidth - width - margin);
      const maxY = Math.max(margin, window.innerHeight - height - margin);
      const nx = Math.max(margin, Math.min(x, maxX));

      let ny = Math.max(margin, Math.min(y, maxY));
      if (anchorTop != null && anchorBottom != null) {
        const below = anchorBottom + gap;
        const above = anchorTop - height - gap;
        const fitsBelow = below + height <= window.innerHeight - margin;
        const fitsAbove = above >= margin;
        if (fitsBelow) ny = below;
        else if (fitsAbove) ny = above;
        else ny = below;
        ny = Math.max(margin, Math.min(ny, maxY));
      }

      setPos((prev) => (prev.x === nx && prev.y === ny ? prev : { x: nx, y: ny }));
    };
    const schedulePlace = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };

    place();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedulePlace) : null;
    observer?.observe(el);
    window.addEventListener('resize', schedulePlace);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize', schedulePlace);
    };
  }, [open, x, y, anchorTop, anchorBottom]);

  if (!open) return null;
  return (
    <div
      ref={stackRef}
      className="reader-popup-stack"
      style={{ left: pos.x, top: pos.y }}
    >
      {children}
    </div>
  );
}

interface ReaderContextMenuProps {
  open: boolean;
  x: number;
  y: number;
  anchorTop?: number;
  anchorBottom?: number;
  quote: string;
  searchEngine: SearchEngineId;
  allowCopy: boolean;
  isAndroid?: boolean;
  descriptive?: boolean;
  inline?: boolean;
  menuRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onHighlight: (color: HighlightColor) => void;
  onAddNote: () => void;
  onWebSearch: () => void;
  onCopy: () => void;
}

export function ReaderContextMenu({
  open,
  x,
  y,
  anchorTop,
  anchorBottom,
  quote,
  searchEngine,
  allowCopy,
  isAndroid: _isAndroid = false,
  descriptive = true,
  inline = false,
  menuRef,
  onClose,
  onHighlight,
  onAddNote,
  onWebSearch,
  onCopy,
}: ReaderContextMenuProps) {
  const pos = useClampedMenuPosition(
    menuRef,
    x,
    y,
    open && !inline,
    anchorTop != null && anchorBottom != null ? { top: anchorTop, bottom: anchorBottom } : undefined
  );
  const [showColors] = useState(true);
  if (!open) return null;

  if (!descriptive) {
    return (
      <div
        ref={menuRef}
        onPointerDown={(e) => e.stopPropagation()}
        style={inline ? undefined : { left: pos.x, top: pos.y }}
        className={`${MENU_SURFACE_CLASS} reader-menu reader-context-menu ${inline ? 'relative' : 'fixed z-50'} max-w-[calc(100vw-1rem)] rounded-2xl px-2 py-1.5 text-xs`}
      >
        <div className="flex items-center gap-1 overflow-x-auto">
          <div className="flex items-center gap-0.5 pr-1">
            {PALETTE_ENTRIES.map((color) => (
              <button
                key={color.id}
                type="button"
                onClick={() => onHighlight(color.id)}
                style={swatchStyle(color.hex)}
                className="reader-color-dot-btn shrink-0"
                title={`Subrayar en ${color.label}`}
                aria-label={`Subrayar en ${color.label}`}
              >
                <span aria-hidden="true" />
              </button>
            ))}
          </div>
          <div className="h-7 w-px shrink-0 bg-[var(--border)]/70" aria-hidden="true" />
          <button
            type="button"
            onClick={onAddNote}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-primary)] active:bg-[color-mix(in_srgb,var(--text-primary)_10%,transparent)]"
            title="Agregar nota"
            aria-label="Agregar nota"
          >
            <SimpleIcon name="edit" className="h-5 w-5" />
          </button>
          <button
            type="button"
            disabled={!quote}
            onClick={onWebSearch}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-primary)] disabled:opacity-40 active:bg-[color-mix(in_srgb,var(--text-primary)_10%,transparent)]"
            title={`Buscar en la web (${searchEngine})`}
            aria-label="Buscar en la web"
          >
            <SimpleIcon name="search" className="h-5 w-5" />
          </button>
          <button
            type="button"
            disabled={!quote || !allowCopy}
            onClick={onCopy}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-primary)] disabled:opacity-40 active:bg-[color-mix(in_srgb,var(--text-primary)_10%,transparent)]"
            title="Copiar texto"
            aria-label="Copiar texto"
          >
            <SimpleIcon name="copy" className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-muted)] active:bg-[color-mix(in_srgb,var(--text-primary)_10%,transparent)]"
            title="Cerrar"
            aria-label="Cerrar menú de selección"
          >
            <SimpleIcon name="close" className="h-5 w-5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={menuRef}
      onPointerDown={(e) => e.stopPropagation()}
      style={inline ? undefined : { left: pos.x, top: pos.y }}
      className={`${MENU_SURFACE_CLASS} reader-menu reader-context-menu ${inline ? 'relative' : 'fixed z-50'} w-[19rem] max-w-[calc(100vw-1.5rem)] p-3 text-xs`}
    >
      <div className="reader-menu-header mb-3 border-b border-[var(--border)]/60 pb-2.5">
        <span className="reader-menu-icon">
          <SimpleIcon name="edit" className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="reader-menu-eyebrow">Selección</div>
          <div className="reader-menu-title truncate">
            {quote ? 'Acciones del texto' : 'Acciones del lector'}
          </div>
        </div>
        <MenuCloseButton onClick={onClose} label="Cerrar menú contextual" />
      </div>

      {quote ? (
        <div className="reader-quote-card mb-3 px-3 py-2 text-[11.5px] leading-relaxed text-[var(--text-primary)]">
          <span className="line-clamp-2">“{quote}”</span>
        </div>
      ) : null}

      <div className="mb-2.5">
        <div className="reader-menu-label mb-1.5 px-0.5">Subrayar</div>
        {showColors ? (
          <div className="grid grid-cols-4 gap-1.5">
            {PALETTE_ENTRIES.map((color) => (
              <button
                key={color.id}
                type="button"
                onClick={() => onHighlight(color.id)}
                style={swatchStyle(color.hex)}
                className="reader-color-btn"
                title={`Subrayar en ${color.label}`}
              >
                <span className="reader-color-dot" aria-hidden="true" />
                <span>{color.label}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="space-y-0.5 border-t border-[var(--border)]/55 pt-2">
        <button
          type="button"
          onClick={onAddNote}
          className="reader-menu-item min-h-11 px-2.5 py-2 md:min-h-0 md:py-1.5"
        >
          <span className="reader-menu-item-icon">
            <SimpleIcon name="edit" className="h-4 w-4" />
          </span>
          <span className="flex-1 text-left text-[13px] font-medium">Agregar nota</span>
          <span className="reader-menu-hint">Nota</span>
        </button>

        <button
          type="button"
          disabled={!quote}
          onClick={onWebSearch}
          className="reader-menu-item min-h-11 px-2.5 py-2 md:min-h-0 md:py-1.5"
        >
          <span className="reader-menu-item-icon">
            <SimpleIcon name="search" className="h-4 w-4" />
          </span>
          <span className="flex-1 text-left text-[13px] font-medium">Buscar en la web</span>
          <span className="reader-menu-hint">{searchEngine}</span>
        </button>

        <button
          type="button"
          disabled={!quote || !allowCopy}
          onClick={onCopy}
          className="reader-menu-item min-h-11 px-2.5 py-2 md:min-h-0 md:py-1.5"
        >
          <span className="reader-menu-item-icon">
            <SimpleIcon name="copy" className="h-4 w-4" />
          </span>
          <span className="flex-1 text-left text-[13px] font-medium">Copiar texto</span>
          <span className="reader-menu-kbd hidden sm:inline">Ctrl+C</span>
        </button>
      </div>
    </div>
  );
}

interface DictionaryPopupEntry {
  word: string;
  word_norm: string;
  pos: string;
  definition: string;
}

interface DictionaryPopupProps {
  open: boolean;
  x: number;
  y: number;
  anchorTop?: number;
  anchorBottom?: number;
  word: string;
  entries: DictionaryPopupEntry[];
  loading?: boolean;
  isAndroid?: boolean;
  inline?: boolean;
  menuRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
}

export function DictionaryPopup({
  open,
  x,
  y,
  anchorTop,
  anchorBottom,
  word,
  entries,
  loading = false,
  isAndroid = false,
  inline = false,
  menuRef,
  onClose,
}: DictionaryPopupProps) {
  const pos = useClampedMenuPosition(
    menuRef,
    x,
    y,
    open && !inline,
    anchorTop != null && anchorBottom != null ? { top: anchorTop, bottom: anchorBottom } : undefined
  );
  const [collapsed, setCollapsed] = useState(true);
  useEffect(() => {
    if (open) setCollapsed(true);
  }, [open, word]);
  if (!open) return null;
  return (
    <div
      ref={menuRef}
      onPointerDown={(e) => e.stopPropagation()}
      style={inline ? undefined : { left: pos.x, top: pos.y }}
      className={`${MENU_SURFACE_CLASS} reader-menu reader-context-menu ${inline ? 'relative' : 'fixed z-50'} ${isAndroid ? 'w-[16rem] max-w-[calc(100vw-1rem)] p-2.5' : 'w-[18rem] max-w-[calc(100vw-1.5rem)] p-3'} text-xs`}
    >
      <div className={`reader-menu-header ${collapsed ? '' : 'border-b border-[var(--border)]/60'} ${isAndroid ? (collapsed ? 'mb-0 pb-0' : 'mb-2 pb-2') : (collapsed ? 'mb-0 pb-0' : 'mb-2.5 pb-2.5')}`}>
        <span className="reader-menu-icon">
          <SimpleIcon name="search" className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="reader-menu-eyebrow">Diccionario</div>
          <div className="reader-menu-title truncate">{word}</div>
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="menu-close-btn inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)]/70"
          aria-label={collapsed ? 'Expandir diccionario' : 'Colapsar diccionario'}
          title={collapsed ? 'Expandir' : 'Colapsar'}
        >
          <SimpleIcon name="chevron" className={`h-4 w-4 transition-transform ${collapsed ? 'rotate-90' : '-rotate-90'}`} />
        </button>
        <MenuCloseButton onClick={onClose} label="Cerrar diccionario" />
      </div>

      {!collapsed && (loading ? (
        <div className="px-1 py-2 text-[12px] text-[var(--text-muted)]">Buscando definición...</div>
      ) : entries.length > 0 ? (
        <div className="reader-dict-entries max-h-56 space-y-2 overflow-auto pr-1">
          {entries.slice(0, 6).map((entry, index) => (
            <div key={`${entry.word_norm}-${entry.pos}-${index}`} className="reader-dict-entry text-[12px] leading-relaxed text-[var(--text-muted)]">
              <div className="mb-0.5 flex items-center gap-2">
                <span className="inline-flex rounded bg-[color-mix(in_srgb,var(--text-primary)_8%,transparent)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--text-primary)]">
                  {entry.pos || 'def'}
                </span>
                {entry.word && entry.word !== word ? (
                  <span className="truncate text-[11px] text-[var(--text-muted)]">{entry.word}</span>
                ) : null}
              </div>
              <div className="text-[var(--text-primary)]">{entry.definition}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="px-1 py-2 text-[12px] text-[var(--text-muted)]">No se encontró definición local.</div>
      ))}
    </div>
  );
}

interface AnnotationContextMenuProps {
  open: boolean;
  x: number;
  y: number;
  anchorTop?: number;
  anchorBottom?: number;
  quote: string;
  note: string;
  color: HighlightColor;
  allowCopy: boolean;
  isAndroid?: boolean;
  descriptive?: boolean;
  menuRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onChangeColor: (color: HighlightColor) => void;
  onEditNote: () => void;
  onExpand: () => void;
  onDelete: () => void;
  onCopy: () => void;
}

export function AnnotationContextMenu({
  open,
  x,
  y,
  anchorTop,
  anchorBottom,
  quote,
  note,
  color,
  allowCopy,
  isAndroid = false,
  descriptive = true,
  menuRef,
  onClose,
  onChangeColor,
  onEditNote,
  onExpand,
  onDelete,
  onCopy,
}: AnnotationContextMenuProps) {
  const pos = useClampedMenuPosition(menuRef, x, y, open, anchorTop != null && anchorBottom != null ? { top: anchorTop, bottom: anchorBottom } : undefined);
  const [showColors, setShowColors] = useState(false);
  const [showNote, setShowNote] = useState(false);
  if (!open) return null;
  const colorMeta = HIGHLIGHT_PALETTE[color] ?? HIGHLIGHT_PALETTE.amber;

  if (!descriptive) {
    return (
      <div
        ref={menuRef}
        onPointerDown={(e) => e.stopPropagation()}
        style={{ left: pos.x, top: pos.y, ...noteStyle(colorMeta.hex) }}
        className={`${MENU_SURFACE_CLASS} reader-menu reader-context-menu fixed z-50 max-w-[calc(100vw-1rem)] rounded-2xl px-2 py-1.5 text-xs`}
      >
        <div className="flex items-center gap-1 overflow-x-auto">
          <div className="flex items-center gap-0.5 pr-1">
            {PALETTE_ENTRIES.map((c) => {
              const selected = c.id === color;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onChangeColor(c.id)}
                  style={swatchStyle(c.hex)}
                  className={`reader-color-dot-btn shrink-0 ${selected ? 'is-active' : ''}`}
                  title={`Color ${c.label}`}
                  aria-label={`Color ${c.label}`}
                  aria-pressed={selected}
                >
                  <span aria-hidden="true" />
                </button>
              );
            })}
          </div>
          <div className="h-7 w-px shrink-0 bg-[var(--border)]/70" aria-hidden="true" />
          <button
            type="button"
            onClick={onEditNote}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--text-primary)] active:bg-[color-mix(in_srgb,var(--text-primary)_10%,transparent)]"
            title={note ? 'Editar nota' : 'Agregar nota'}
            aria-label={note ? 'Editar nota' : 'Agregar nota'}
          >
            <SimpleIcon name="edit" className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onExpand}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--text-primary)] active:bg-[color-mix(in_srgb,var(--text-primary)_10%,transparent)]"
            title="Ver en grande"
            aria-label="Ver en grande"
          >
            <SimpleIcon name="expand" className="h-5 w-5" />
          </button>
          <button
            type="button"
            disabled={!allowCopy || !quote}
            onClick={onCopy}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--text-primary)] disabled:opacity-40 active:bg-[color-mix(in_srgb,var(--text-primary)_10%,transparent)]"
            title="Copiar texto"
            aria-label="Copiar texto"
          >
            <SimpleIcon name="copy" className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-red-400 active:bg-[color-mix(in_srgb,#f87171_12%,transparent)]"
            title="Borrar"
            aria-label="Borrar anotación"
          >
            <SimpleIcon name="trash" className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--text-muted)] active:bg-[color-mix(in_srgb,var(--text-primary)_10%,transparent)]"
            title="Cerrar"
            aria-label="Cerrar menú de nota"
          >
            <SimpleIcon name="close" className="h-5 w-5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={menuRef}
      onPointerDown={(e) => e.stopPropagation()}
      style={{ left: pos.x, top: pos.y, ...noteStyle(colorMeta.hex) }}
      className={`${MENU_SURFACE_CLASS} reader-menu reader-context-menu fixed z-50 ${isAndroid ? 'w-[17rem] max-w-[calc(100vw-1rem)] p-2.5' : 'w-[19rem] max-w-[calc(100vw-1.5rem)] p-3'} text-xs`}
    >
      <div className={`reader-menu-header border-b border-[var(--border)]/60 ${isAndroid ? 'mb-2 pb-2' : 'mb-3 pb-2.5'}`}>
        <span className="reader-menu-icon">
          <SimpleIcon name="edit" className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="reader-menu-eyebrow">Anotación</div>
          <div className="reader-menu-title truncate">Nota / subrayado</div>
        </div>
        <MenuCloseButton onClick={onClose} label="Cerrar menú de nota" />
      </div>

      {!isAndroid && quote ? (
        <div className="reader-quote-card mb-2.5 px-3 py-2 text-[11.5px] leading-relaxed text-[var(--text-primary)]">
          <span className="line-clamp-2">“{quote}”</span>
        </div>
      ) : null}

      {note ? (
        <div className={`${isAndroid ? 'mb-2 px-2.5 py-1.5' : 'mb-2.5 px-3 py-2'} rounded-xl border border-[var(--border)]/60 bg-[var(--bg-card)]/55`}>
          {isAndroid ? (
            <button type="button" onClick={() => setShowNote((v) => !v)} className="flex w-full items-center justify-between text-left">
              <span className="reader-menu-label">Nota</span>
              <span className="text-[11px] text-[var(--text-muted)]">{showNote ? 'Ocultar' : 'Mostrar'}</span>
            </button>
          ) : (
            <div className="reader-menu-label mb-1">Nota</div>
          )}
          {(!isAndroid || showNote) ? (
            <div className={`${isAndroid ? 'mt-1' : ''} line-clamp-3 whitespace-pre-wrap text-[11.5px] leading-relaxed text-[var(--text-primary)]`}>
              {note}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className={isAndroid ? 'mb-2' : 'mb-2.5'}>
        {isAndroid ? (
          <button type="button" onClick={() => setShowColors((v) => !v)} className="mb-1 flex w-full items-center justify-between rounded-lg px-1 py-1 text-left">
            <span className="reader-menu-label">Color</span>
            <span className="text-[11px] text-[var(--text-muted)]">{showColors ? 'Ocultar' : 'Mostrar'}</span>
          </button>
        ) : (
          <div className={`reader-menu-label px-0.5 ${isAndroid ? 'mb-1' : 'mb-1.5'}`}>Color</div>
        )}
        {(!isAndroid || showColors) ? (
          <div className={`grid grid-cols-4 ${isAndroid ? 'gap-1' : 'gap-1.5'}`}>
            {PALETTE_ENTRIES.map((c) => {
              const selected = c.id === color;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onChangeColor(c.id)}
                  style={swatchStyle(c.hex)}
                  className={`reader-color-btn ${selected ? 'is-active' : ''}`}
                  title={`Color ${c.label}`}
                  aria-pressed={selected}
                >
                  <span className="reader-color-dot" aria-hidden="true" />
                  <span>{c.label}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      <div className={`space-y-0.5 border-t border-[var(--border)]/55 ${isAndroid ? 'pt-1.5' : 'pt-2'}`}>
        <button
          type="button"
          onClick={onEditNote}
          className={`reader-menu-item px-2.5 ${isAndroid ? 'min-h-10 py-1.5' : 'min-h-11 py-2 md:min-h-0 md:py-1.5'}`}
        >
          <span className="reader-menu-item-icon">
            <SimpleIcon name="edit" className="h-4 w-4" />
          </span>
          <span className="flex-1 text-left text-[13px] font-medium">
            {note ? 'Editar nota' : 'Agregar nota'}
          </span>
          <span className="reader-menu-hint">Nota</span>
        </button>
        <button
          type="button"
          onClick={onExpand}
          className={`reader-menu-item px-2.5 ${isAndroid ? 'min-h-10 py-1.5' : 'min-h-11 py-2 md:min-h-0 md:py-1.5'}`}
        >
          <span className="reader-menu-item-icon">
            <SimpleIcon name="expand" className="h-4 w-4" />
          </span>
          <span className="flex-1 text-left text-[13px] font-medium">Ver en grande</span>
          <span className="reader-menu-hint">Abrir</span>
        </button>
        <button
          type="button"
          disabled={!allowCopy || !quote}
          onClick={onCopy}
          className={`reader-menu-item px-2.5 ${isAndroid ? 'min-h-10 py-1.5' : 'min-h-11 py-2 md:min-h-0 md:py-1.5'}`}
        >
          <span className="reader-menu-item-icon">
            <SimpleIcon name="copy" className="h-4 w-4" />
          </span>
          <span className="flex-1 text-left text-[13px] font-medium">Copiar texto</span>
          <span className="reader-menu-kbd hidden sm:inline">Ctrl+C</span>
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="reader-menu-item reader-menu-item--danger min-h-11 px-2.5 py-2 md:min-h-0 md:py-1.5"
        >
          <span className="reader-menu-item-icon">
            <SimpleIcon name="trash" className="h-4 w-4" />
          </span>
          <span className="flex-1 text-left text-[13px] font-medium">Borrar</span>
          <span className="reader-menu-hint">Eliminar</span>
        </button>
      </div>
    </div>
  );
}

function SheetHandle() {
  return (
    <div className="mb-1 flex h-6 items-center justify-center md:hidden">
      <div className="h-1.5 w-12 rounded-full bg-[color-mix(in_srgb,var(--text-primary)_22%,transparent)]" />
    </div>
  );
}

interface ReaderDesignPopoverProps {
  open: boolean;
  typography: ReaderTypography;
  settings: CRReaderSettings;
  themeOptions: ThemeOption[];
  readerThemeId: ThemeId;
  isAndroid?: boolean;
  panelRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onTypographyChange: Dispatch<SetStateAction<ReaderTypography>>;
  onSettingsChange: Dispatch<SetStateAction<CRReaderSettings>>;
  onSelectReaderTheme: (id: ThemeId) => void;
}

export function ReaderDesignPopover({
  open,
  typography,
  settings,
  themeOptions,
  readerThemeId,
  isAndroid = false,
  panelRef,
  onClose,
  onTypographyChange,
  onSettingsChange,
  onSelectReaderTheme,
}: ReaderDesignPopoverProps) {
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    text: false,
    font: false,
    align: false,
    theme: false,
    layout: false,
    footer: false,
  });
  const toggleSection = (key: string) => setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  if (!open) return null;

  const horizontalMargin = Math.max(
    10,
    Math.min(50, Number.isFinite(typography.horizontalMarginPx) ? typography.horizontalMarginPx : 20)
  );
  const verticalMargin = Math.max(
    0,
    Math.min(60, Number.isFinite(typography.verticalMarginPx) ? typography.verticalMarginPx : 24)
  );

  const ranges = [
    {
      key: 'fontSizePx',
      label: 'Tamaño de texto',
      display: `${typography.fontSizePx}px`,
      min: 14,
      max: 34,
      step: 1,
      value: typography.fontSizePx,
      onChange: (value: number) =>
        onTypographyChange((t) => ({ ...t, fontSizePx: value })),
    },
    {
      key: 'lineHeight',
      label: 'Espaciado de línea',
      display: typography.lineHeight.toFixed(1),
      min: 1.3,
      max: 2.4,
      step: 0.1,
      value: typography.lineHeight,
      onChange: (value: number) =>
        onTypographyChange((t) => ({ ...t, lineHeight: value })),
    },
    {
      key: 'paragraphGapPx',
      label: 'Espaciado de párrafo',
      display: `${typography.paragraphGapPx}px`,
      min: 6,
      max: 40,
      step: 2,
      value: typography.paragraphGapPx,
      onChange: (value: number) =>
        onTypographyChange((t) => ({ ...t, paragraphGapPx: value })),
    },
    {
      key: 'horizontalMarginPx',
      label: 'Margen horizontal',
      display: `${horizontalMargin}`,
      min: 10,
      max: 50,
      step: 1,
      value: horizontalMargin,
      onChange: (value: number) =>
        onTypographyChange((t) => ({
          ...t,
          horizontalMarginPx: Math.max(10, Math.min(50, value)),
        })),
    },
    {
      key: 'verticalMarginPx',
      label: 'Margen vertical',
      display: `${verticalMargin}`,
      min: 0,
      max: 60,
      step: 1,
      value: verticalMargin,
      onChange: (value: number) =>
        onTypographyChange((t) => ({
          ...t,
          verticalMarginPx: Math.max(0, Math.min(60, value)),
        })),
    },
  ];

  const SectionHeader = ({ id, label }: { id: string; label: string }) => {
    const isOpen = openSections[id] === true;
    return (
      <button
        type="button"
        onClick={() => toggleSection(id)}
        className="flex w-full items-center justify-between gap-2 rounded-lg px-1 py-1.5 text-left"
        aria-expanded={isOpen}
      >
        <span className="reader-menu-label">{label}</span>
        <SimpleIcon name="chevron" className={`h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-transform ${isOpen ? 'rotate-90' : ''}`} />
      </button>
    );
  };

  return (
    <div
      ref={panelRef}
      onPointerDown={(e) => e.stopPropagation()}
      className={`${MENU_SURFACE_CLASS} reader-menu mobile-sheet fixed inset-x-2 bottom-2 top-auto z-40 flex ${isAndroid ? 'max-h-[74vh]' : 'max-h-[82vh]'} flex-col overflow-hidden rounded-2xl text-xs md:absolute md:inset-auto md:top-3 md:right-4 md:max-h-[calc(100vh-6rem)] md:w-[320px] md:rounded-2xl`}
    >
      <div className="shrink-0 px-3 pt-2 md:hidden">
        <SheetHandle />
      </div>
      <div className={`reader-menu-header shrink-0 border-b border-[var(--border)]/60 ${isAndroid ? 'px-3 pb-2 pt-0.5' : 'px-4 pb-3 pt-1'} md:pt-4`}>
        <span className="reader-menu-icon">
          <SimpleIcon name="theme" className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="reader-menu-eyebrow">Personalizar</div>
          <div className="reader-menu-title">Diseño del lector</div>
        </div>
        <MenuCloseButton onClick={onClose} label="Cerrar diseño" />
      </div>

      <div className={`reader-mobile-sheet-scroll flex-1 overflow-y-auto ${isAndroid ? 'space-y-2 px-3 pb-3 pt-2.5' : 'space-y-3 px-4 pb-4 pt-3'}`}>
        <div className="rounded-xl border border-[var(--border)]/70 bg-[color-mix(in_srgb,var(--bg-card)_45%,transparent)]">
          <div className="px-2 pt-1">
            <SectionHeader id="text" label="Texto y márgenes" />
          </div>
          {openSections.text === true && (
            <div className={`${isAndroid ? 'space-y-1.5 px-2.5 pb-2.5 pt-1' : 'space-y-2.5 px-3 pb-3 pt-1'}`}>
              {ranges.map((range) => (
                <div key={range.key}>
                  <div className="mb-0.5 flex items-center justify-between gap-2">
                    <span className="text-[11.5px] text-[var(--text-muted)]">{range.label}</span>
                    <span className="rounded-md bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--accent)]">
                      {range.display}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={range.min}
                    max={range.max}
                    step={range.step}
                    value={range.value}
                    aria-label={range.label}
                    onChange={(e) => range.onChange(Number(e.target.value))}
                    className={`reader-range w-full md:h-5 ${isAndroid ? 'h-9' : 'h-11'}`}
                    style={rangeStyle(range.value, range.min, range.max)}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[var(--border)]/70 bg-[color-mix(in_srgb,var(--bg-card)_45%,transparent)] px-2 py-1">
          <SectionHeader id="font" label="Fuente" />
          {openSections.font === true && (
            <div className="grid grid-cols-2 gap-1.5 px-1 pb-2 pt-1">
              {FONT_OPTIONS.map((o) => {
                const active = typography.fontFamily === o.value;
                return (
                  <button
                    key={o.label}
                    type="button"
                    onClick={() => onTypographyChange((t) => ({ ...t, fontFamily: o.value }))}
                    style={{ fontFamily: o.value }}
                    aria-pressed={active}
                    className={`reader-choice-btn rounded-xl border text-left text-[13px] md:min-h-0 md:py-2 ${isAndroid ? 'min-h-9 px-2.5 py-2' : 'min-h-11 px-3 py-2.5'} ${
                      active ? 'is-active' : ''
                    }`}
                  >
                    {o.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[var(--border)]/70 bg-[color-mix(in_srgb,var(--bg-card)_45%,transparent)] px-2 py-1">
          <SectionHeader id="align" label="Alineación" />
          {openSections.align === true && (
            <div className="grid grid-cols-3 gap-1.5 px-1 pb-2 pt-1">
              {([
                { id: 'left', label: 'Izquierda' },
                { id: 'justify', label: 'Justificado' },
                { id: 'right', label: 'Derecha' },
              ] as const).map((o) => {
                const active = (typography.textAlign ?? 'justify') === o.id;
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => {
                      onTypographyChange((t) => ({ ...t, textAlign: o.id }));
                      onSettingsChange((s) => ({ ...s, overrideAlignment: true }));
                    }}
                    aria-pressed={active}
                    className={`reader-choice-btn rounded-xl border text-center text-[12px] md:min-h-0 md:py-2 ${isAndroid ? 'min-h-9 px-2 py-1.5' : 'min-h-11 px-2 py-2.5'} ${
                      active ? 'is-active' : ''
                    }`}
                  >
                    {o.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[var(--border)]/70 bg-[color-mix(in_srgb,var(--bg-card)_45%,transparent)] px-2 py-1">
          <SectionHeader id="theme" label="Tema de página" />
          {openSections.theme === true && (
            <div className="grid grid-cols-2 gap-1.5 px-1 pb-2 pt-1">
              {themeOptions.map((t) => {
                const active = readerThemeId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    data-theme-swatch={t.id}
                    onClick={() => onSelectReaderTheme(t.id)}
                    style={themeButtonStyle(t)}
                    aria-pressed={active}
                    className={`reader-theme-btn rounded-xl border text-left text-[12px] font-medium md:min-h-0 ${isAndroid ? 'min-h-9 px-2 py-1.5' : 'min-h-11 px-2.5 py-2'} ${
                      active ? 'is-active' : ''
                    }`}
                  >
                    <span className="reader-theme-preview" aria-hidden="true">
                      <span className="reader-theme-preview-dot" />
                      <span className="reader-theme-preview-lines">
                        <span />
                        <span />
                      </span>
                    </span>
                    <span className="truncate">{t.name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[var(--border)]/70 bg-[color-mix(in_srgb,var(--bg-card)_45%,transparent)] px-2 py-1">
          <SectionHeader id="layout" label="Diseño y modo" />
          {openSections.layout === true && (
            <div className="space-y-3 px-1 pb-2 pt-1">
              <div className="hidden md:block">
                <div className="reader-menu-label mb-1.5 px-0.5">Columnas</div>
                <div className="reader-segment">
                  <button
                    type="button"
                    onClick={() => onTypographyChange((t) => ({ ...t, columns: 1 }))}
                    aria-pressed={typography.columns === 1}
                    className={`reader-segment-btn md:min-h-0 ${isAndroid ? 'min-h-9 py-1.5 text-[12px]' : 'min-h-11'} ${
                      typography.columns === 1 ? 'is-active' : ''
                    }`}
                  >
                    <span aria-hidden="true" className="h-3 w-2.5 rounded-[2px] border border-current" />
                    1 col
                  </button>
                  <button
                    type="button"
                    onClick={() => onTypographyChange((t) => ({ ...t, columns: 2 }))}
                    aria-pressed={typography.columns === 2}
                    className={`reader-segment-btn md:min-h-0 ${isAndroid ? 'min-h-9 py-1.5 text-[12px]' : 'min-h-11'} ${
                      typography.columns === 2 ? 'is-active' : ''
                    }`}
                  >
                    <span aria-hidden="true" className="flex h-3 w-4 gap-0.5">
                      <span className="flex-1 rounded-[1px] border border-current" />
                      <span className="flex-1 rounded-[1px] border border-current" />
                    </span>
                    2 cols
                  </button>
                </div>
              </div>

              <div>
                <div className="reader-menu-label mb-1.5 px-0.5">Modo de lectura</div>
                <div className="reader-segment">
                  <button
                    type="button"
                    onClick={() => onTypographyChange((t) => ({ ...t, flowMode: 'paginated' }))}
                    aria-pressed={typography.flowMode === 'paginated'}
                    className={`reader-segment-btn md:min-h-0 ${isAndroid ? 'min-h-9 py-1.5 text-[12px]' : 'min-h-11'} ${
                      typography.flowMode === 'paginated' ? 'is-active' : ''
                    }`}
                  >
                    Paginado
                  </button>
                  <button
                    type="button"
                    onClick={() => onTypographyChange((t) => ({ ...t, flowMode: 'scroll' }))}
                    aria-pressed={typography.flowMode === 'scroll'}
                    className={`reader-segment-btn md:min-h-0 ${isAndroid ? 'min-h-9 py-1.5 text-[12px]' : 'min-h-11'} ${
                      typography.flowMode === 'scroll' ? 'is-active' : ''
                    }`}
                  >
                    Desplazamiento
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[var(--border)]/70 bg-[color-mix(in_srgb,var(--bg-card)_45%,transparent)] px-2 py-1">
          <SectionHeader id="footer" label="Pie de página" />
          {openSections.footer === true && (
            <div className="px-0.5 pb-2 pt-1">
              <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg px-1.5 text-[12px] text-[var(--text-primary)] transition-colors hover:bg-[color-mix(in_srgb,var(--text-primary)_5%,transparent)] md:min-h-0 md:py-1.5">
                <span>Mostrar pie de página</span>
                <input type="checkbox" checked={settings.readerShowFooter} onChange={(e) => onSettingsChange((s) => ({ ...s, readerShowFooter: e.target.checked }))} className="reader-switch" />
              </label>
              <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg px-1.5 text-[12px] text-[var(--text-primary)] transition-colors hover:bg-[color-mix(in_srgb,var(--text-primary)_5%,transparent)] md:min-h-0 md:py-1.5">
                <span>Barra de progreso</span>
                <input type="checkbox" checked={settings.readerShowProgressBar} onChange={(e) => onSettingsChange((s) => ({ ...s, readerShowProgressBar: e.target.checked }))} className="reader-switch" />
              </label>
              <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg px-1.5 text-[12px] text-[var(--text-primary)] transition-colors hover:bg-[color-mix(in_srgb,var(--text-primary)_5%,transparent)] md:min-h-0 md:py-1.5">
                <span>Nombre del capítulo</span>
                <input type="checkbox" checked={settings.readerShowChapterLabel} onChange={(e) => onSettingsChange((s) => ({ ...s, readerShowChapterLabel: e.target.checked }))} className="reader-switch" />
              </label>
              <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg px-1.5 text-[12px] text-[var(--text-primary)] transition-colors hover:bg-[color-mix(in_srgb,var(--text-primary)_5%,transparent)] md:min-h-0 md:py-1.5">
                <span>Páginas restantes del capítulo</span>
                <input type="checkbox" checked={settings.footerShowPagesLeft} onChange={(e) => onSettingsChange((s) => ({ ...s, footerShowPagesLeft: e.target.checked }))} className="reader-switch" />
              </label>
              <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg px-1.5 text-[12px] text-[var(--text-primary)] transition-colors hover:bg-[color-mix(in_srgb,var(--text-primary)_5%,transparent)] md:min-h-0 md:py-1.5">
                <span>Página actual / total</span>
                <input type="checkbox" checked={settings.footerShowPageOfTotal} onChange={(e) => onSettingsChange((s) => ({ ...s, footerShowPageOfTotal: e.target.checked }))} className="reader-switch" />
              </label>
              <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg px-1.5 text-[12px] text-[var(--text-primary)] transition-colors hover:bg-[color-mix(in_srgb,var(--text-primary)_5%,transparent)] md:min-h-0 md:py-1.5">
                <span>Capítulo actual / total</span>
                <input type="checkbox" checked={settings.footerShowChapter} onChange={(e) => onSettingsChange((s) => ({ ...s, footerShowChapter: e.target.checked }))} className="reader-switch" />
              </label>
              <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg px-1.5 text-[12px] text-[var(--text-primary)] transition-colors hover:bg-[color-mix(in_srgb,var(--text-primary)_5%,transparent)] md:min-h-0 md:py-1.5">
                <span>Porcentaje del capítulo</span>
                <input type="checkbox" checked={settings.footerShowChapterPercent} onChange={(e) => onSettingsChange((s) => ({ ...s, footerShowChapterPercent: e.target.checked }))} className="reader-switch" />
              </label>
              <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg px-1.5 text-[12px] text-[var(--text-primary)] transition-colors hover:bg-[color-mix(in_srgb,var(--text-primary)_5%,transparent)] md:min-h-0 md:py-1.5">
                <span>Porcentaje del libro</span>
                <input type="checkbox" checked={settings.footerShowBookPercent} onChange={(e) => onSettingsChange((s) => ({ ...s, footerShowBookPercent: e.target.checked }))} className="reader-switch" />
              </label>
              <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg px-1.5 text-[12px] text-[var(--text-primary)] transition-colors hover:bg-[color-mix(in_srgb,var(--text-primary)_5%,transparent)] md:min-h-0 md:py-1.5">
                <span>Título del libro</span>
                <input type="checkbox" checked={settings.footerShowBookTitle} onChange={(e) => onSettingsChange((s) => ({ ...s, footerShowBookTitle: e.target.checked }))} className="reader-switch" />
              </label>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface ReaderSearchPopoverProps {
  open: boolean;
  query: string;
  searching: boolean;
  hits: ReaderSearchHit[];
  panelRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onQueryChange: (value: string) => void;
  onSelectHit: (hit: ReaderSearchHit) => void;
}

export function ReaderSearchPopover({
  open,
  query,
  searching,
  hits,
  panelRef,
  onClose,
  onQueryChange,
  onSelectHit,
}: ReaderSearchPopoverProps) {
  if (!open) return null;
  return (
    <div
      ref={panelRef}
      onPointerDown={(e) => e.stopPropagation()}
      className={`${MENU_SURFACE_CLASS} reader-menu mobile-sheet fixed right-2 bottom-2 left-2 z-40 flex max-h-[74vh] flex-col overflow-hidden rounded-2xl text-xs md:absolute md:top-3 md:right-14 md:bottom-auto md:left-auto md:max-h-none md:w-[21rem] md:rounded-2xl`}
    >
      <div className="shrink-0 px-3 pt-2 md:hidden">
        <SheetHandle />
      </div>
      <div className="reader-menu-header shrink-0 border-b border-[var(--border)]/60 px-4 pb-3 pt-1 md:pt-4">
        <span className="reader-menu-icon">
          <SimpleIcon name="search" className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="reader-menu-eyebrow">Dentro del libro</div>
          <div className="reader-menu-title">Buscar en el libro</div>
        </div>
        <MenuCloseButton onClick={onClose} label="Cerrar búsqueda" />
      </div>

      <div className="flex min-h-0 flex-1 flex-col p-3.5">
        <div className="relative">
          <SimpleIcon
            name="search"
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Escribe al menos 2 letras..."
            className="reader-input h-11 w-full py-2 pr-3 pl-9 text-[13px] outline-none md:h-10"
          />
        </div>

        <div className="reader-mobile-sheet-scroll mt-3 max-h-[min(17rem,45vh)] space-y-1.5 overflow-y-auto pr-0.5">
          {searching && (
            <div className="reader-empty-state">
              <span
                aria-hidden="true"
                className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent"
              />
              <span>Buscando en el libro...</span>
            </div>
          )}
          {!searching && query.trim().length < 2 && (
            <div className="reader-empty-state">
              <SimpleIcon name="search" className="h-6 w-6 opacity-50" />
              <span>Escribe al menos 2 letras para buscar dentro del libro.</span>
            </div>
          )}
          {!searching && query.trim().length >= 2 && hits.length === 0 && (
            <div className="reader-empty-state">
              <SimpleIcon name="search" className="h-6 w-6 opacity-50" />
              <span>Sin coincidencias en este libro.</span>
            </div>
          )}
          {!searching && hits.length > 0 && (
            <div className="reader-menu-label px-0.5 pb-0.5">
              {hits.length} resultado{hits.length === 1 ? '' : 's'}
            </div>
          )}
          {hits.map((h, i) => (
            <button
              key={`${h.cfi}-${i}`}
              type="button"
              onClick={() => onSelectHit(h)}
              className="reader-result-card"
            >
              {h.label && (
                <span className="reader-result-label mb-1 inline-flex rounded-md bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                  {h.label}
                </span>
              )}
              <span className="line-clamp-2 block text-[12px] leading-relaxed text-[var(--text-primary)]">
                “{h.excerpt}”
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

interface ReaderDictionaryPopoverProps {
  open: boolean;
  query: string;
  loading: boolean;
  entries: Array<{ word: string; word_norm: string; pos: string; definition: string }>;
  panelRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onQueryChange: (value: string) => void;
}

export function ReaderDictionaryPopover({
  open,
  query,
  loading,
  entries,
  panelRef,
  onClose,
  onQueryChange,
}: ReaderDictionaryPopoverProps) {
  if (!open) return null;
  const trimmed = query.trim();
  return (
    <div
      ref={panelRef}
      onPointerDown={(e) => e.stopPropagation()}
      className={`${MENU_SURFACE_CLASS} reader-menu mobile-sheet fixed right-2 bottom-2 left-2 z-40 flex max-h-[74vh] flex-col overflow-hidden rounded-2xl text-xs md:absolute md:top-3 md:right-14 md:bottom-auto md:left-auto md:max-h-none md:w-[21rem] md:rounded-2xl`}
    >
      <div className="shrink-0 px-3 pt-2 md:hidden">
        <SheetHandle />
      </div>
      <div className="reader-menu-header shrink-0 border-b border-[var(--border)]/60 px-4 pb-3 pt-1 md:pt-4">
        <span className="reader-menu-icon">
          <SimpleIcon name="dictionary" className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="reader-menu-eyebrow">Diccionario local</div>
          <div className="reader-menu-title">Buscar palabra</div>
        </div>
        <MenuCloseButton onClick={onClose} label="Cerrar diccionario" />
      </div>

      <div className="flex min-h-0 flex-1 flex-col p-3.5">
        <div className="relative">
          <SimpleIcon
            name="dictionary"
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Escribe una palabra..."
            className="reader-input h-11 w-full py-2 pr-3 pl-9 text-[13px] outline-none md:h-10"
            autoFocus
          />
        </div>

        <div className="reader-mobile-sheet-scroll mt-3 max-h-[min(17rem,45vh)] space-y-2 overflow-y-auto pr-0.5">
          {loading && (
            <div className="reader-empty-state">
              <span
                aria-hidden="true"
                className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent"
              />
              <span>Buscando definición...</span>
            </div>
          )}
          {!loading && !trimmed && (
            <div className="reader-empty-state">
              <SimpleIcon name="dictionary" className="h-6 w-6 opacity-50" />
              <span>Busca una palabra en el diccionario local.</span>
            </div>
          )}
          {!loading && trimmed && entries.length === 0 && (
            <div className="reader-empty-state">
              <SimpleIcon name="dictionary" className="h-6 w-6 opacity-50" />
              <span>No se encontró definición local.</span>
            </div>
          )}
          {!loading && entries.length > 0 && entries.slice(0, 12).map((entry, index) => (
            <div key={`${entry.word_norm}-${entry.pos}-${index}`} className="reader-dict-entry rounded-xl border border-[var(--border)]/45 bg-[color-mix(in_srgb,var(--text-primary)_4%,transparent)] p-2.5 text-[12px] leading-relaxed text-[var(--text-muted)]">
              <div className="mb-0.5 flex items-center gap-2">
                <span className="inline-flex rounded bg-[color-mix(in_srgb,var(--text-primary)_8%,transparent)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--text-primary)]">
                  {entry.pos || 'def'}
                </span>
                {entry.word && entry.word.toLowerCase() !== trimmed.toLowerCase() ? (
                  <span className="truncate text-[11px] text-[var(--text-muted)]">{entry.word}</span>
                ) : null}
              </div>
              <div className="text-[var(--text-primary)]">{entry.definition}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

interface ReaderDrawerProps {
  open: boolean;
  drawerTab: ReaderDrawerTab;
  namedChaptersToc: Array<{ id: string; label: string; href: string; page?: number }>;
  annotations: AnnotationRecord[];
  currentChapterIndex: number;
  chapterLabelByIndex: Record<number, string>;
  drawerRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  onNavigateToc: (href: string) => void;
  onJumpToAnnotation: (ann: AnnotationRecord) => void;
  onDeleteAnnotation: (ann: AnnotationRecord) => void;
  onPreviewAnnotation: (ann: AnnotationRecord) => void;
}

export function ReaderDrawer({
  open,
  drawerTab,
  namedChaptersToc,
  annotations,
  currentChapterIndex,
  chapterLabelByIndex,
  drawerRef,
  onClose,
  onNavigateToc,
  onJumpToAnnotation,
  onDeleteAnnotation,
  onPreviewAnnotation,
}: ReaderDrawerProps) {
  const groups = useMemo(() => {
    const byChapter = new Map<number, AnnotationRecord[]>();
    for (const ann of annotations) {
      const idx = Number.isFinite(ann.chapterIndex) ? ann.chapterIndex : -1;
      const list = byChapter.get(idx) ?? [];
      list.push(ann);
      byChapter.set(idx, list);
    }
    return Array.from(byChapter.entries())
      .map(([chapterIndex, items]) => ({
        chapterIndex,
        label:
          chapterIndex >= 0
            ? chapterLabelByIndex[chapterIndex] || `Capítulo ${chapterIndex + 1}`
            : 'Sin capítulo',
        items,
      }))
      .sort((a, b) => a.chapterIndex - b.chapterIndex);
  }, [annotations, chapterLabelByIndex]);

  const [openChapters, setOpenChapters] = useState<Record<number, boolean>>({});

  if (!open) return null;
  return (
    <aside
      ref={drawerRef}
      onPointerDown={(e) => e.stopPropagation()}
      className={`${MENU_SURFACE_CLASS} reader-menu mobile-sheet fixed right-2 bottom-2 left-2 z-40 flex max-h-[80vh] w-auto flex-col overflow-hidden rounded-2xl text-sm md:absolute md:top-3 md:bottom-auto md:max-h-[calc(100vh-6rem)] md:w-[360px] md:rounded-2xl md:right-4 md:left-auto`}
    >
      <div className="shrink-0 px-3 pt-2 md:hidden">
        <SheetHandle />
      </div>
      <div className="reader-menu-header shrink-0 border-b border-[var(--border)]/60 px-4 pb-3 pt-1 md:pt-3.5">
        <span className="reader-menu-icon">
          <SimpleIcon name={drawerTab === 'toc' ? 'toc' : 'edit'} className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="reader-menu-eyebrow">
            {drawerTab === 'toc' ? 'Navegación' : 'Anotaciones'}
          </div>
          <div className="reader-menu-title flex items-center gap-2">
            <span className="truncate">
              {drawerTab === 'toc' ? 'Índice' : 'Notas y subrayados'}
            </span>
            <span className="reader-count-pill">
              {drawerTab === 'toc' ? namedChaptersToc.length : annotations.length}
            </span>
          </div>
        </div>
        <MenuCloseButton onClick={onClose} label="Cerrar" />
      </div>

      <div className="reader-mobile-sheet-scroll flex-1 overflow-y-auto p-2.5">
        {drawerTab === 'toc' && (
          <div className="space-y-0.5">
            {namedChaptersToc.length === 0 ? (
              <div className="reader-empty-state">
                <SimpleIcon name="toc" className="h-6 w-6 opacity-50" />
                <span>No se detectaron capítulos nombrados en el índice.</span>
              </div>
            ) : (
              namedChaptersToc.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigateToc(item.href)}
                  className="reader-toc-item min-h-11 md:min-h-0"
                >
                  <span className="reader-toc-index" aria-hidden="true">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="min-w-0 flex-1 text-left text-[13px] leading-snug">
                    {item.label}
                  </span>
                  {typeof item.page === 'number' ? (
                    <span className="reader-toc-page">p. {item.page}</span>
                  ) : (
                    <SimpleIcon
                      name="chevron"
                      className="h-3.5 w-3.5 shrink-0 opacity-35 transition-all duration-150"
                    />
                  )}
                </button>
              ))
            )}
          </div>
        )}

        {drawerTab === 'notes' && (
          <div className="space-y-2">
            {groups.length === 0 ? (
              <div className="reader-empty-state">
                <SimpleIcon name="edit" className="h-6 w-6 opacity-50" />
                <span>Aún no hay notas en este libro.</span>
              </div>
            ) : (
              groups.map((group) => {
                const isOpen =
                  openChapters[group.chapterIndex] ?? group.chapterIndex === currentChapterIndex;
                return (
                  <div key={group.chapterIndex} className="reader-note-group">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenChapters((prev) => ({
                          ...prev,
                          [group.chapterIndex]: !(
                            prev[group.chapterIndex] ??
                            group.chapterIndex === currentChapterIndex
                          ),
                        }))
                      }
                      className="reader-note-group-btn min-h-11 md:min-h-0"
                      aria-expanded={isOpen}
                    >
                      <SimpleIcon
                        name="chevron"
                        className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-90 text-[var(--accent)]' : 'text-[var(--text-muted)]'
                        }`}
                      />
                      <span className="min-w-0 flex-1 truncate text-left text-[12.5px] font-semibold text-[var(--text-primary)]">
                        {group.label}
                      </span>
                      <span className="reader-count-pill">{group.items.length}</span>
                    </button>
                    {isOpen ? (
                      <div className="space-y-2 border-t border-[var(--border)]/55 p-2">
                        {group.items.map((a) => {
                          const colorHex =
                            HIGHLIGHT_PALETTE[a.color]?.hex ?? HIGHLIGHT_PALETTE.amber.hex;
                          return (
                            <div
                              key={a.id}
                              className="reader-note-card"
                              style={noteStyle(colorHex)}
                            >
                              <button
                                type="button"
                                className="block w-full text-left"
                                onClick={() => onPreviewAnnotation(a)}
                                title="Ver nota en grande"
                              >
                                {a.quote && (
                                  <p className="reader-note-quote line-clamp-3 text-[12px]">
                                    “{a.quote}”
                                  </p>
                                )}
                                {a.note && (
                                  <p className="reader-note-body line-clamp-4 whitespace-pre-wrap text-[12.5px]">
                                    {a.note}
                                  </p>
                                )}
                                {!a.quote && !a.note && (
                                  <p className="text-xs text-[var(--text-muted)]">Subrayado</p>
                                )}
                              </button>
                              <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--border)]/45 pt-1.5">
                                <span className="flex items-center gap-1.5 text-[10px] font-medium text-[var(--text-muted)]">
                                  <span
                                    aria-hidden="true"
                                    className="h-2 w-2 rounded-full"
                                    style={{ backgroundColor: colorHex }}
                                  />
                                  {a.note ? 'Nota' : 'Subrayado'}
                                </span>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    className="reader-mini-btn min-h-11 md:min-h-0"
                                    onClick={() => onJumpToAnnotation(a)}
                                    title="Ir al texto"
                                  >
                                    <SimpleIcon name="chevron" className="h-3 w-3" />
                                    Ir
                                  </button>
                                  <button
                                    type="button"
                                    className="reader-mini-btn reader-mini-btn--danger min-h-11 md:min-h-0"
                                    onClick={() => onDeleteAnnotation(a)}
                                    title="Borrar anotación"
                                  >
                                    <SimpleIcon name="trash" className="h-3 w-3" />
                                    Borrar
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
