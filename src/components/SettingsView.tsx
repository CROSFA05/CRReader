import { useState, type Dispatch, type SetStateAction } from 'react';
import logoUrl from '../assets/logo.png';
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
import { SimpleIcon, ToggleRow } from './Icons';

interface SettingsViewProps {
  settingsSection: SettingsSection;
  settings: AquilaSettings;
  coverSize: CoverSize;
  customThemes: CustomTheme[];
  themeOptions: ThemeOption[];
  libraryThemeOption: ThemeOption;
  readerThemeOption: ThemeOption;
  readerFollowLibrary: boolean;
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
  syncLinked: boolean;
  lastSyncAt: string | null;
  isAndroid: boolean;
  epubFolderSupported: boolean;
  epubFolderLinked: boolean;
  epubFolderName: string | null;
  epubFolderScanning: boolean;
  onSyncLink: () => void;
  onSyncCreate: () => void;
  onSyncUnlink: () => void;
  onSyncNow: () => void;
  onPickEpubFolder: () => void;
  onUnlinkEpubFolder: () => void;
  onScanEpubFolder: () => void;
  onResetApp: () => void;
}

const SECTIONS: Array<[SettingsSection, string]> = [
  ['general', 'General'],
  ['reader', 'Lector'],
  ['folders', 'Sincronización'],
  ['personalization', 'Personalización'],
  ['backup', 'Respaldo y restauración'],
  ['experimental', 'Experimental'],
  ['about', 'Acerca de'],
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
  syncLinked,
  lastSyncAt,
  isAndroid,
  epubFolderSupported,
  epubFolderLinked,
  epubFolderName,
  epubFolderScanning,
  onSyncLink,
  onSyncCreate,
  onSyncUnlink,
  onSyncNow,
  onPickEpubFolder,
  onUnlinkEpubFolder,
  onScanEpubFolder,
  onResetApp,
}: SettingsViewProps) {
  const [mobileShowContent, setMobileShowContent] = useState(false);

  return (
    <div className="flex min-h-full flex-col md:grid md:grid-cols-[230px_1fr]">
      {/* ===== Sidebar de secciones (escritorio: columna; móvil: pantalla completa si !mobileShowContent) ===== */}
      <aside
        className={`no-scrollbar border-[var(--border)] bg-[var(--bg-surface)] p-3 text-sm md:block md:border-r ${
          mobileShowContent ? 'hidden md:block' : 'block'
        }`}
      >
        <div className="mb-3 px-2.5 text-base font-semibold">Configuración</div>
        {SECTIONS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              onSelectSection(key);
              setMobileShowContent(true);
            }}
            className={`mb-1 flex min-h-11 w-full items-center justify-between rounded-lg px-3 py-3 text-left outline-none transition-colors focus:outline-none focus-visible:outline-none active:bg-white/10 md:min-h-0 md:py-2.5 md:hover:bg-white/5 ${
  settingsSection === key
    ? 'md:bg-white/10 md:font-semibold md:text-[var(--text-primary)]'
    : 'text-[var(--text-muted)]'
}`}
          >
            <span>{label}</span>
            <span className="text-xs opacity-50 md:hidden">›</span>
          </button>
        ))}
      </aside>

      {/* ===== Contenido de la sección (escritorio: siempre; móvil: solo si mobileShowContent) ===== */}
      <section
        className={`min-w-0 max-w-3xl p-4 pb-28 md:block md:p-6 md:pb-6 ${
          mobileShowContent ? 'block' : 'hidden md:block'
        }`}
      >
        {/* Botón "Volver" solo en móvil cuando se muestra el contenido */}
        <button
          type="button"
          onClick={() => setMobileShowContent(false)}
          className="mb-3 flex min-h-11 items-center gap-1.5 rounded-lg px-3 py-2.5 text-sm text-[var(--text-muted)] transition hover:bg-white/5 active:bg-white/10 hover:text-[var(--text-primary)] md:hidden"
        >
          <span aria-hidden="true">←</span>
          <span>Configuración</span>
        </button>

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
              title="Mostrar barra de progreso del libro"
              description="Muestra la barra fina de progreso en la parte inferior del lector."
              checked={settings.readerShowProgressBar}
              onChange={(v) => onUpdateSettings((s) => ({ ...s, readerShowProgressBar: v }))}
            />
            <ToggleRow
              title="Mostrar pie de página"
              description="Muestra el pie con el capítulo actual y los indicadores de lectura."
              checked={settings.readerShowFooter}
              onChange={(v) => onUpdateSettings((s) => ({ ...s, readerShowFooter: v }))}
            />
            <ToggleRow
              title="Mostrar nombre del capítulo en el pie"
              description="Muestra el título del capítulo actual en el pie de página."
              checked={settings.readerShowChapterLabel}
              onChange={(v) => onUpdateSettings((s) => ({ ...s, readerShowChapterLabel: v }))}
            />
            <div className="flex flex-col gap-2 border-b border-[var(--border)]/70 py-4 text-[15px] sm:flex-row sm:items-center sm:justify-between">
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
            <div className="flex flex-col gap-2 border-b border-[var(--border)]/70 py-4 text-[15px] sm:flex-row sm:items-center sm:justify-between">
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
            <div className="flex flex-col gap-2 border-b border-[var(--border)]/70 py-4 text-[15px] sm:flex-row sm:items-center sm:justify-between">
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
            <ToggleRow
              title="Ocultar libros completados"
              description="Oculta los libros marcados como completados en Inicio, Favoritos y Todos los libros."
              checked={settings.hideCompletedBooks}
              onChange={(v) => onUpdateSettings((s) => ({ ...s, hideCompletedBooks: v }))}
            />
          </>
        )}
        {settingsSection === 'folders' && (
          <>
            <h1 className="mb-4 text-xl font-semibold">Sincronización</h1>

            <div className="mb-6 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 md:p-5">
              <div className="mb-2">
                <div className="text-base font-semibold">Archivo de sincronización</div>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Guarda tu progreso, notas y estanterías en un archivo{' '}
                  <code className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px]">
                    crreader-sync.json
                  </code>{' '}
                  que tú eliges. Puedes guardarlo en una carpeta de Google Drive, OneDrive,
                  Dropbox o una carpeta local sincronizada por tu app de escritorio; la app lee y
                  escribe directamente ese archivo, sin API de Drive ni OAuth. La sincronización es
                  automática al abrir la app, al cerrar un libro y en segundo plano al cerrar la
                  app.
                </p>
              </div>

              <div className="mb-4 flex items-center gap-2 rounded-lg border border-[var(--border)]/70 bg-[var(--bg-surface)] px-3 py-2 text-xs">
                <span
                  className={`inline-block h-2 w-2 shrink-0 rounded-full ${
                    syncLinked ? 'bg-green-400' : 'bg-[var(--text-muted)]'
                  }`}
                />
                <span className="text-[var(--text-muted)]">
                  {syncLinked
                    ? `Vinculado a un archivo${
                        lastSyncAt
                          ? ` · Última sincronización: ${new Date(lastSyncAt).toLocaleString('es')}`
                          : ''
                      }`
                    : 'No vinculado'}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {!syncLinked ? (
                  <>
                    {!isAndroid && (
                      <button
                        type="button"
                        onClick={onSyncCreate}
                        className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-black"
                      >
                        Crear archivo nuevo
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onSyncLink}
                      className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-black"
                    >
                      {isAndroid ? 'Vincular archivo de sincronización' : 'Vincular archivo existente'}
                    </button>
                  </>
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

            <div className="mb-6 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 md:p-5">
              <div className="mb-2 text-base font-semibold">Carpeta de EPUBs</div>
              <p className="mb-3 text-xs text-[var(--text-muted)]">
                Vincula una carpeta para importar autom?ticamente los EPUBs que tenga dentro al abrir
                la app. Los libros ya importados se detectan y no se duplican.
              </p>

              <div className="mb-4 flex items-center gap-2 rounded-lg border border-[var(--border)]/70 bg-[var(--bg-surface)] px-3 py-2 text-xs">
                <span
                  className={`inline-block h-2 w-2 shrink-0 rounded-full ${
                    epubFolderLinked ? 'bg-green-400' : 'bg-[var(--text-muted)]'
                  }`}
                />
                <span className="text-[var(--text-muted)]">
                  {epubFolderLinked
                    ? `Vinculada: ${epubFolderName ?? 'Carpeta seleccionada'}`
                    : 'No vinculada'}
                </span>
              </div>

              {!epubFolderSupported ? (
                <div className="rounded-lg border border-dashed border-[var(--border)]/70 bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-muted)]">
                  Esta plataforma no soporta vincular una carpeta autom?ticamente. Puedes importar EPUBs manualmente.
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {!epubFolderLinked ? (
                    <button
                      type="button"
                      onClick={onPickEpubFolder}
                      className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-black"
                    >
                      Seleccionar carpeta
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={epubFolderScanning}
                        onClick={onScanEpubFolder}
                        className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-black disabled:opacity-50"
                      >
                        {epubFolderScanning ? 'Importando...' : 'Importar ahora'}
                      </button>
                      <button
                        type="button"
                        onClick={onPickEpubFolder}
                        className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm"
                      >
                        Cambiar carpeta
                      </button>
                      <button
                        type="button"
                        onClick={onUnlinkEpubFolder}
                        className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm"
                      >
                        Desvincular
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="mb-6 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 md:p-5">
              <div className="mb-2 text-base font-semibold">Importar libros</div>
              <p className="mb-3 text-xs text-[var(--text-muted)]">
                Importa archivos EPUB a tu biblioteca local. Se guardan en IndexedDB y se
                sincronizan con el archivo de sincronización al cerrar un libro.
              </p>
              <button
                type="button"
                onClick={onImportClick}
                className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-black"
              >
                Importar EPUBs
              </button>
            </div>

            <div className="rounded-xl border border-dashed border-[var(--border)]/60 p-4 text-xs text-[var(--text-muted)]">
              <div className="mb-1 font-semibold text-[var(--text-primary)]">Qué se sincroniza</div>
              <ul className="list-inside list-disc space-y-0.5">
                <li>Libros (metadatos y progreso de lectura)</li>
                <li>Anotaciones (subrayados y notas)</li>
                <li>Estanterías</li>
              </ul>
              <div className="mt-2 font-semibold text-[var(--text-primary)]">
                Qué NO se sincroniza
              </div>
              <ul className="list-inside list-disc space-y-0.5">
                <li>Temas (pueden verse diferentes en cada dispositivo)</li>
                <li>Configuración de lector, tamaño de carátulas, orden, etc.</li>
              </ul>
            </div>
          </>
        )}
        {settingsSection === 'personalization' && (
          <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
              <h1 className="text-xl font-semibold">Personalización</h1>
              <button
                type="button"
                onClick={() => onOpenCustomThemeModal(DEFAULT_CUSTOM_THEME_DRAFT)}
                className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-black"
              >
                + Tema personalizado
              </button>
            </div>
            <div className="mb-6 hidden items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-sm md:flex">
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
              <div className="mb-3 flex flex-wrap items-center justify-between gap-4">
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
              <div className="mb-3 flex flex-wrap items-center justify-between gap-4">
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
            <div className="flex flex-wrap gap-3">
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
            <div className="mt-8 rounded-xl border border-red-500/30 bg-red-500/5 p-4 md:p-5">
              <div className="mb-2 text-base font-semibold text-red-400">Zona peligrosa</div>
              <p className="mb-3 text-xs text-[var(--text-muted)]">
                Borra todos los datos de la app (biblioteca, anotaciones, estanterías, temas
                personalizados, preferencias) y reinicia la app. Esta acción no se puede deshacer.
              </p>
              <button
                type="button"
                onClick={onResetApp}
                className="rounded-lg border border-red-500/50 px-4 py-2 text-sm text-red-400 hover:bg-red-500/10"
              >
                Borrar todos los datos y reiniciar
              </button>
            </div>
          </>
        )}
        {settingsSection === 'experimental' && (
          <>
            <h1 className="mb-4 text-xl font-semibold">Experimental</h1>
            <ToggleRow
              title="Partición silábica"
              description="Mejora el corte de palabras largas."
              checked={settings.hyphenation}
              onChange={(v) => onUpdateSettings((s) => ({ ...s, hyphenation: v }))}
            />
          </>
        )}
        {settingsSection === 'about' && (
          <>
            <h1 className="mb-4 text-xl font-semibold">Acerca de</h1>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-5 md:p-6">
              <div className="flex items-center gap-4">
                <img
                  src={logoUrl}
                  alt="CRReader"
                  className="h-16 w-16 rounded-2xl object-cover shadow-lg"
                />
                <div>
                  <div className="text-lg font-semibold">CRReader</div>
                  <div className="text-sm text-[var(--text-muted)]">Versión 1.2.5</div>
                </div>
              </div>

              <p className="mt-4 text-sm leading-6 text-[var(--text-muted)]">
                Lector de EPUB local-first para leer tu biblioteca sin cuentas ni backend. Tus libros,
                progreso, notas y preferencias se guardan en tu dispositivo.
              </p>

              <div className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
                <div className="rounded-lg border border-[var(--border)]/70 bg-[var(--bg-surface)] p-3">
                  <div className="font-medium">Plataforma</div>
                  <div className="mt-1 text-xs text-[var(--text-muted)]">
                    {isAndroid ? 'Android (app nativa)' : 'Escritorio/Web'}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border)]/70 bg-[var(--bg-surface)] p-3">
                  <div className="font-medium">Sincronización</div>
                  <div className="mt-1 text-xs text-[var(--text-muted)]">
                    Opcional, por archivo JSON en una carpeta elegida por ti.
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border)]/70 bg-[var(--bg-surface)] p-3">
                  <div className="font-medium">Privacidad</div>
                  <div className="mt-1 text-xs text-[var(--text-muted)]">
                    Sin cuentas, sin servidores y sin seguimiento.
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border)]/70 bg-[var(--bg-surface)] p-3">
                  <div className="font-medium">Formato</div>
                  <div className="mt-1 text-xs text-[var(--text-muted)]">EPUB (importación local).</div>
                </div>
                <div className="rounded-lg border border-[var(--border)]/70 bg-[var(--bg-surface)] p-3">
                  <div className="font-medium">Autor</div>
                  <div className="mt-1 text-xs text-[var(--text-muted)]">@CROsFa05</div>
                </div>
                <div className="rounded-lg border border-[var(--border)]/70 bg-[var(--bg-surface)] p-3">
                  <div className="font-medium">Repositorio</div>
                  <div className="mt-1 break-all text-xs text-[var(--text-muted)]">
                    github.com/CROSFA05/CRReader
                  </div>
                </div>
              </div>

              <a
                href="https://github.com/CROSFA05/CRReader"
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  const url = 'https://github.com/CROSFA05/CRReader';
                  const openExternal = (
                    window as unknown as {
                      CRReaderNative?: { openExternalUrl?: (u: string) => void | Promise<void> };
                    }
                  ).CRReaderNative?.openExternalUrl;
                  if (!openExternal) return; // comportamiento normal del enlace
                  e.preventDefault();
                  void Promise.resolve()
                    .then(() => openExternal(url))
                    .catch(() => {
                      window.open(url, '_blank', 'noopener,noreferrer');
                    });
                }}
                className="mt-4 flex min-h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-black transition active:opacity-80"
              >
                <SimpleIcon name="download" className="h-4 w-4" />
                Ver el repositorio en GitHub
              </a>
            </div>
          </>
        )}
      </section>
    </div>
  );
}