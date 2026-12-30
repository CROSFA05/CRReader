import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import logoUrl from '../assets/logo.png';
import {
  APP_VERSION,
  checkForUpdates,
  getUpdateErrorMessage,
  hasNativeUpdateBridge,
  installUpdate,
  subscribeUpdateProgress,
  type UpdateCheckResult,
  type UpdateProgress,
} from '../appUpdates';
import {
  APPEARANCE_OPTIONS,
  DEFAULT_CUSTOM_THEME_DRAFT,
  type SettingsSection,
  type ThemeOption,
} from '../constants/appConfig';
import type {
  CRReaderSettings,
  CustomTheme,
  PageTransitionMode,
  SearchEngineId,
  ThemeId,
} from '../types';
import { SimpleIcon, ToggleRow } from './Icons';

interface SettingsViewProps {
  settingsSection: SettingsSection;
  settings: CRReaderSettings;
  customThemes: CustomTheme[];
  themeOptions: ThemeOption[];
  libraryThemeOption: ThemeOption;
  readerThemeOption: ThemeOption;
  readerFollowLibrary: boolean;
  syncing: boolean;
  mobileShowContent: boolean;
  onSelectSection: (section: SettingsSection) => void;
  onMobileShowContentChange: (show: boolean) => void;
  onUpdateSettings: Dispatch<SetStateAction<CRReaderSettings>>;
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
  ['about', 'Acerca de'],
];

export function SettingsView({
  settingsSection,
  settings,
  customThemes,
  themeOptions,
  libraryThemeOption,
  readerThemeOption,
  readerFollowLibrary,
  syncing,
  mobileShowContent,
  onSelectSection,
  onMobileShowContentChange,
  onUpdateSettings,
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
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateInstalling, setUpdateInstalling] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [updateStatus, setUpdateStatus] = useState<
    | 'idle'
    | 'checking'
    | 'up-to-date'
    | 'available'
    | 'downloading'
    | 'permission-required'
    | 'installing'
    | 'error'
  >('idle');
  const [updateError, setUpdateError] = useState('');
  const [updateProgress, setUpdateProgress] = useState<UpdateProgress | null>(null);
  const updateSupported = hasNativeUpdateBridge();

  useEffect(() => {
    if (!updateSupported) return;
    return subscribeUpdateProgress((progress) => setUpdateProgress(progress));
  }, [updateSupported]);

  const updateBusy = updateChecking || updateInstalling;
  const updatePercent =
    updateProgress && updateProgress.percent >= 0
      ? Math.max(0, Math.min(100, Math.round(updateProgress.percent)))
      : null;
  const checkDisabled = !updateSupported || updateBusy;
  const installDisabled =
    !updateSupported ||
    updateBusy ||
    (updateStatus === 'installing' && !isAndroid) ||
    updateStatus === 'up-to-date' ||
    (updateStatus === 'available' && updateInfo !== null && !updateInfo.canAutoUpdate);

  const handleCheckUpdates = async () => {
    if (updateChecking || updateInstalling) return;
    setUpdateChecking(true);
    setUpdateStatus('checking');
    setUpdateError('');
    setUpdateProgress(null);
    try {
      const info = await checkForUpdates();
      setUpdateInfo(info);
      setUpdateStatus(info.hasUpdate ? 'available' : 'up-to-date');
    } catch (error) {
      setUpdateError(getUpdateErrorMessage(error));
      setUpdateStatus('error');
    } finally {
      setUpdateChecking(false);
    }
  };

  const handleInstallUpdate = async () => {
    if (updateChecking || updateInstalling) return;
    setUpdateInstalling(true);
    setUpdateStatus('downloading');
    setUpdateError('');
    setUpdateProgress(null);
    try {
      const result = await installUpdate();
      if (result.status === 'up-to-date') {
        setUpdateInfo((prev) => ({
          currentVersion: result.currentVersion ?? prev?.currentVersion ?? APP_VERSION,
          latestVersion: result.version ?? prev?.latestVersion ?? result.currentVersion ?? APP_VERSION,
          hasUpdate: false,
          releaseName: prev?.releaseName ?? '',
          releaseUrl: prev?.releaseUrl ?? '',
          publishedAt: prev?.publishedAt ?? '',
          notes: prev?.notes ?? '',
          assetName: prev?.assetName ?? '',
          assetUrl: prev?.assetUrl ?? '',
          assetSize: prev?.assetSize ?? 0,
          canAutoUpdate: prev?.canAutoUpdate ?? false,
          platform: prev?.platform ?? (isAndroid ? 'android' : 'desktop'),
        }));
        setUpdateStatus('up-to-date');
      } else if (result.status === 'permission-required') {
        setUpdateStatus('permission-required');
      } else {
        setUpdateStatus('installing');
      }
    } catch (error) {
      setUpdateError(getUpdateErrorMessage(error));
      setUpdateStatus('error');
    } finally {
      setUpdateInstalling(false);
    }
  };

  const updateMessage = (() => {
    switch (updateStatus) {
      case 'checking':
        return 'Buscando actualizaciones en GitHub…';
      case 'up-to-date':
        return `Estás usando la última versión disponible (${updateInfo?.currentVersion ?? APP_VERSION}).`;
      case 'available': {
        if (!updateInfo) return '';
        return updateInfo.canAutoUpdate
          ? `Hay una versión nueva disponible: ${updateInfo.latestVersion} (instalada: ${updateInfo.currentVersion}).`
          : `Hay una versión nueva disponible (${updateInfo.latestVersion}), pero la publicación no incluye un instalador para esta plataforma.`;
      }
      case 'downloading':
        return updatePercent !== null
          ? `Descargando actualización… ${updatePercent}%`
          : 'Preparando y descargando la actualización…';
      case 'permission-required':
        return 'Para instalar la actualización, activa «Instalar apps desconocidas» para CRReader en los ajustes de Android y vuelve a pulsar «Actualizar automáticamente».';
      case 'installing':
        return isAndroid
          ? 'Descarga completada. Confirma la instalación en el instalador de Android.'
          : 'Instalando actualización… La app se cerrará y se reiniciará automáticamente.';
      case 'error':
        return updateError || 'No se pudo completar la actualización.';
      default:
        return isAndroid
          ? 'Comprueba si hay una versión más reciente o descarga e instala el APK automáticamente.'
          : 'Comprueba si hay una versión más reciente o descarga e instala la actualización automáticamente.';
    }
  })();

  const updateMessageClass =
    updateStatus === 'error'
      ? 'text-red-400'
      : updateStatus === 'available' || updateStatus === 'permission-required'
        ? 'text-[var(--accent)]'
        : updateStatus === 'up-to-date'
          ? 'text-green-400'
          : 'text-[var(--text-muted)]';

  return (
    <div className="settings-view mx-auto flex min-h-full w-full max-w-7xl flex-col md:grid md:grid-cols-[260px_minmax(0,1fr)] md:gap-0">
      <aside
        className={`no-scrollbar border-[var(--border)]/70 bg-[color-mix(in_srgb,var(--bg-surface)_72%,transparent)] p-3 text-sm md:block md:min-h-full md:border-r md:p-4 ${
          mobileShowContent ? 'hidden md:block' : 'block'
        }`}
      >
        <div className="mb-3 px-2.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--text-muted)]">Configuración</div>
        {SECTIONS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            data-active={settingsSection === key}
            onClick={() => {
              onSelectSection(key);
              onMobileShowContentChange(true);
            }}
            className={`settings-nav-item mb-1 flex min-h-11 w-full items-center justify-between rounded-lg px-3 py-3 text-left outline-none transition-colors focus:outline-none focus-visible:outline-none active:bg-white/10 md:min-h-0 md:py-2.5 md:hover:bg-white/5 ${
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

      <section
        className={`min-w-0 max-w-4xl p-4 pb-28 sm:p-6 md:block md:px-8 md:py-7 md:pb-8 ${
          mobileShowContent ? 'block' : 'hidden md:block'
        }`}
      >
        <button
          type="button"
          onClick={() => onMobileShowContentChange(false)}
          className="settings-back-btn mb-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)]/70 bg-[color-mix(in_srgb,var(--bg-surface)_70%,transparent)] px-3 py-2 text-sm text-[var(--text-muted)] transition hover:text-[var(--text-primary)] md:hidden"
        >
          <span aria-hidden="true">←</span>
          <span>Configuración</span>
        </button>

        {settingsSection === 'reader' && (
          <>
            <h1 className="mb-5 text-xl font-semibold">Configuración del lector</h1>
            <div className="settings-group">
              <ToggleRow
                title="Menú de selección descriptivo"
                description="Muestra el menú de selección con texto. Si se desactiva, usa el menú compacto de iconos."
                checked={settings.descriptiveSelectionMenu}
                onChange={(v) => onUpdateSettings((s) => ({ ...s, descriptiveSelectionMenu: v }))}
              />
              <ToggleRow
                title="Estandarizar márgenes"
                description="Aplica márgenes consistentes en todo el libro."
                checked={settings.overrideMargins}
                onChange={(v) => onUpdateSettings((s) => ({ ...s, overrideMargins: v }))}
              />
              <ToggleRow
                title="Cambio automático a diseño de 1 columna"
                description="En modo vertical cambia automáticamente a 1 columna."
                checked={settings.autoSingleColumnPortrait}
                onChange={(v) => onUpdateSettings((s) => ({ ...s, autoSingleColumnPortrait: v }))}
              />
              <ToggleRow
                title="Partición silábica"
                description="Mejora el corte de palabras largas."
                checked={settings.hyphenation}
                onChange={(v) => onUpdateSettings((s) => ({ ...s, hyphenation: v }))}
              />
              <div className="settings-row flex flex-col gap-2 border-b border-[var(--border)]/70 py-4 text-[15px] sm:flex-row sm:items-center sm:justify-between">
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
                  className="settings-select min-h-11 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-sm sm:min-h-0 sm:min-w-36"
                >
                  <option value="google">Google</option>
                  <option value="duckduckgo">DuckDuckGo</option>
                  <option value="wikipedia">Wikipedia</option>
                </select>
              </div>
              <div className="settings-row flex flex-col gap-2 border-b border-[var(--border)]/70 py-4 text-[15px] sm:flex-row sm:items-center sm:justify-between">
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
                  className="settings-select min-h-11 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-sm sm:min-h-0 sm:min-w-36"
                >
                  <option value="none">Ninguno</option>
                  <option value="fade">Fundido</option>
                  <option value="slide">Deslizar</option>
                </select>
              </div>
            </div>
          </>
        )}
        {settingsSection === 'general' && (
          <>
            <h1 className="mb-5 text-xl font-semibold">General</h1>
            <div className="appearance-section settings-group mb-4">
              <div className="mb-3">
                <div className="text-[15px] font-medium">Apariencia</div>
                <div className="mt-1 max-w-xl text-sm text-[var(--text-muted)]">
                  Cambia el estilo visual de la interfaz sin modificar el tema de color.
                </div>
              </div>
              <div className="appearance-options" role="radiogroup" aria-label="Modo de apariencia">
                {APPEARANCE_OPTIONS.map((option) => {
                  const active = settings.appearanceMode === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() =>
                        onUpdateSettings((s) => ({ ...s, appearanceMode: option.id }))
                      }
                      className="appearance-option"
                    >
                      <span
                        className={`appearance-preview appearance-preview--${option.id}`}
                        aria-hidden="true"
                      >
                        <span className="appearance-preview-side">
                          <span className="appearance-preview-line" />
                          <span className="appearance-preview-line appearance-preview-line--active" />
                          <span className="appearance-preview-line" />
                        </span>
                        <span className="appearance-preview-main">
                          <span className="appearance-preview-header">
                            <span className="appearance-preview-brand" />
                            <span className="appearance-preview-actions">
                              <span />
                              <span />
                            </span>
                          </span>
                          <span className="appearance-preview-grid">
                            <span />
                            <span />
                            <span />
                          </span>
                        </span>
                      </span>
                      <span className="appearance-option-head">
                        <span className="appearance-option-name">{option.name}</span>
                        <span className="appearance-option-radio" aria-hidden="true" />
                      </span>
                      <span className="appearance-option-desc">{option.description}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="settings-group">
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
                title="Diccionario local"
                description="Muestra una definición al seleccionar una sola palabra en el lector."
                checked={settings.dictionaryEnabled}
                onChange={(v) => onUpdateSettings((s) => ({ ...s, dictionaryEnabled: v }))}
              />
              <ToggleRow
                title="Ocultar libros completados"
                description="Oculta los libros marcados como completados en Inicio, Favoritos y Todos los libros."
                checked={settings.hideCompletedBooks}
                onChange={(v) => onUpdateSettings((s) => ({ ...s, hideCompletedBooks: v }))}
              />
              <ToggleRow
                title="Doble clic para modo enfoque (Windows)"
                description="Permite entrar o salir del modo enfoque haciendo doble clic en el lector en Windows/escritorio."
                checked={settings.doubleClickFocusMode}
                onChange={(v) => onUpdateSettings((s) => ({ ...s, doubleClickFocusMode: v }))}
              />
            </div>
          </>
        )}
        {settingsSection === 'folders' && (
          <>
            <h1 className="mb-5 text-xl font-semibold">Sincronización</h1>

            <div className="settings-card mb-6 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 md:p-5">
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

            <div className="settings-card mb-6 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 md:p-5">
              <div className="mb-2 text-base font-semibold">Carpeta de EPUBs</div>
              <p className="mb-3 text-xs text-[var(--text-muted)]">
                Vincula una carpeta para importar automáticamente los EPUBs que tenga dentro al abrir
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
                  Esta plataforma no soporta vincular una carpeta automáticamente. Puedes importar EPUBs manualmente.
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
            <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
              <h1 className="text-xl font-semibold">Personalización</h1>
              <button
                type="button"
                onClick={() => onOpenCustomThemeModal(DEFAULT_CUSTOM_THEME_DRAFT)}
                className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-black"
              >
                + Tema personalizado
              </button>
            </div>
            {customThemes.length > 0 && (
              <div className="settings-card mb-6 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-xs">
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
                    data-active={libraryThemeOption.id === t.id}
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
                    data-active={readerThemeOption.id === t.id && !readerFollowLibrary}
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
            <h1 className="mb-5 text-xl font-semibold">Respaldo y restauración</h1>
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
        {settingsSection === 'about' && (
          <>
            <h1 className="mb-5 text-xl font-semibold">Acerca de</h1>
            <div className="settings-card rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-5 md:p-6">
              <div className="flex items-center gap-4">
                <img
                  src={logoUrl}
                  alt="CRReader"
                  className="h-16 w-16 rounded-2xl object-cover shadow-lg"
                />
                <div>
                  <div className="text-lg font-semibold">CRReader</div>
                  <div className="text-sm text-[var(--text-muted)]">Versión {APP_VERSION}</div>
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
                    {isAndroid ? 'Android' : 'Windows'}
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
                  if (!openExternal) return;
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

              <div className="settings-card settings-card--nested mt-5 rounded-xl border border-[var(--border)]/70 bg-[var(--bg-surface)] p-4">
                <div className="text-sm font-medium">Actualizaciones</div>
                {updateSupported ? (
                  <>
                    <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
                      Busca versiones nuevas publicadas en GitHub o descarga e instala la
                      actualización automáticamente.
                    </p>
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                      <button
                        type="button"
                        onClick={() => void handleCheckUpdates()}
                        disabled={checkDisabled}
                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 sm:hover:bg-white/5"
                      >
                        <SimpleIcon
                          name="sync"
                          className={`h-4 w-4 ${updateChecking ? 'animate-spin' : ''}`}
                        />
                        {updateChecking ? 'Buscando actualizaciones…' : 'Buscar actualizaciones'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleInstallUpdate()}
                        disabled={installDisabled}
                        className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                          updateStatus === 'available' && updateInfo?.canAutoUpdate
                            ? 'bg-[var(--accent)] text-black'
                            : 'border border-[var(--border)] bg-[var(--bg-card)] sm:hover:bg-white/5'
                        }`}
                      >
                        <SimpleIcon name="download" className="h-4 w-4" />
                        {updateInstalling
                          ? updateStatus === 'downloading'
                            ? 'Descargando…'
                            : 'Actualizando…'
                          : updateStatus === 'installing' && isAndroid
                            ? 'Abrir instalador de Android'
                            : 'Actualizar automáticamente'}
                      </button>
                    </div>
                    <div
                      role="status"
                      aria-live="polite"
                      className={`mt-3 text-xs leading-5 ${updateMessageClass}`}
                    >
                      {updateMessage}
                    </div>
                    {updateStatus === 'downloading' && updatePercent !== null && (
                      <div
                        className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--bg-card)]"
                        aria-hidden="true"
                      >
                        <div
                          className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-200"
                          style={{ width: `${updatePercent}%` }}
                        />
                      </div>
                    )}
                  </>
                ) : (
                  <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
                    La comprobación y actualización automática están disponibles en la app de
                    escritorio (Windows) y en la app de Android.
                  </p>
                )}
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}