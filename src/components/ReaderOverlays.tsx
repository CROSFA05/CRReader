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
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition hover:bg-white/10"
        >
          <span>Agregar nota</span>
          <span className="text-[11px] text-[var(--text-muted)]">Notas</span>
        </button>

        <button
          type="button"
          disabled={!quote}
          onClick={onWebSearch}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span>Buscar en la web</span>
          <span className="text-[11px] text-[var(--accent)] uppercase">{searchEngine}</span>
        </button>

        <button
          type="button"
          disabled={!quote || !allowCopy}
          onClick={onCopy}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span>Copiar texto</span>
          <span className="text-[11px] text-[var(--text-muted)]">Ctrl+C</span>
        </button>
      </div>
    </div>
  );
}

function SheetHandle() {
  return (
    <div className="mb-2 flex justify-center md:hidden">
      <div className="h-1 w-10 rounded-full bg-white/25" />
    </div>
  );
}

interface ReaderDesignPopoverProps {
  open: boolean;
  typography: ReaderTypography;
  themeOptions: ThemeOption[];
  readerThemeId: ThemeId;
  panelRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onTypographyChange: Dispatch<SetStateAction<ReaderTypography>>;
  onSelectReaderTheme: (id: ThemeId) => void;
}

export function ReaderDesignPopover({
  open,
  typography,
  themeOptions,
  readerThemeId,
  panelRef,
  onClose,
  onTypographyChange,
  onSelectReaderTheme,
}: ReaderDesignPopoverProps) {
  if (!open) return null;
  const normalizedMargin = Math.max(
    0,
    Math.min(99, Math.round(((typography.horizontalMarginPx + 20) / 100) * 99))
  );

  return (
    <div
      ref={panelRef}
      onPointerDown={(e) => e.stopPropagation()}
      className={`${MENU_SURFACE_CLASS} no-scrollbar fixed inset-x-0 bottom-0 z-40 max-h-[80vh] w-full overflow-y-auto rounded-t-2xl rounded-b-none p-4 text-xs md:absolute md:top-3 md:right-4 md:inset-x-auto md:bottom-auto md:max-h-[calc(100vh-5.5rem)] md:w-[340px] md:rounded-xl`}
    >
      <SheetHandle />
      <div className="mb-3.5 flex items-center justify-between border-b border-[var(--border)]/70 pb-2.5">
        <div>
          <div className="text-sm font-semibold">Diseño del lector</div>
          <div className="text-[11px] text-[var(--text-muted)]">Tipografía, columnas y tema</div>
        </div>
        <MenuCloseButton onClick={onClose} label="Cerrar diseño" />
      </div>

      <div className="space-y-3.5">
        <div className="space-y-3 rounded-lg border border-[var(--border)]/70 bg-[var(--bg-card)]/80 p-3">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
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
              className="w-full accent-[var(--accent)]"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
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
              className="w-full accent-[var(--accent)]"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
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
              className="w-full accent-[var(--accent)]"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[var(--text-muted)]">Margen horizontal</span>
              <span className="font-mono font-semibold text-[var(--accent)]">
                {normalizedMargin}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={99}
              step={1}
              value={normalizedMargin}
              onChange={(e) =>
                onTypographyChange((t) => ({
                  ...t,
                  horizontalMarginPx: Math.max(
                    -20,
                    Math.min(80, -20 + (Number(e.target.value) / 99) * 100)
                  ),
                }))
              }
              className="w-full accent-[var(--accent)]"
            />
          </div>
        </div>

        <div>
          <div className="mb-1.5 text-[11px] font-medium text-[var(--text-muted)]">Fuente</div>
          <div className="grid grid-cols-2 gap-1.5">
            {FONT_OPTIONS.map((o) => {
              const active = typography.fontFamily === o.value;
              return (
                <button
                  key={o.label}
                  type="button"
                  onClick={() => onTypographyChange((t) => ({ ...t, fontFamily: o.value }))}
                  className={`rounded-lg border px-2.5 py-1.5 text-left transition ${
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
          <div className="mb-1.5 text-[11px] font-medium text-[var(--text-muted)]">
            Temas de página
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {themeOptions.map((t) => (
              <button
                key={t.id}
                type="button"
                data-theme-swatch={t.id}
                onClick={() => onSelectReaderTheme(t.id)}
                className={`theme-swatch-card rounded-lg border px-2.5 py-1.5 text-left font-medium transition ${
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

        <div className="pt-0.5">
          {/* Escritorio: 1 col / 2 cols */}
          <div className="hidden md:block">
            <div className="rounded-lg bg-white/5 p-1">
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => onTypographyChange((t) => ({ ...t, columns: 1 }))}
                  className={`flex items-center justify-center gap-2 rounded-md py-1.5 font-medium transition ${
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
                  className={`flex items-center justify-center gap-2 rounded-md py-1.5 font-medium transition ${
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

          {/* Móvil: Paginado / Desplazamiento */}
          <div className="md:hidden">
            <div className="rounded-lg bg-white/5 p-1">
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => onTypographyChange((t) => ({ ...t, flowMode: 'paginated' }))}
                  className={`flex items-center justify-center gap-2 rounded-md py-1.5 font-medium transition ${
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
                  className={`flex items-center justify-center gap-2 rounded-md py-1.5 font-medium transition ${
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
      className={`${MENU_SURFACE_CLASS} fixed inset-x-0 bottom-0 z-40 max-h-[80vh] w-full overflow-y-auto rounded-t-2xl rounded-b-none p-3.5 text-xs md:absolute md:top-3 md:right-14 md:inset-x-auto md:bottom-auto md:max-h-none md:w-80 md:overflow-visible md:rounded-xl`}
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
  namedChaptersToc: Array<{ id: string; label: string; href: string }>;
  annotations: AnnotationRecord[];
  quoteDraft: string;
  noteDraft: string;
  noteColor: HighlightColor;
  drawerRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  onTabChange: (tab: ReaderDrawerTab) => void;
  onNavigateToc: (href: string) => void;
  onQuoteDraftChange: (value: string) => void;
  onNoteDraftChange: (value: string) => void;
  onNoteColorChange: (color: HighlightColor) => void;
  onSaveNote: () => void;
  onJumpToAnnotation: (ann: AnnotationRecord) => void;
  onDeleteAnnotation: (ann: AnnotationRecord) => void;
}

export function ReaderDrawer({
  open,
  drawerTab,
  namedChaptersToc,
  annotations,
  quoteDraft,
  noteDraft,
  noteColor,
  drawerRef,
  onClose,
  onTabChange,
  onNavigateToc,
  onQuoteDraftChange,
  onNoteDraftChange,
  onNoteColorChange,
  onSaveNote,
  onJumpToAnnotation,
  onDeleteAnnotation,
}: ReaderDrawerProps) {
  if (!open) return null;
  return (
    <aside
      ref={drawerRef}
      onPointerDown={(e) => e.stopPropagation()}
      className={`${MENU_SURFACE_CLASS} fixed inset-x-0 bottom-0 z-40 flex max-h-[85vh] w-full flex-col overflow-hidden rounded-t-2xl rounded-b-none text-sm md:absolute md:top-3 md:right-4 md:inset-x-auto md:bottom-auto md:max-h-[calc(100vh-5.5rem)] md:w-[350px] md:rounded-xl`}
    >
      <div className="px-3 pt-2 md:hidden">
        <SheetHandle />
      </div>
      <div className="flex items-center gap-2 border-b border-[var(--border)]/70 px-3 py-2.5">
        <div className="grid flex-1 grid-cols-2 gap-1 rounded-lg bg-white/5 p-1 text-xs">
          {(
            [
              ['toc', 'Índice'],
              ['notes', `Notas (${annotations.length})`],
            ] as Array<[ReaderDrawerTab, string]>
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => onTabChange(k)}
              className={`rounded-md py-1.5 font-medium transition ${
                drawerTab === k
                  ? 'bg-[var(--accent)] font-semibold text-black shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
        <MenuCloseButton onClick={onClose} label="Cerrar índice" />
      </div>

      <div className="no-scrollbar flex-1 overflow-y-auto p-3 [&>*]:min-h-full">
        {drawerTab === 'toc' && (
          <div className="space-y-1">
            {namedChaptersToc.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border)] p-4 text-center text-xs text-[var(--text-muted)]">
                No se detectaron capítulos nombrados en el índice.
              </div>
            ) : (
              namedChaptersToc.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigateToc(item.href)}
                  className="block w-full rounded-lg px-3 py-2 text-left text-[13px] transition hover:bg-white/10"
                >
                  {item.label}
                </button>
              ))
            )}
          </div>
        )}

        {drawerTab === 'notes' && (
          <div className="space-y-3">
            <div className="space-y-2 rounded-xl border border-[var(--border)]/70 bg-[var(--bg-card)]/80 p-3">
              <input
                type="text"
                value={quoteDraft}
                onChange={(e) => onQuoteDraftChange(e.target.value)}
                placeholder="Cita..."
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-app)] px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
              />
              <textarea
                rows={2}
                value={noteDraft}
                onChange={(e) => onNoteDraftChange(e.target.value)}
                placeholder="Escribe una nota..."
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-app)] p-2 text-xs outline-none focus:border-[var(--accent)]"
              />
              <div className="flex items-center justify-between pt-0.5">
                <div className="flex items-center gap-1.5">
                  {(Object.keys(HIGHLIGHT_PALETTE) as HighlightColor[]).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => onNoteColorChange(c)}
                      className={`h-4 w-4 rounded-full border border-black/40 transition ${
                        noteColor === c ? 'scale-110 ring-2 ring-white' : 'opacity-80 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: HIGHLIGHT_PALETTE[c].hex }}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={onSaveNote}
                  className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-black"
                >
                  Guardar
                </button>
              </div>
            </div>

            {annotations.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border)] p-4 text-center text-xs text-[var(--text-muted)]">
                Aún no hay notas en este libro.
              </div>
            ) : (
              annotations.map((a) => (
                <div
                  key={a.id}
                  className="rounded-xl border border-[var(--border)]/70 bg-[var(--bg-card)]/70 p-3 text-xs"
                >
                  {a.quote && (
                    <p className="border-l-2 border-[var(--accent)] pl-2 text-[var(--text-muted)] italic">
                      "{a.quote}"
                    </p>
                  )}
                  {a.note && <p className="mt-1.5 font-medium">{a.note}</p>}
                  <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                    <button
                      type="button"
                      className="hover:text-[var(--accent)]"
                      onClick={() => onJumpToAnnotation(a)}
                    >
                      Ir
                    </button>
                    <button
                      type="button"
                      className="hover:text-red-400"
                      onClick={() => onDeleteAnnotation(a)}
                    >
                      Borrar
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  );
}