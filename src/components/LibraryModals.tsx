import { useRef, type Dispatch, type SetStateAction } from 'react';
import { MENU_SURFACE_CLASS } from '../constants/appConfig';
import { useModalA11y } from '../hooks/useModalA11y';
import type { BookRecord, CustomTheme } from '../types';
import { MenuCloseButton } from './Icons';

const THEME_COLOR_FIELDS: Array<[keyof Omit<CustomTheme, 'id' | 'name'>, string]> = [
  ['bg', 'Fondo app'],
  ['surface', 'Superficie'],
  ['card', 'Tarjeta'],
  ['text', 'Texto'],
  ['muted', 'Texto tenue'],
  ['accent', 'Acento'],
  ['border', 'Borde'],
];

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
  useModalA11y(open, onClose, dialogRef);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={draft.id ? 'Editar tema personalizado' : 'Nuevo tema personalizado'}
        tabIndex={-1}
        className={`${MENU_SURFACE_CLASS} flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden text-sm`}
      >
        <div className="flex items-center justify-between border-b border-[var(--border)]/70 p-4 md:p-5">
          <h2 className="text-base font-semibold">
            {draft.id ? 'Editar tema personalizado' : 'Nuevo tema personalizado'}
          </h2>
          <MenuCloseButton onClick={onClose} label="Cerrar editor de tema" />
        </div>

        <div className="no-scrollbar flex-1 space-y-3 overflow-y-auto p-4 text-xs md:p-5">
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

          <div className="grid grid-cols-2 gap-2.5">
            {THEME_COLOR_FIELDS.map(([key, label]) => (
              <label
                key={key}
                className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg-app)] px-2.5 py-1.5"
              >
                <span className="text-[var(--text-muted)]">{label}</span>
                <input
                  type="color"
                  value={draft[key]}
                  onChange={(e) => onChangeDraft((d) => ({ ...d, [key]: e.target.value }))}
                  className="h-6 w-8 cursor-pointer border-0 bg-transparent"
                />
              </label>
            ))}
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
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