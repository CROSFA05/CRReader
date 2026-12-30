import {
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { MENU_SURFACE_CLASS } from '../constants/appConfig';
import { useModalA11y } from '../hooks/useModalA11y';
import {
  contrastLevel,
  contrastRatio,
  readableTextColor,
  type ContrastTone,
  type ThemeColorKey,
} from '../themeColors';
import type { BookRecord, CustomTheme } from '../types';
import { MenuCloseButton } from './Icons';
import { ThemeColorPicker } from './ThemeColorPicker';

interface ThemeColorField {
  key: ThemeColorKey;
  label: string;
  hint: string;
}

const THEME_COLOR_FIELDS: ThemeColorField[] = [
  { key: 'bg', label: 'Fondo app', hint: 'Fondo general de la aplicación' },
  { key: 'surface', label: 'Superficie', hint: 'Barras, paneles y menús' },
  { key: 'card', label: 'Tarjeta', hint: 'Libros y bloques de contenido' },
  { key: 'text', label: 'Texto', hint: 'Texto principal' },
  { key: 'muted', label: 'Texto tenue', hint: 'Texto secundario y ayudas' },
  { key: 'accent', label: 'Acento', hint: 'Botones, enlaces y selección' },
  { key: 'border', label: 'Borde', hint: 'Separadores y contornos' },
];

const THEME_COLOR_PRESETS: Record<ThemeColorKey, string[]> = {
  bg: [
    '#111215',
    '#141312',
    '#0f1419',
    '#0b0c0e',
    '#161a22',
    '#15131c',
    '#171210',
    '#1d1b18',
    '#f4f1ea',
    '#eceae4',
    '#e7dcc8',
    '#ffffff',
  ],
  surface: [
    '#17181d',
    '#1c1a18',
    '#151e27',
    '#111317',
    '#1d222c',
    '#1c1926',
    '#201815',
    '#24211e',
    '#faf8f4',
    '#f4f2ed',
    '#efe6d6',
    '#ffffff',
  ],
  card: [
    '#1f2128',
    '#24211e',
    '#1c2834',
    '#171a20',
    '#252c39',
    '#252133',
    '#2b201c',
    '#2b2a27',
    '#ebe6dc',
    '#e3e0d8',
    '#dccdb4',
    '#f5f5f5',
  ],
  text: [
    '#f0ece4',
    '#eceff4',
    '#e8eef4',
    '#f4ece7',
    '#efecf9',
    '#e7e9ee',
    '#1d1f24',
    '#211f1c',
    '#2b2118',
    '#ffffff',
    '#111111',
  ],
  muted: [
    '#9f9ca8',
    '#94a5b6',
    '#9aa5b8',
    '#95a89f',
    '#a49cb8',
    '#b09f96',
    '#8d93a1',
    '#5d626e',
    '#686259',
    '#6e5b49',
  ],
  accent: [
    '#e3b362',
    '#6cb8cf',
    '#88c0d0',
    '#7ec49b',
    '#b89cf5',
    '#eb9b68',
    '#9bb4ff',
    '#ff7a90',
    '#3d6b8c',
    '#8c4f27',
    '#e07a5f',
    '#81b29a',
  ],
  border: [
    '#2c2f3a',
    '#342f2a',
    '#2a3947',
    '#242933',
    '#333c4d',
    '#352f47',
    '#3d2f29',
    '#45413a',
    '#d0ccc2',
    '#dcd5c8',
    '#cbb99d',
    '#e5e5e5',
  ],
};

type ThemePalette = Pick<CustomTheme, ThemeColorKey>;

const STARTING_PALETTES: Array<{ name: string; colors: ThemePalette }> = [
  {
    name: 'Obsidiana',
    colors: {
      bg: '#111215',
      surface: '#17181d',
      card: '#1f2128',
      text: '#f0ece4',
      muted: '#9f9ca8',
      accent: '#e3b362',
      border: '#2c2f3a',
    },
  },
  {
    name: 'Pizarra',
    colors: {
      bg: '#10161d',
      surface: '#151e27',
      card: '#1c2834',
      text: '#e8eef4',
      muted: '#94a5b6',
      accent: '#6cb8cf',
      border: '#2a3947',
    },
  },
  {
    name: 'Bosque',
    colors: {
      bg: '#111815',
      surface: '#16201c',
      card: '#1d2a25',
      text: '#e8f0ec',
      muted: '#95a89f',
      accent: '#7ec49b',
      border: '#2b3c35',
    },
  },
  {
    name: 'Lavanda',
    colors: {
      bg: '#15131c',
      surface: '#1c1926',
      card: '#252133',
      text: '#efecf9',
      muted: '#a49cb8',
      accent: '#b89cf5',
      border: '#352f47',
    },
  },
  {
    name: 'Papel',
    colors: {
      bg: '#eceae4',
      surface: '#f4f2ed',
      card: '#e3e0d8',
      text: '#1d1f24',
      muted: '#5d626e',
      accent: '#3d6b8c',
      border: '#d0ccc2',
    },
  },
  {
    name: 'Sepia',
    colors: {
      bg: '#e7dcc8',
      surface: '#efe6d6',
      card: '#dccdb4',
      text: '#2b2118',
      muted: '#6e5b49',
      accent: '#8c4f27',
      border: '#cbb99d',
    },
  },
];

const CONTRAST_TONE_CLASS: Record<ContrastTone, string> = {
  good: 'bg-emerald-500/10 text-emerald-500',
  warn: 'bg-amber-500/10 text-amber-500',
  bad: 'bg-red-500/10 text-red-400',
};

function ThemePreview({ draft }: { draft: CustomTheme }) {
  const accentText = readableTextColor(draft.accent);
  return (
    <div
      className="overflow-hidden rounded-xl border shadow-sm"
      style={{ backgroundColor: draft.bg, borderColor: draft.border }}
    >
      <div
        className="flex items-center justify-between border-b px-3 py-2"
        style={{ backgroundColor: draft.surface, borderColor: draft.border }}
      >
        <span className="text-xs font-semibold" style={{ color: draft.text }}>
          CRReader
        </span>
        <span
          className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
          style={{ backgroundColor: draft.accent, color: accentText }}
        >
          Acento
        </span>
      </div>
      <div className="p-3">
        <div className="grid grid-cols-[72px_minmax(0,1fr)] gap-3">
          <div
            className="flex h-28 flex-col justify-end rounded-lg p-2"
            style={{
              background: `linear-gradient(145deg, ${draft.accent}, ${draft.card})`,
            }}
          >
            <span
              className="text-[9px] font-bold uppercase tracking-wider"
              style={{ color: readableTextColor(draft.accent) }}
            >
              Libro
            </span>
          </div>
          <div
            className="min-w-0 rounded-lg border p-2.5"
            style={{ backgroundColor: draft.card, borderColor: draft.border }}
          >
            <div
              className="truncate text-sm font-semibold"
              style={{ color: draft.text }}
            >
              Título de ejemplo
            </div>
            <div
              className="mb-2 truncate text-[10px]"
              style={{ color: draft.muted }}
            >
              Autor · 42% leído
            </div>
            <p
              className="line-clamp-2 text-[11px] leading-relaxed"
              style={{ color: draft.text }}
            >
              Así se verá el texto principal dentro de tus libros y tarjetas.
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              <span
                className="rounded-md px-2 py-1 text-[10px] font-semibold"
                style={{ backgroundColor: draft.accent, color: accentText }}
              >
                Continuar
              </span>
              <span
                className="rounded-md border px-2 py-1 text-[10px]"
                style={{ borderColor: draft.border, color: draft.muted }}
              >
                Detalles
              </span>
            </div>
          </div>
        </div>
        <div
          className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-2.5 py-2 text-[11px]"
          style={{ backgroundColor: draft.surface, borderColor: draft.border }}
        >
          <span style={{ color: draft.text }}>Texto principal</span>
          <span style={{ color: draft.muted }}>Texto tenue</span>
          <span style={{ color: draft.accent }}>Acento</span>
        </div>
      </div>
    </div>
  );
}

function ThemeContrastHints({ draft }: { draft: CustomTheme }) {
  const rows = useMemo(
    () => [
      { label: 'Texto sobre fondo', fg: draft.text, bg: draft.bg, min: 4.5 },
      { label: 'Texto sobre tarjeta', fg: draft.text, bg: draft.card, min: 4.5 },
      { label: 'Texto tenue sobre fondo', fg: draft.muted, bg: draft.bg, min: 4.5 },
      { label: 'Acento sobre fondo', fg: draft.accent, bg: draft.bg, min: 3 },
    ],
    [draft.text, draft.bg, draft.card, draft.muted, draft.accent]
  );
  const hasWarnings = rows.some(
    (row) => contrastRatio(row.fg, row.bg) < row.min
  );
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-app)] p-3 text-[11px]">
      <div className="mb-2 flex items-center justify-between">
        <span className="font-medium text-[var(--text-primary)]">
          Contraste y legibilidad
        </span>
        <span className="text-[10px] text-[var(--text-muted)]">WCAG</span>
      </div>
      <div className="space-y-1.5">
        {rows.map((row) => {
          const ratio = contrastRatio(row.fg, row.bg);
          const level = contrastLevel(ratio, row.min);
          return (
            <div
              key={row.label}
              className="flex items-center justify-between gap-2"
            >
              <span className="truncate text-[var(--text-muted)]">
                {row.label}
              </span>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${CONTRAST_TONE_CLASS[level.tone]}`}
              >
                {ratio.toFixed(1)}:1 · {level.label}
              </span>
            </div>
          );
        })}
      </div>
      {hasWarnings && (
        <p className="mt-2 text-[10px] leading-relaxed text-[var(--text-muted)]">
          Ajusta los colores marcados para que el texto se lea con comodidad.
        </p>
      )}
    </div>
  );
}

interface CustomThemeModalProps {
  open: boolean;
  draft: CustomTheme;
  onChangeDraft: Dispatch<SetStateAction<CustomTheme>>;
  onClose: () => void;
  onSave: () => void;
}

export function CustomThemeModal({
  open,
  draft,
  onChangeDraft,
  onClose,
  onSave,
}: CustomThemeModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [activeField, setActiveField] = useState<ThemeColorKey | null>(null);
  const handleClose = () => {
    setActiveField(null);
    onClose();
  };
  const handleSave = () => {
    setActiveField(null);
    onSave();
  };
  useModalA11y(open, handleClose, dialogRef);
  if (!open) return null;
  return (
    <div className="app-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[6px]">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={draft.id ? 'Editar tema personalizado' : 'Nuevo tema personalizado'}
        tabIndex={-1}
        className={`${MENU_SURFACE_CLASS} flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden text-sm`}
      >
        <div className="flex items-center justify-between border-b border-[var(--border)]/70 p-4 md:p-5">
          <h2 className="text-base font-semibold">
            {draft.id ? 'Editar tema personalizado' : 'Nuevo tema personalizado'}
          </h2>
          <MenuCloseButton onClick={handleClose} label="Cerrar editor de tema" />
        </div>

        <div className="no-scrollbar flex-1 space-y-4 overflow-y-auto p-4 text-xs md:p-5">
          <div>
            <label className="mb-1 block text-[var(--text-muted)]">Nombre</label>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => onChangeDraft((d) => ({ ...d, name: e.target.value }))}
              placeholder="Ej. Café nocturno"
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-app)] px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-5 md:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
            <div className="space-y-4 md:order-1">
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Paletas de inicio
                  </span>
                  <span className="text-[10px] text-[var(--text-muted)]">
                    Toca para aplicar
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {STARTING_PALETTES.map((palette) => (
                    <button
                      key={palette.name}
                      type="button"
                      onClick={() =>
                        onChangeDraft((d) => ({ ...d, ...palette.colors }))
                      }
                      className="flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-app)] px-2.5 py-1.5 text-[11px] text-[var(--text-primary)] transition hover:border-[var(--accent)]/60 md:min-h-9"
                    >
                      <span className="flex -space-x-1">
                        <span
                          className="h-4 w-4 rounded-full border border-black/20"
                          style={{ backgroundColor: palette.colors.bg }}
                        />
                        <span
                          className="h-4 w-4 rounded-full border border-black/20"
                          style={{ backgroundColor: palette.colors.card }}
                        />
                        <span
                          className="h-4 w-4 rounded-full border border-black/20"
                          style={{ backgroundColor: palette.colors.accent }}
                        />
                      </span>
                      {palette.name}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-[11px] text-[var(--text-muted)]">
                  Colores del tema
                </div>
                <div className="space-y-2">
                  {THEME_COLOR_FIELDS.map(({ key, label, hint }) => {
                    const active = activeField === key;
                    return (
                      <div key={key}>
                        <button
                          type="button"
                          aria-expanded={active}
                          onClick={() =>
                            setActiveField((current) =>
                              current === key ? null : key
                            )
                          }
                          className={`flex min-h-12 w-full items-center gap-3 rounded-lg border px-2.5 py-2 text-left transition ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent)]/10'
                              : 'border-[var(--border)] bg-[var(--bg-app)] hover:border-[var(--accent)]/50'
                          }`}
                        >
                          <span
                            className="h-8 w-8 shrink-0 rounded-lg border border-black/25 shadow-inner"
                            style={{ backgroundColor: draft[key] }}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[13px] font-medium text-[var(--text-primary)]">
                              {label}
                            </span>
                            <span className="block truncate text-[11px] text-[var(--text-muted)]">
                              {hint}
                            </span>
                          </span>
                          <span className="shrink-0 font-mono text-[11px] uppercase text-[var(--text-muted)]">
                            {draft[key]}
                          </span>
                          <span
                            className={`shrink-0 text-[10px] text-[var(--text-muted)] transition-transform ${
                              active ? 'rotate-180' : ''
                            }`}
                            aria-hidden="true"
                          >
                            ▾
                          </span>
                        </button>
                        {active && (
                          <div className="mt-2">
                            <ThemeColorPicker
                              label={label}
                              value={draft[key]}
                              presets={THEME_COLOR_PRESETS[key]}
                              onChange={(value) =>
                                onChangeDraft((d) => ({ ...d, [key]: value }))
                              }
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="space-y-3 md:order-2 md:sticky md:top-0 md:self-start">
              <div>
                <div className="mb-1.5 text-[11px] text-[var(--text-muted)]">
                  Vista previa en vivo
                </div>
                <ThemePreview draft={draft} />
              </div>
              <ThemeContrastHints draft={draft} />
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-[var(--border)]/70 p-4 md:p-5">
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg border border-[var(--border)] px-4 py-2 hover:bg-white/5"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!draft.name.trim()}
            title={!draft.name.trim() ? 'Escribe un nombre para el tema' : undefined}
            className="rounded-lg bg-[var(--accent)] px-4 py-2 font-semibold text-black transition disabled:cursor-not-allowed disabled:opacity-50"
          >
            Guardar tema
          </button>
        </div>
      </div>
    </div>
  );
}

interface CantookModalProps {
  open: boolean;
  rawText: string;
  onChangeText: (value: string) => void;
  onPickFile: () => void;
  onClose: () => void;
  onMerge: () => void;
}

export function CantookModal({
  open,
  rawText,
  onChangeText,
  onPickFile,
  onClose,
  onMerge,
}: CantookModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalA11y(open, onClose, dialogRef);
  if (!open) return null;
  return (
    <div className="app-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[6px]">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Importar metadatos de Cantook"
        tabIndex={-1}
        className={`${MENU_SURFACE_CLASS} flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden text-sm`}
      >
        <div className="flex items-center justify-between border-b border-[var(--border)]/70 p-4 md:p-5">
          <h2 className="text-base font-semibold">Importar metadatos de Cantook</h2>
          <MenuCloseButton onClick={onClose} label="Cerrar modal" />
        </div>
        <div className="no-scrollbar flex-1 overflow-y-auto p-4 md:p-5">
          <textarea
            rows={8}
            value={rawText}
            onChange={(e) => onChangeText(e.target.value)}
            placeholder='{"books":[{"title":"...","author":"...","progress":50}]}'
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-app)] p-3 font-mono text-xs"
          />
        </div>
        <div className="flex justify-between gap-2 border-t border-[var(--border)]/70 p-4 md:p-5">
          <button
            type="button"
            onClick={onPickFile}
            className="rounded-lg border border-[var(--border)] px-3.5 py-2 text-sm hover:bg-white/5"
          >
            Elegir JSON
          </button>
          <button
            type="button"
            onClick={onMerge}
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-black"
          >
            Fusionar
          </button>
        </div>
      </div>
    </div>
  );
}

interface EditBookModalProps {
  book: BookRecord | null;
  title: string;
  author: string;
  shelves: string[];
  shelvesText: string;
  completed: boolean;
  allShelves: string[];
  onTitleChange: (value: string) => void;
  onAuthorChange: (value: string) => void;
  onShelvesChange: Dispatch<SetStateAction<string[]>>;
  onShelvesTextChange: (value: string) => void;
  onCompletedChange: (value: boolean) => void;
  onClose: () => void;
  onSave: () => void;
}

export function EditBookModal({
  book,
  title,
  author,
  shelves,
  shelvesText,
  completed,
  allShelves,
  onTitleChange,
  onAuthorChange,
  onShelvesChange,
  onShelvesTextChange,
  onCompletedChange,
  onClose,
  onSave,
}: EditBookModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalA11y(Boolean(book), onClose, dialogRef);
  if (!book) return null;
  return (
    <div className="app-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[6px]">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Editar libro"
        tabIndex={-1}
        className={`${MENU_SURFACE_CLASS} flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden text-sm`}
      >
        <div className="flex items-center justify-between border-b border-[var(--border)]/70 p-4 md:p-5">
          <h2 className="text-base font-semibold">Editar libro</h2>
          <MenuCloseButton onClick={onClose} label="Cerrar edición" />
        </div>

        <div className="no-scrollbar flex-1 overflow-y-auto p-4 md:p-5">
          <input
            type="text"
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder="Título"
            className="mb-3 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-app)] px-3 py-2"
          />
          <input
            type="text"
            value={author}
            onChange={(e) => onAuthorChange(e.target.value)}
            placeholder="Autor"
            className="mb-3 w-full rounded-lg border border-[var(--border)] bg-[var(--bg-app)] px-3 py-2"
          />

          <label className="mb-3 flex items-center gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg-app)] px-3 py-2 text-xs">
            <input
              type="checkbox"
              checked={completed}
              onChange={(e) => onCompletedChange(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            <span>Marcar libro como completado</span>
          </label>

          <div className="mb-3 rounded-lg border border-[var(--border)] bg-[var(--bg-app)] p-3 text-xs">
            <div className="mb-2 font-medium text-[var(--text-muted)]">Estanterías</div>
            {allShelves.length > 0 && (
              <div className="mb-2.5 flex flex-wrap gap-1.5">
                {allShelves.map((shelf) => {
                  const active = shelves.includes(shelf);
                  return (
                    <button
                      key={shelf}
                      type="button"
                      onClick={() =>
                        onShelvesChange((prev) =>
                          active ? prev.filter((s) => s !== shelf) : [...prev, shelf]
                        )
                      }
                      className={`rounded-full border px-2.5 py-0.5 transition ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent)]/20 text-[var(--accent)]'
                          : 'border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {shelf}
                    </button>
                  );
                })}
              </div>
            )}
            <input
              type="text"
              value={shelvesText}
              onChange={(e) => onShelvesTextChange(e.target.value)}
              placeholder="Agregar nuevas separadas por coma..."
              className="w-full rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1.5"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-[var(--border)]/70 p-4 md:p-5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--border)] px-4 py-2 hover:bg-white/5"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onSave}
            className="rounded-lg bg-[var(--accent)] px-4 py-2 font-semibold text-black"
          >
            Guardar
          </button>
        </div>
      </div>
    </div>
  );
}

function plainTextDescription(value: string): string {
  return value
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function BookInfoModal({
  book,
  onClose,
}: {
  book: BookRecord | null;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalA11y(Boolean(book), onClose, dialogRef);
  if (!book) return null;
  const description = book.description?.trim() ? plainTextDescription(book.description) : '';
  return (
    <div className="app-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[6px]">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Información del libro"
        tabIndex={-1}
        className={`${MENU_SURFACE_CLASS} flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden text-sm`}
      >
        <div className="flex items-center justify-between border-b border-[var(--border)]/70 p-4 md:p-5">
          <h2 className="text-base font-semibold">Información del libro</h2>
          <MenuCloseButton onClick={onClose} label="Cerrar información" />
        </div>
        <div className="no-scrollbar flex-1 space-y-2 overflow-y-auto p-4 text-xs text-[var(--text-muted)] md:p-5">
          <div>
            <strong className="text-[var(--text-primary)]">Título:</strong> {book.title}
          </div>
          <div>
            <strong className="text-[var(--text-primary)]">Autor:</strong> {book.author?.trim() || 'Desconocido'}
          </div>
          <div>
            <strong className="text-[var(--text-primary)]">Descripción:</strong>
            <p className="mt-1 whitespace-pre-wrap break-words leading-relaxed">
              {description || 'Sin descripción disponible.'}
            </p>
          </div>
          <div>
            <strong className="text-[var(--text-primary)]">Géneros / temas:</strong>{' '}
            {book.subjects && book.subjects.length > 0 ? book.subjects.join(', ') : 'Sin géneros disponibles.'}
          </div>
          <div>
            <strong className="text-[var(--text-primary)]">Estado:</strong>{' '}
            {book.completed ? 'Completado' : 'En progreso'}
          </div>
          <div>
            <strong className="text-[var(--text-primary)]">Progreso:</strong> {book.progress}% (Cap.{' '}
            {book.chapterIndex + 1})
          </div>
          <div>
            <strong className="text-[var(--text-primary)]">Estanterías:</strong>{' '}
            {book.shelves.join(', ') || 'Ninguna'}
          </div>
          <div className="break-all">
            <strong className="text-[var(--text-primary)]">Hash:</strong> {book.bookHash}
          </div>
        </div>
      </div>
    </div>
  );
}