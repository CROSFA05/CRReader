import { useMemo, useState } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';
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
import { MenuCloseButton } from './Icons';

interface ReaderContextMenuProps {
  open: boolean;
  x: number;
  y: number;
  quote: string;
  searchEngine: SearchEngineId;
  allowCopy: boolean;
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
  quote,
  searchEngine,
  allowCopy,
  menuRef,
  onClose,
  onHighlight,
  onAddNote,
  onWebSearch,
  onCopy,
}: ReaderContextMenuProps) {
  if (!open) return null;
  return (
    <div
      ref={menuRef}
      onPointerDown={(e) => e.stopPropagation()}
      style={{ left: x, top: y }}
      className={`${MENU_SURFACE_CLASS} fixed z-50 w-72 p-2.5 text-xs`}
    >
      <div className="mb-1.5 flex items-center justify-between border-b border-[var(--border)]/70 px-2 pb-1.5">
        <span className="truncate font-semibold text-[var(--text-primary)]">
          {quote ? `"${quote}"` : 'Acciones del lector'}
        </span>
        <MenuCloseButton onClick={onClose} label="Cerrar menú contextual" />
      </div>

      <div className="mb-1.5 px-2 py-1">
        <div className="mb-1.5 text-[11px] text-[var(--text-muted)]">Subrayar</div>
        <div className="grid grid-cols-4 gap-1.5">
          {(Object.keys(HIGHLIGHT_PALETTE) as HighlightColor[]).map((color) => {
            const meta = HIGHLIGHT_PALETTE[color];
            return (
              <button
                key={color}
                type="button"
                onClick={() => onHighlight(color)}
                className="flex items-center justify-center gap-1 rounded-md border border-[var(--border)]/70 bg-[var(--bg-card)]/80 py-1.5 text-[11px] font-medium transition hover:border-[var(--accent)]"
                title={`Subrayar en ${meta.label}`}
              >
                <span
                  className="h-3 w-3 rounded-full border border-black/40"
                  style={{ backgroundColor: meta.hex }}
                />
                <span>{meta.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-0.5">
        <button
          type="button"
          onClick={onAddNote}
          className="flex w-full items-center justify-between min-h-11 rounded-lg px-3 py-2.5 text-left text-sm transition hover:bg-white/10 active:bg-white/15 md:min-h-0 md:py-2 md:text-xs"
        >
          <span>Agregar nota</span>
          <span className="text-[11px] text-[var(--text-muted)]">Notas</span>
        </button>

        <button
          type="button"
          disabled={!quote}
          onClick={onWebSearch}
          className="flex w-full items-center justify-between min-h-11 rounded-lg px-3 py-2.5 text-left text-sm transition hover:bg-white/10 active:bg-white/15 md:min-h-0 md:py-2 md:text-xs disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span>Buscar en la web</span>
          <span className="text-[11px] text-[var(--accent)] uppercase">{searchEngine}</span>
        </button>

        <button
          type="button"
          disabled={!quote || !allowCopy}
          onClick={onCopy}
          className="flex w-full items-center justify-between min-h-11 rounded-lg px-3 py-2.5 text-left text-sm transition hover:bg-white/10 active:bg-white/15 md:min-h-0 md:py-2 md:text-xs disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span>Copiar texto</span>
          <span className="text-[11px] text-[var(--text-muted)]">Ctrl+C</span>
        </button>
      </div>
    </div>
  );
}

interface AnnotationContextMenuProps {
  open: boolean;
  x: number;
  y: number;
  quote: string;
  note: string;
  color: HighlightColor;
  allowCopy: boolean;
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
  quote,
  note,
  color,
  allowCopy,
  menuRef,
  onClose,
  onChangeColor,
  onEditNote,
  onExpand,
  onDelete,
  onCopy,
}: AnnotationContextMenuProps) {
  if (!open) return null;
  return (
    <div
      ref={menuRef}
      onPointerDown={(e) => e.stopPropagation()}
      style={{ left: x, top: y }}
      className={`${MENU_SURFACE_CLASS} fixed z-50 w-72 p-2.5 text-xs`}
    >
      <div className="mb-1.5 flex items-center justify-between border-b border-[var(--border)]/70 px-2 pb-1.5">
        <span className="truncate font-semibold text-[var(--text-primary)]">
          {quote ? `"${quote}"` : 'Nota / subrayado'}
        </span>
        <MenuCloseButton onClick={onClose} label="Cerrar men? de nota" />
      </div>

      {note ? (
        <div className="mb-2 rounded-md border border-[var(--border)]/60 bg-[var(--bg-card)]/60 px-2 py-1.5 text-[11px] text-[var(--text-muted)]">
          <div className="mb-0.5 font-medium text-[var(--text-primary)]">Nota</div>
          <div className="line-clamp-3 whitespace-pre-wrap">{note}</div>
        </div>
      ) : null}

      <div className="mb-1.5 px-2 py-1">
        <div className="mb-1.5 text-[11px] text-[var(--text-muted)]">Color</div>
        <div className="grid grid-cols-4 gap-1.5">
          {(Object.keys(HIGHLIGHT_PALETTE) as HighlightColor[]).map((c) => {
            const meta = HIGHLIGHT_PALETTE[c];
            const selected = c === color;
            return (
              <button
                key={c}
                type="button"
                onClick={() => onChangeColor(c)}
                className={`flex items-center justify-center gap-1 rounded-md border py-1.5 text-[11px] font-medium transition hover:border-[var(--accent)] ${selected ? 'border-[var(--accent)] bg-[var(--accent)]/10' : 'border-[var(--border)]/70 bg-[var(--bg-card)]/80'}`}
                title={`Color ${meta.label}`}
              >
                <span
                  className="h-3 w-3 rounded-full border border-black/40"
                  style={{ backgroundColor: meta.hex }}
                />
                <span>{meta.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-0.5">
        <button
          type="button"
          onClick={onEditNote}
          className="flex w-full items-center justify-between min-h-11 rounded-lg px-3 py-2.5 text-left text-sm transition hover:bg-white/10 active:bg-white/15 md:min-h-0 md:py-2 md:text-xs"
        >
          <span>{note ? 'Editar nota' : 'Agregar nota'}</span>
          <span className="text-[11px] text-[var(--text-muted)]">Nota</span>
        </button>
        <button
          type="button"
          onClick={onExpand}
          className="flex w-full items-center justify-between min-h-11 rounded-lg px-3 py-2.5 text-left text-sm transition hover:bg-white/10 active:bg-white/15 md:min-h-0 md:py-2 md:text-xs"
        >
          <span>Ver en grande</span>
          <span className="text-[11px] text-[var(--text-muted)]">Abrir</span>
        </button>
        <button
          type="button"
          disabled={!allowCopy || !quote}
          onClick={onCopy}
          className="flex w-full items-center justify-between min-h-11 rounded-lg px-3 py-2.5 text-left text-sm transition hover:bg-white/10 active:bg-white/15 md:min-h-0 md:py-2 md:text-xs disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span>Copiar texto</span>
          <span className="text-[11px] text-[var(--text-muted)]">Texto</span>
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="flex w-full items-center justify-between min-h-11 rounded-lg px-3 py-2.5 text-left text-sm text-red-400 transition hover:bg-red-500/10 active:bg-red-500/15 md:min-h-0 md:py-2 md:text-xs"
        >
          <span>Borrar</span>
          <span className="text-[11px] text-red-400/80">Eliminar</span>
        </button>
      </div>
    </div>
  );
}

function SheetHandle() {
  return (
    <div className="mb-1 flex h-7 items-center justify-center md:hidden">
      <div className="h-1.5 w-12 rounded-full bg-white/30" />
    </div>
  );
}

interface ReaderDesignPopoverProps {
  open: boolean;
  typography: ReaderTypography;
  settings: CRReaderSettings;
  themeOptions: ThemeOption[];
  readerThemeId: ThemeId;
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
  panelRef,
  onClose,
  onTypographyChange,
  onSettingsChange,
  onSelectReaderTheme,
}: ReaderDesignPopoverProps) {
  if (!open) return null;

  return (
    <div
      ref={panelRef}
      onPointerDown={(e) => e.stopPropagation()}
      className={`${MENU_SURFACE_CLASS} mobile-sheet no-scrollbar fixed inset-x-2 bottom-2 top-auto z-40 max-h-[78vh] overflow-y-auto rounded-2xl px-3 py-4 text-xs md:absolute md:inset-auto md:top-3 md:right-4 md:max-h-[calc(100vh-6rem)] md:w-[300px] md:rounded-xl md:px-4 md:py-5`}
    >
      <SheetHandle />
      <div className="mb-2.5 flex items-center justify-between border-b border-[var(--border)]/70 pb-2">
        <div>
          <div className="text-sm font-semibold">Diseño del lector</div>
          <div className="text-[11px] text-[var(--text-muted)]">Tipografía, columnas y tema</div>
        </div>
        <MenuCloseButton onClick={onClose} label="Cerrar diseño" />
      </div>

      <div className="space-y-2.5">
        <div className="space-y-2 rounded-lg border border-[var(--border)]/70 bg-[var(--bg-card)]/80 p-2.5">
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[var(--text-muted)]">Tamaño de texto</span>
              <span className="font-mono font-semibold text-[var(--accent)]">
                {typography.fontSizePx}px
              </span>
            </div>
            <input
              type="range"
              min={14}
              max={34}
              value={typography.fontSizePx}
              onChange={(e) =>
                onTypographyChange((t) => ({ ...t, fontSizePx: Number(e.target.value) }))
              }
              className="h-11 w-full accent-[var(--accent)] md:h-auto"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[var(--text-muted)]">Espaciado de línea</span>
              <span className="font-mono font-semibold text-[var(--accent)]">
                {typography.lineHeight.toFixed(1)}
              </span>
            </div>
            <input
              type="range"
              min={1.3}
              max={2.4}
              step={0.1}
              value={typography.lineHeight}
              onChange={(e) =>
                onTypographyChange((t) => ({ ...t, lineHeight: Number(e.target.value) }))
              }
              className="h-11 w-full accent-[var(--accent)] md:h-auto"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[var(--text-muted)]">Espaciado de párrafo</span>
              <span className="font-mono font-semibold text-[var(--accent)]">
                {typography.paragraphGapPx}px
              </span>
            </div>
            <input
              type="range"
              min={6}
              max={40}
              step={2}
              value={typography.paragraphGapPx}
              onChange={(e) =>
                onTypographyChange((t) => ({ ...t, paragraphGapPx: Number(e.target.value) }))
              }
              className="h-11 w-full accent-[var(--accent)] md:h-auto"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[var(--text-muted)]">Margen horizontal</span>
              <span className="font-mono font-semibold text-[var(--accent)]">
                {typography.horizontalMarginPx}
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={50}
              step={1}
              value={Math.max(10, Math.min(50, typography.horizontalMarginPx))}
              onChange={(e) =>
                onTypographyChange((t) => ({
                  ...t,
                  horizontalMarginPx: Math.max(10, Math.min(50, Number(e.target.value))),
                }))
              }
              className="h-11 w-full accent-[var(--accent)] md:h-auto"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[var(--text-muted)]">Margen vertical</span>
              <span className="font-mono font-semibold text-[var(--accent)]">
                {Number.isFinite(typography.verticalMarginPx) ? typography.verticalMarginPx : 24}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={60}
              step={1}
              value={Math.max(
                0,
                Math.min(60, Number.isFinite(typography.verticalMarginPx) ? typography.verticalMarginPx : 24)
              )}
              onChange={(e) =>
                onTypographyChange((t) => ({
                  ...t,
                  verticalMarginPx: Math.max(0, Math.min(60, Number(e.target.value))),
                }))
              }
              className="h-11 w-full accent-[var(--accent)] md:h-auto"
            />
          </div>
        </div>

        <div>
          <div className="mb-1 text-[11px] font-medium text-[var(--text-muted)]">Fuente</div>
          <div className="grid grid-cols-2 gap-1.5">
            {FONT_OPTIONS.map((o) => {
              const active = typography.fontFamily === o.value;
              return (
                <button
                  key={o.label}
                  type="button"
                  onClick={() => onTypographyChange((t) => ({ ...t, fontFamily: o.value }))}
                  className={`min-h-11 rounded-lg border px-3 py-2.5 text-left text-sm transition active:bg-white/10 md:min-h-0 md:py-1 md:text-xs ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent)]/15 font-semibold text-[var(--accent)]'
                      : 'border-[var(--border)] bg-[var(--bg-card)]/70 hover:bg-white/5'
                  }`}
                >
                  {o.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-1 text-[11px] font-medium text-[var(--text-muted)]">Alineación</div>
          <div className="grid grid-cols-3 gap-1.5">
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
                  onClick={() => onTypographyChange((t) => ({ ...t, textAlign: o.id }))}
                  className={`min-h-11 rounded-lg border px-2 py-2.5 text-center text-sm transition active:bg-white/10 md:min-h-0 md:py-1 md:text-xs ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent)]/15 font-semibold text-[var(--accent)]'
                      : 'border-[var(--border)] bg-[var(--bg-card)]/70 hover:bg-white/5'
                  }`}
                >
                  {o.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-1 text-[11px] font-medium text-[var(--text-muted)]">
            Temas de página
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {themeOptions.map((t) => (
              <button
                key={t.id}
                type="button"
                data-theme-swatch={t.id}
                onClick={() => onSelectReaderTheme(t.id)}
                className={`theme-swatch-card min-h-11 rounded-lg border px-3 py-2.5 text-left text-sm font-medium transition active:bg-white/10 md:min-h-0 md:py-1 md:text-xs ${
                  readerThemeId === t.id
                    ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                    : 'border-[var(--border)] opacity-85 hover:opacity-100'
                }`}
              >
                {t.name}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="hidden md:block">
            <div className="rounded-lg bg-white/5 p-1">
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => onTypographyChange((t) => ({ ...t, columns: 1 }))}
                  className={`flex min-h-11 items-center justify-center gap-2 rounded-md py-2.5 text-[11px] font-medium transition active:bg-white/10 md:min-h-0 md:py-1 ${
                    typography.columns === 1
                      ? 'bg-[var(--accent)] text-black'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span aria-hidden="true" className="h-3 w-2 border border-current" />1 col
                </button>
                <button
                  type="button"
                  onClick={() => onTypographyChange((t) => ({ ...t, columns: 2 }))}
                  className={`flex min-h-11 items-center justify-center gap-2 rounded-md py-2.5 text-[11px] font-medium transition active:bg-white/10 md:min-h-0 md:py-1 ${
                    typography.columns === 2
                      ? 'bg-[var(--accent)] text-black'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span aria-hidden="true" className="flex h-3 w-4 gap-0.5">
                    <span className="flex-1 border border-current" />
                    <span className="flex-1 border border-current" />
                  </span>
                  2 cols
                </button>
              </div>
            </div>
          </div>

          <div>
            <div className="mb-1 text-[11px] font-medium text-[var(--text-muted)]">Modo de lectura</div>
            <div className="rounded-lg bg-white/5 p-1">
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => onTypographyChange((t) => ({ ...t, flowMode: 'paginated' }))}
                  className={`flex min-h-11 items-center justify-center gap-2 rounded-md py-2.5 text-[11px] font-medium transition active:bg-white/10 md:min-h-0 md:py-1 ${
                    typography.flowMode === 'paginated'
                      ? 'bg-[var(--accent)] text-black'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Paginado
                </button>
                <button
                  type="button"
                  onClick={() => onTypographyChange((t) => ({ ...t, flowMode: 'scroll' }))}
                  className={`flex min-h-11 items-center justify-center gap-2 rounded-md py-2.5 text-[11px] font-medium transition active:bg-white/10 md:min-h-0 md:py-1 ${
                    typography.flowMode === 'scroll'
                      ? 'bg-[var(--accent)] text-black'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Desplazamiento
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-2 rounded-lg border border-[var(--border)]/70 bg-[var(--bg-card)]/80 p-2.5">
          <div className="text-[11px] font-medium text-[var(--text-muted)]">Pie de página del lector</div>
          <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg px-1 text-sm md:min-h-0 md:text-xs">
            <span>Mostrar pie de página</span>
            <input
              type="checkbox"
              checked={settings.readerShowFooter}
              onChange={(e) => onSettingsChange((s) => ({ ...s, readerShowFooter: e.target.checked }))}
              className="h-5 w-5 accent-[var(--accent)]"
            />
          </label>
          <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg px-1 text-sm md:min-h-0 md:text-xs">
            <span>Páginas restantes del capítulo</span>
            <input
              type="checkbox"
              checked={settings.footerShowPagesLeft}
              onChange={(e) => onSettingsChange((s) => ({ ...s, footerShowPagesLeft: e.target.checked }))}
              className="h-5 w-5 accent-[var(--accent)]"
            />
          </label>
          <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg px-1 text-sm md:min-h-0 md:text-xs">
            <span>Página actual / total</span>
            <input
              type="checkbox"
              checked={settings.footerShowPageOfTotal}
              onChange={(e) => onSettingsChange((s) => ({ ...s, footerShowPageOfTotal: e.target.checked }))}
              className="h-5 w-5 accent-[var(--accent)]"
            />
          </label>
          <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg px-1 text-sm md:min-h-0 md:text-xs">
            <span>Porcentaje del libro</span>
            <input
              type="checkbox"
              checked={settings.footerShowBookPercent}
              onChange={(e) => onSettingsChange((s) => ({ ...s, footerShowBookPercent: e.target.checked }))}
              className="h-5 w-5 accent-[var(--accent)]"
            />
          </label>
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
      className={`${MENU_SURFACE_CLASS} mobile-sheet fixed right-2 bottom-2 left-2 z-40 max-h-[72vh] overflow-y-auto rounded-2xl p-3 text-xs md:absolute md:top-3 md:right-14 md:bottom-auto md:left-auto md:max-h-none md:w-80 md:overflow-visible md:rounded-xl md:p-3.5`}
    >
      <SheetHandle />
      <div className="mb-2.5 flex items-center justify-between border-b border-[var(--border)]/70 pb-2">
        <span className="text-sm font-semibold">Buscar en el libro</span>
        <MenuCloseButton onClick={onClose} label="Cerrar búsqueda" />
      </div>
      <input
        type="search"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        placeholder="Escribe al menos 2 letras..."
        className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-app)] px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
      />
      <div className="no-scrollbar mt-2.5 max-h-60 space-y-1.5 overflow-y-auto pr-0.5">
        {searching && (
          <div className="rounded-lg border border-dashed border-[var(--border)] p-3 text-center text-[var(--text-muted)]">
            Buscando en el libro...
          </div>
        )}
        {!searching && query.trim().length >= 2 && hits.length === 0 && (
          <div className="rounded-lg border border-dashed border-[var(--border)] p-3 text-center text-[var(--text-muted)]">
            Sin coincidencias en este libro.
          </div>
        )}
        {hits.map((h, i) => (
          <button
            key={`${h.cfi}-${i}`}
            type="button"
            onClick={() => onSelectHit(h)}
            className="block w-full rounded-lg border border-[var(--border)]/70 bg-[var(--bg-card)]/80 p-2.5 text-left transition hover:border-[var(--accent)]/60 hover:bg-[var(--bg-card)]"
          >
            {h.label && <div className="font-semibold text-[var(--accent)]">{h.label}</div>}
            <div className="mt-0.5 line-clamp-2 text-[var(--text-muted)]">"{h.excerpt}"</div>
          </button>
        ))}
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
            ? chapterLabelByIndex[chapterIndex] || `Cap?tulo ${chapterIndex + 1}`
            : 'Sin cap?tulo',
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
      className={`${MENU_SURFACE_CLASS} mobile-sheet fixed right-2 bottom-2 left-2 z-40 flex max-h-[78vh] w-auto flex-col overflow-hidden rounded-2xl text-sm md:absolute md:top-3 md:bottom-auto md:max-h-[calc(100vh-6rem)] md:w-[350px] md:rounded-xl ${drawerTab === 'notes' ? 'md:left-4 md:right-auto' : 'md:right-4 md:left-auto'}`}
    >
      <div className="px-3 pt-2 md:hidden">
        <SheetHandle />
      </div>
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)]/70 px-3 py-2.5">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
            {drawerTab === 'toc' ? '?ndice' : 'Notas y subrayados'}
          </div>
          {drawerTab === 'notes' ? (
            <div className="text-[11px] text-[var(--text-muted)]">{annotations.length} elemento(s)</div>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] transition hover:bg-white/10 hover:text-[var(--text-primary)]"
          aria-label="Cerrar"
          title="Cerrar"
        >
          <span aria-hidden="true" className="text-lg leading-none">X</span>
        </button>
      </div>

      <div className="no-scrollbar flex-1 overflow-y-auto p-3 [&>*]:min-h-full">
        {drawerTab === 'toc' && (
          <div className="space-y-1">
            {namedChaptersToc.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border)] p-4 text-center text-xs text-[var(--text-muted)]">
                No se detectaron cap?tulos nombrados en el ?ndice.
              </div>
            ) : (
              namedChaptersToc.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigateToc(item.href)}
                  className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 py-3 text-left text-sm transition hover:bg-white/10 active:bg-white/15 md:min-h-0 md:py-2 md:text-[13px]"
                >
                  <span className="min-w-0 flex-1">{item.label}</span>
                  {typeof item.page === 'number' ? (
                    <span className="shrink-0 text-[11px] tabular-nums text-[var(--text-muted)]">p. {item.page}</span>
                  ) : null}
                </button>
              ))
            )}
          </div>
        )}

        {drawerTab === 'notes' && (
          <div className="space-y-3">
            {groups.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border)] p-4 text-center text-xs text-[var(--text-muted)]">
                A?n no hay notas en este libro.
              </div>
            ) : (
              groups.map((group) => {
                const isOpen = openChapters[group.chapterIndex] ?? group.chapterIndex === currentChapterIndex;
                return (
                  <div key={group.chapterIndex} className="rounded-xl border border-[var(--border)]/70 bg-[var(--bg-card)]/40">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenChapters((prev) => ({
                          ...prev,
                          [group.chapterIndex]: !(prev[group.chapterIndex] ?? group.chapterIndex === currentChapterIndex),
                        }))
                      }
                      className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left"
                    >
                      <span className="min-w-0 flex-1 truncate text-xs font-semibold text-[var(--text-primary)]">
                        {group.label}
                      </span>
                      <span className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                        <span>{group.items.length}</span>
                        <span aria-hidden="true" className={`inline-block text-base leading-none transition-transform ${isOpen ? 'rotate-90' : ''}`}>⇝</span>
                      </span>
                    </button>
                    {isOpen ? (
                      <div className="space-y-2 border-t border-[var(--border)]/60 p-2">
                        {group.items.map((a) => (
                          <div
                            key={a.id}
                            className="rounded-xl border border-[var(--border)]/70 bg-[var(--bg-card)]/70 p-3 text-xs"
                          >
                            <button
                              type="button"
                              className="w-full text-left"
                              onClick={() => onPreviewAnnotation(a)}
                              title="Ver nota en grande"
                            >
                              {a.quote && (
                                <p className="border-l-2 border-[var(--accent)] pl-2 text-[var(--text-muted)] italic">
                                  "{a.quote}"
                                </p>
                              )}
                              {a.note && <p className="mt-1.5 font-medium">{a.note}</p>}
                              {!a.quote && !a.note && <p className="text-[var(--text-muted)]">Subrayado</p>}
                            </button>
                            <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                              <button
                                type="button"
                                className="min-h-11 px-3 py-2 hover:text-[var(--accent)] active:bg-white/10 md:min-h-0 md:py-1"
                                onClick={() => onJumpToAnnotation(a)}
                              >
                                Ir
                              </button>
                              <button
                                type="button"
                                className="min-h-11 px-3 py-2 hover:text-red-400 active:bg-white/10 md:min-h-0 md:py-1"
                                onClick={() => onDeleteAnnotation(a)}
                              >
                                Borrar
                              </button>
                            </div>
                          </div>
                        ))}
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
