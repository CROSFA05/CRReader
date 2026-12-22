import type { Dispatch, SetStateAction } from 'react';
import {
  DEFAULT_CUSTOM_THEME_DRAFT,
  type CoverSize,
  type SettingsSection,
  type ThemeOption,
} from '../constants/appConfig';
import type {
  AquilaSettings,
  CustomTheme,
  FooterStatusMode,
  PageTransitionMode,
  SearchEngineId,
  ThemeId,
} from '../types';
import { ToggleRow } from './Icons';

interface SettingsViewProps {
  settingsSection: SettingsSection;
  settings: AquilaSettings;
  coverSize: CoverSize;
  customThemes: CustomTheme[];
  themeOptions: ThemeOption[];
  libraryThemeOption: ThemeOption;
  readerThemeOption: ThemeOption;
  readerFollowLibrary: boolean;
  deviceId: string;
  lastSyncAt: string | null;
  syncing: boolean;
  onSelectSection: (section: SettingsSection) => void;
  onUpdateSettings: Dispatch<SetStateAction<AquilaSettings>>;
  onImportClick: () => void;
  onCoverSizeChange: (size: CoverSize) => void;
  onOpenCustomThemeModal: (draft: CustomTheme) => void;
  onDeleteCustomTheme: (id: string) => void;
  onLibraryThemeChange: (id: ThemeId) => void;
  onReaderThemeChange: (id: ThemeId) => void;
  onReaderFollowLibraryChange: (follow: boolean) => void;
  onExportBackup: () => void;
  onRestoreBackupClick: () => void;
  onSyncClick: () => void;
  syncLinked: boolean;
  onSyncLink: () => void;
  onSyncUnlink: () => void;
  onSyncNow: () => void;
}

const SECTIONS: Array<[SettingsSection, string]> = [
  ['reader', 'Lector'],
  ['general', 'General'],
  ['folders', 'Sincronizar carpetas'],
  ['personalization', 'Personalización'],
  ['backup', 'Respaldo y restauración'],
  ['cloud', 'Sincronización en la nube'],
  ['experimental', 'Experimental'],
];

export function SettingsView({
  settingsSection,
  settings,
  coverSize,
  customThemes,
  themeOptions,
  libraryThemeOption,
  readerThemeOption,
  readerFollowLibrary,
  deviceId,
  lastSyncAt,
  syncing,
  onSelectSection,
  onUpdateSettings,
  onImportClick,
  onCoverSizeChange,
  onOpenCustomThemeModal,
  onDeleteCustomTheme,
  onLibraryThemeChange,
  onReaderThemeChange,
  onReaderFollowLibraryChange,
  onExportBackup,
  onRestoreBackupClick,
  onSyncClick,
  syncLinked,
  onSyncLink,
  onSyncUnlink,
  onSyncNow,
}: SettingsViewProps) {
  return (
    <div className="grid min-h-full grid-cols-1 md:grid-cols-[230px_1fr]">
      <aside className="no-scrollbar border-r border-[var(--border)] bg-[var(--bg-surface)] p-3 text-sm">
        <div className="mb-2 px-2.5 text-base font-semibold">Configuración</div>
        {SECTIONS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => onSelectSection(key)}
            className={`mb-1 block w-full rounded-lg px-3 py-2 text-left transition ${
              settingsSection === key
                ? 'bg-white/10 font-semibold text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:bg-white/5'
            }`}
          >
            {label}
          </button>
        ))}
      </aside>
      <section className="max-w-3xl p-6">
        {settingsSection === 'reader' && (
          <>
            <h1 className="mb-4 text-xl font-semibold">Configuración del lector</h1>
            <ToggleRow
              title="Estandarizar márgenes"
              description="Aplica márgenes consistentes en todo el libro."
              checked={settings.overrideMargins}
              onChange={(v) => onUpdateSettings((s) => ({ ...s, overrideMargins: v }))}
            />
            <ToggleRow
              title="Anular alineación de texto"
              description="Fuerza la alineación elegida en el diseño del lector."
              checked={settings.overrideAlignment}
              onChange={(v) => onUpdateSettings((s) => ({ ...s, overrideAlignment: v }))}
            />
            <ToggleRow
              title="Cambio automático a diseño de 1 columna"
              description="En modo vertical cambia automáticamente a 1 columna."
              checked={settings.autoSingleColumnPortrait}
              onChange={(v) => onUpdateSettings((s) => ({ ...s, autoSingleColumnPortrait: v }))}
            />
            <ToggleRow
              title="Desplazamiento automático de lectura en voz alta"
              description="Sigue la oración activa mientras se lee en voz alta."
              checked={settings.ttsAutoScroll}
              onChange={(v) => onUpdateSettings((s) => ({ ...s, ttsAutoScroll: v }))}
            />
            <div className="flex items-center justify-between border-b border-[var(--border)]/70 py-4 text-[15px]">
              <div>
                <div className="font-medium">Velocidad de lectura en voz alta (TTS)</div>
                <div className="text-sm text-[var(--text-muted)]">
                  Velocidad base usada al sintetizar voz.
                </div>
              </div>
              <select
                value={settings.ttsRate}
                onChange={(e) =>
                  onUpdateSettings((s) => ({ ...s, ttsRate: Number(e.target.value) }))
                }
                className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-sm"
              >
                <option value={0.75}>0.75x</option>
                <option value={1}>1.0x</option>
                <option value={1.25}>1.25x</option>
                <option value={1.5}>1.5x</option>
              </select>
            </div>
            <div className="flex items-center justify-between border-b border-[var(--border)]/70 py-4 text-[15px]">
              <div>
                <div className="font-medium">Dato principal en la barra inferior</div>
                <div className="text-sm text-[var(--text-muted)]">
                  Elige qué indicador aparece primero en el pie del lector.
                </div>
              </div>
              <select
                value={settings.footerPrimaryMode}
                onChange={(e) =>
                  onUpdateSettings((s) => ({
                    ...s,
                    footerPrimaryMode: e.target.value as FooterStatusMode,
                  }))
                }
                className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-sm"
              >
                <option value="pageOfTotal">Página actual / total</option>
                <option value="pagesLeft">Páginas restantes del capítulo (actual)</option>
                <option value="bookPercent">Porcentaje del libro</option>
                <option value="chapter">Capítulo actual / total</option>
                <option value="chapterPercent">Porcentaje del capítulo</option>
                <option value="bookTitle">Título del libro</option>
              </select>
            </div>
            <ToggleRow
              title="Barra inferior: página actual / total"
              description="Muestra Pág. X / Y en el modo paginado."
              checked={settings.footerShowPageOfTotal}
              onChange={(v) => onUpdateSettings((s) => ({ ...s, footerShowPageOfTotal: v }))}
            />
            <ToggleRow
              title="Barra inferior: páginas restantes del capítulo"
              description="Muestra cuántas páginas faltan para terminar el capítulo."
              checked={settings.footerShowPagesLeft}
              onChange={(v) => onUpdateSettings((s) => ({ ...s, footerShowPagesLeft: v }))}
            />
            <ToggleRow
              title="Barra inferior: porcentaje del libro"
              description="Muestra el avance porcentual total del EPUB."
              checked={settings.footerShowBookPercent}
              onChange={(v) => onUpdateSettings((s) => ({ ...s, footerShowBookPercent: v }))}
            />
            <ToggleRow
              title="Barra inferior: capítulo actual / total"
              description="Muestra Cap. X / Y."
              checked={settings.footerShowChapter}
              onChange={(v) => onUpdateSettings((s) => ({ ...s, footerShowChapter: v }))}
            />
            <ToggleRow
              title="Barra inferior: porcentaje del capítulo"
              description="Muestra el avance dentro del capítulo activo."
              checked={settings.footerShowChapterPercent}
              onChange={(v) => onUpdateSettings((s) => ({ ...s, footerShowChapterPercent: v }))}
            />
            <ToggleRow
              title="Barra inferior: título del libro"
              description="Muestra el título del libro en la barra inferior."
              checked={settings.footerShowBookTitle}
              onChange={(v) => onUpdateSettings((s) => ({ ...s, footerShowBookTitle: v }))}
            />
            <div className="flex items-center justify-between border-b border-[var(--border)]/70 py-4 text-[15px]">
              <div>
                <div className="font-medium">Motor de búsqueda</div>
                <div className="text-sm text-[var(--text-muted)]">
                  Motor usado al buscar selecciones externas.
                </div>
              </div>
              <select
                value={settings.searchEngine}
                onChange={(e) =>
                  onUpdateSettings((s) => ({
                    ...s,
                    searchEngine: e.target.value as SearchEngineId,
                  }))
                }
                className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-sm"
              >
                <option value="google">Google</option>
                <option value="duckduckgo">DuckDuckGo</option>
                <option value="wikipedia">Wikipedia</option>
              </select>
            </div>
            <div className="flex items-center justify-between border-b border-[var(--border)]/70 py-4 text-[15px]">
              <div>
                <div className="font-medium">Estilo de transición de página</div>
                <div className="text-sm text-[var(--text-muted)]">
                  Animación al avanzar o retroceder.
                </div>
              </div>
              <select
                value={settings.pageTransition}
                onChange={(e) =>
                  onUpdateSettings((s) => ({
                    ...s,
                    pageTransition: e.target.value as PageTransitionMode,
                  }))
                }
                className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-sm"
              >
                <option value="none">Ninguno</option>
                <option value="slide">Deslizar</option>
                <option value="fade">Fundido</option>
              </select>
            </div>
          </>
        )}
        {settingsSection === 'general' && (
          <>
            <h1 className="mb-4 text-xl font-semibold">General</h1>
            <ToggleRow
              title="Recordar último libro abierto"
              description="Abre automáticamente el último libro al iniciar la app."
              checked={settings.rememberLastBook}
              onChange={(v) => onUpdateSettings((s) => ({ ...s, rememberLastBook: v }))}
            />
            <ToggleRow
              title="Confirmar antes de eliminar"
              description="Pide confirmación antes de borrar un EPUB y su portada."
              checked={settings.confirmDeleteBook}
              onChange={(v) => onUpdateSettings((s) => ({ ...s, confirmDeleteBook: v }))}
            />
          </>
        )}
        {settingsSection === 'folders' && (
          <>
            <h1 className="mb-4 text-xl font-semibold">Sincronizar carpetas</h1>
            <div className="mb-4 flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-sm">
              <div>
                <div className="font-medium">Etiqueta de carpeta local</div>
                <div className="text-xs text-[var(--text-muted)]">
                  Referencia visual de origen de EPUBs.
                </div>
              </div>
              <input
                type="text"
                value={settings.syncFolderLabel}
                onChange={(e) =>
                  onUpdateSettings((s) => ({ ...s, syncFolderLabel: e.target.value }))
                }
                className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={onImportClick}
              className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-black"
            >
              Importar EPUBs
            </button>
          </>
        )}
        {settingsSection === 'personalization' && (
          <>
            <div className="mb-4 flex items-center justify-between gap-4">
              <h1 className="text-xl font-semibold">Personalización</h1>
              <button
                type="button"
                onClick={() => onOpenCustomThemeModal(DEFAULT_CUSTOM_THEME_DRAFT)}
                className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-black"
              >
                + Tema personalizado
              </button>
            </div>
            <div className="mb-6 flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-sm">
              <div>
                <div className="font-medium">Tamaño de carátulas</div>
                <div className="text-xs text-[var(--text-muted)]">
                  Ajusta qué tan grandes se ven las portadas en la biblioteca.
                </div>
              </div>
              <select
                value={coverSize}
                onChange={(e) => onCoverSizeChange(e.target.value as CoverSize)}
                className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-1.5"
              >
                <option value="compact">Compacto (S)</option>
                <option value="normal">Normal (M)</option>
                <option value="large">Grande (L)</option>
                <option value="xl">Extra grande (XL)</option>
              </select>
            </div>

            {customThemes.length > 0 && (
              <div className="mb-6 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-xs">
                <div className="mb-2 text-sm font-semibold">Temas personalizados</div>
                <div className="space-y-2">
                  {customThemes.map((ct) => (
                    <div
                      key={ct.id}
                      className="flex items-center justify-between rounded-lg border border-[var(--border)]/70 bg-[var(--bg-surface)] px-3 py-2"
                    >
                      <span className="font-medium">{ct.name}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenCustomThemeModal(ct)}
                          className="hover:text-[var(--accent)]"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCustomTheme(ct.id)}
                          className="text-red-400 hover:underline"
                        >
                          Borrar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="mb-8">
              <div className="mb-3 flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold">Tema de la biblioteca</h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    Se usa en inicio, estanterías y ajustes.
                  </p>
                </div>
                <div className="rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1 text-xs text-[var(--text-muted)]">
                  Actual:{' '}
                  <span className="font-medium text-[var(--text-primary)]">
                    {libraryThemeOption.name}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {themeOptions.map((t) => (
                  <button
                    key={`lib-${t.id}`}
                    type="button"
                    data-theme-swatch={t.id}
                    onClick={() => onLibraryThemeChange(t.id)}
                    className={`theme-swatch-card rounded-xl border p-3.5 text-left text-sm transition hover:-translate-y-0.5 ${
                      libraryThemeOption.id === t.id
                        ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                        : 'border-[var(--border)]/80'
                    }`}
                  >
                    <div className="font-semibold">{t.name}</div>
                    <div className="theme-swatch-bar mt-2 h-2 w-14 rounded" />
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-3 flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold">Tema del lector</h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    Se aplica solo al abrir un libro (recomendado: tonos claros/papel para lectura).
                  </p>
                </div>
                <label className="flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-xs text-[var(--text-muted)]">
                  <input
                    type="checkbox"
                    checked={readerFollowLibrary}
                    onChange={(e) => onReaderFollowLibraryChange(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  Usar mismo que biblioteca
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {themeOptions.map((t) => (
                  <button
                    key={`reader-${t.id}`}
                    type="button"
                    data-theme-swatch={t.id}
                    onClick={() => {
                      onReaderFollowLibraryChange(false);
                      onReaderThemeChange(t.id);
                    }}
                    className={`theme-swatch-card rounded-xl border p-3.5 text-left text-sm transition hover:-translate-y-0.5 ${
                      readerThemeOption.id === t.id && !readerFollowLibrary
                        ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                        : 'border-[var(--border)]/80'
                    }`}
                  >
                    <div className="font-semibold">{t.name}</div>
                    <div className="theme-swatch-bar mt-2 h-2 w-14 rounded" />
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
        {settingsSection === 'backup' && (
          <>
            <h1 className="mb-4 text-xl font-semibold">Respaldo y restauración</h1>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={onExportBackup}
                className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-black"
              >
                Exportar JSON
              </button>
              <button
                type="button"
                onClick={onRestoreBackupClick}
                className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm"
              >
                Restaurar
              </button>
            </div>
          </>
        )}
        {settingsSection === 'cloud' && (
          <>
            <h1 className="mb-4 text-xl font-semibold">Sincronización</h1>

            <div className="mb-6 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-sm">
              <div className="mb-2 font-semibold">Archivo de sincronización</div>
              <p className="mb-3 text-xs text-[var(--text-muted)]">
                La app guarda tu progreso, notas y estanterías en un archivo{' '}
                <code className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px]">
                  crreader-sync.json
                </code>{' '}
                que tú eliges. Puedes ponerlo en una carpeta de Google Drive, OneDrive, Syncthing
                o una carpeta local. La sincronización es automática al abrir la app y al cerrar
                un libro.
              </p>
              <div className="mb-3 flex items-center gap-2 text-xs">
                <span
                  className={`inline-block h-2 w-2 rounded-full ${
                    syncLinked ? 'bg-green-400' : 'bg-[var(--text-muted)]'
                  }`}
                />
                <span className="text-[var(--text-muted)]">
                  {syncLinked ? 'Vinculado a un archivo' : 'No vinculado'}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {!syncLinked ? (
                  <button
                    type="button"
                    onClick={onSyncLink}
                    className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-black"
                  >
                    Vincular archivo
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={onSyncNow}
                      className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-black disabled:opacity-50"
                    >
                      {syncing ? 'Sincronizando...' : 'Sincronizar ahora'}
                    </button>
                    <button
                      type="button"
                      onClick={onSyncUnlink}
                      className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm"
                    >
                      Desvincular
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="mb-4 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-sm">
              <div className="mb-2 font-semibold">Google Drive (legacy)</div>
              <p className="mb-3 text-xs text-[var(--text-muted)]">
                Sincronización directa con Google Drive. No recomendada: requiere OAuth y tiene
                límites de API. Usa el archivo de sincronización de arriba en su lugar.
              </p>
              <ToggleRow
                title="Google Drive (manifest.json + updatedAt)"
                description="Sincronización incremental por bookHash."
                checked={settings.driveEnabled}
                onChange={(v) => onUpdateSettings((s) => ({ ...s, driveEnabled: v }))}
              />
              <div className="mt-4 flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-3 text-xs">
                <div>
                  <div className="font-medium">Carpeta en Google Drive</div>
                  <div className="text-[var(--text-muted)]">
                    Dispositivo: {deviceId}
                    {lastSyncAt ? ` · Última sync: ${lastSyncAt}` : ''}
                  </div>
                </div>
                <input
                  type="text"
                  value={settings.driveFolderName}
                  onChange={(e) =>
                    onUpdateSettings((s) => ({ ...s, driveFolderName: e.target.value }))
                  }
                  className="rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs"
                />
              </div>
              <div className="mt-4">
                <button
                  type="button"
                  disabled={syncing}
                  onClick={onSyncClick}
                  className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm disabled:opacity-50"
                >
                  {syncing ? 'Sincronizando...' : 'Sincronizar con Drive'}
                </button>
              </div>
            </div>
          </>
        )}
        {settingsSection === 'experimental' && (
          <>
            <h1 className="mb-4 text-xl font-semibold">Experimental</h1>
            <ToggleRow
              title="Renderizado mejorado"
              description="Aislamiento en Shadow DOM, subrayados en línea y TTS."
              checked={settings.enhancedRendering}
              onChange={(v) => onUpdateSettings((s) => ({ ...s, enhancedRendering: v }))}
            />
            <ToggleRow
              title="Partición silábica"
              description="Mejora el corte de palabras largas."
              checked={settings.hyphenation}
              onChange={(v) => onUpdateSettings((s) => ({ ...s, hyphenation: v }))}
            />
          </>
        )}
      </section>
    </div>
  );
}