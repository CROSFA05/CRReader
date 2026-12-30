# Arquitectura de CRReader

Guía para entender cómo está organizado el proyecto, cómo fluyen los datos y dónde tocar según la función que quieras cambiar. El código propio no lleva comentarios: toda la documentación vive en `docs/` y en el `README.md`.

## Visión general

CRReader es una SPA de React + TypeScript + Vite que funciona sin backend. Se empaqueta de tres formas:

| Destino | Entrada | Notas |
| --- | --- | --- |
| Web / PWA | `index.html` → `src/main.tsx` | Usa File System Access API para sincronización si el navegador lo permite. |
| Windows | `electron/main.cjs` + `electron/preload.cjs` | Electron carga `dist/index.html`; el preload expone `window.CRReaderNative`. |
| Android | Capacitor + `android/` | `MainActivity.java`, `SyncFilePlugin.kt` y `src/nativeBridge.ts` conectan el WebView con el sistema. |

Principios:

- **Local-first:** los EPUB, portadas y metadatos viven en el dispositivo. No hay cuentas, backend ni telemetría.
- **Sincronización por archivo:** `crreader-sync.json` es el único estado compartido; el cliente de nube o Syncthing replica el archivo.
- **Un solo lector, dos motores:** `FoliateReaderStage.tsx` orquesta el lector de foliate-js; `ScrolledReader.tsx` implementa el modo de desplazamiento continuo.
- **Dependencias nativas desacopladas:** el resto de la app solo conoce interfaces (`SyncFileAdapter`, `EpubFolderAdapter`, `window.CRReaderNative`).

## Mapa de carpetas

```text
CRReader/
├─ src/
│  ├─ main.tsx                    Punto de entrada: migraciones, puente nativo y montaje de React.
│  ├─ App.tsx                     Estado global, biblioteca, importación, sincronización y composición de vistas.
│  ├─ types.ts                    Tipos compartidos (libros, anotaciones, ajustes, temas).
│  ├─ storage.ts                  Persistencia en localStorage, IndexedDB, respaldos y migraciones.
│  ├─ FoliateReaderStage.tsx      Lector paginado/scroll con foliate-js, búsqueda, enlaces y progreso.
│  ├─ ScrolledReader.tsx          Render HTML y scroll continuo por capítulos.
│  ├─ BookCover.tsx               Portada o portada generada determinista.
│  ├─ externalLinks.ts            Apertura segura de enlaces externos.
│  ├─ nativeBridge.ts             Registro de plugins Capacitor y eventos de Android.
│  ├─ readerHighlightStyles.ts    CSS de subrayados para el iframe del lector.
│  ├─ index.css                   Tokens de temas, utilidades y estilos globales.
│  ├─ constants/appConfig.ts      Valores por defecto, temas integrados, tamaños y claves de ajustes.
│  ├─ books/epubMetadata.ts       Extracción de metadatos y portada desde el EPUB importado.
│  ├─ components/                 Vistas y piezas de UI reutilizables.
│  ├─ hooks/                      Hooks de biblioteca, temas, importación, sync, toasts, cierre fuera y accesibilidad.
│  ├─ sync/                       Motores de sincronización, carpetas EPUB y adaptadores.
│  └─ foliate-js/                 Vendored de terceros; no se modifican sus comentarios ni su licencia.
├─ electron/                      Proceso principal y preload de Windows.
├─ android/                       Proyecto Capacitor y plugin SAF propio.
├─ docs/                          Documentación de arquitectura, empaquetado y pruebas manuales.
├─ public/                        Iconos, manifest PWA y recursos estáticos.
├─ vite.config.ts                 Build, CSP de producción y chunks de vendor.
└─ package.json                   Scripts y dependencias.
```

## Responsabilidades por módulo

### `src/App.tsx` y hooks extraídos

`App.tsx` coordina la aplicación y compone la interfaz: cabecera, sidebar, inicio, biblioteca, ajustes y overlays del lector. El estado y los flujos principales se delegan en hooks cohesivos:

- `useLibraryStore`: libros, portadas, estanterías, anotaciones, temas personalizados y persistencia con debounce.
- `useLibraryView`: filtros, orden, búsqueda, selección múltiple, listas derivadas y navegación de biblioteca.
- `useThemePreferences`: tema de biblioteca y del lector, temas personalizados y variables CSS.
- `useBookImport`: importación de EPUB, deduplicación por hash, extracción de metadatos/portada y persistencia.
- `useEpubFolder`: vinculación y escaneo manual de la carpeta de EPUBs.
- `useSyncController`: vincular/desvincular `crreader-sync.json`, pull periódico, cola de escritura y bloqueo ante errores de permiso/enlace.
- `books/epubMetadata.ts`: extracción de título, autor, descripción, géneros y portada desde `foliate-js`.
- `useToasts`, `useDismissOutside`, `useModalA11y`: avisos, cierre de menús y accesibilidad de modales.

`App.tsx` conserva el estado del lector activo, la ubicación de lectura en vivo, el menú contextual del lector y los manejadores de eventos que conectan los hooks con los componentes. Las vistas pesadas se cargan de forma diferida: `FoliateReaderStage` y `SettingsView` usan `React.lazy` + `Suspense`.

### `src/components/`

| Archivo | Responsabilidad |
| --- | --- |
| `AppHeader.tsx` | Cabecera responsive, búsqueda, menú de nube y acciones de biblioteca. |
| `HomeView.tsx` | Pantalla de inicio con recientes, favoritos y añadidos. |
| `BookGrid.tsx` | Cuadrícula incremental de carátulas, selección múltiple y pulsación larga. |
| `LibrarySidebar.tsx` | Navegación lateral en escritorio y barra inferior en móvil. |
| `LibraryContextMenu.tsx` | Menú contextual de un libro. |
| `LibraryModals.tsx` | Modales de información, edición, importación Cantook y editor de temas. |
| `ReaderOverlays.tsx` | Menú de selección del lector, índice/notas, búsqueda y popover de diseño. |
| `SettingsView.tsx` | Secciones de configuración: apariencia, lector, temas, sincronización, datos y acerca de. |
| `BulkSelectionBar.tsx` | Acciones en lote cuando hay libros seleccionados. |
| `Toast.tsx` e `Icons.tsx` | Avisos y conjunto de iconos SVG. |

### Lector

`FoliateReaderStage.tsx` recibe el EPUB como `ArrayBuffer`, crea el libro con `foliate-js`, monta `<foliate-view>` y escucha eventos como `relocate`, `load`, `external-link` y `draw-annotation`.

- **Paginado:** delega la paginación en foliate-js; usa `detail.fraction` para el progreso exacto y `page`/`pages` para la información del capítulo.
- **Índice exacto:** una segunda vista `foliate-view` oculta, con el mismo tamaño, atributos de paginador y CSS de documento que la vista visible, recorre las secciones para acumular `detail.pages` reales y resuelve la página de cada ancla con `detail.page`. El resultado se emite por `onReady` y se conserva al alternar entre paginado y scroll; si el libro es de maquetación fija o no hay paginador, el índice se emite sin números de página.
- **Scroll:** oculta `<foliate-view>`, renderiza las secciones con `ScrolledReader`, carga capítulos secuenciales y calcula el progreso con tamaños de sección.
- **Anotaciones:** crea overlays de subrayado/nota y traduce selecciones a CFI.
- **Búsqueda:** recorre capítulos con el buscador de foliate-js y expone resultados con CFI.
- **Diccionario local:** si `dictionaryEnabled` está activo y la selección es una sola palabra, `dictionaryLookup.ts` normaliza la consulta (minúsculas, espacios accidentales y signos de puntuación alrededor) y pide definiciones al puente nativo (`window.CRReaderNative.lookupDictionary`) o al endpoint de desarrollo `/__dict/lookup`. La base SQLite local se sirve como recurso local y no se versiona (`resources/dict`, `android/app/src/main/assets/dict/`).
- **Entrada:** detecta toques, swipes y pulsaciones sin interferir con selección de texto ni con el menú de Android.
- **Enfoque:** muestra/oculta controles y barra inferior según `focusMode`, `isMobile` y los ajustes.

`ScrolledReader.tsx` convierte el contenido de cada capítulo a HTML seguro con DOMPurify, gestiona la carga incremental, resuelve enlaces internos, conserva la posición por CFI y reporta ubicación al padre. Normaliza el estado de secciones al cambiar de libro durante el render (sin efectos de reseteo) y usa un `IntersectionObserver`/ventana de precarga para liberar secciones lejanas.


El pie del lector se unifica entre paginado y scroll: ambos respetan `readerShowFooter`, `footerPrimaryMode` y toggles `footerShow*`. En scroll se calculan paginas del capitulo por viewport para mostrar pagina actual/total y paginas restantes. El menu de diseno (`ReaderDesignPopover`) expone estos ajustes en el bottom sheet movil.
### Almacenamiento

`src/storage.ts` concentra la persistencia:

- **localStorage:** libros, estanterías, anotaciones, temas personalizados, ajustes, tipografía, preferencias de orden/tamaño/rail, último sync y `deviceId`.
- **IndexedDB (`crreader_crreader_db`):** binarios EPUB y portadas por hash.
- **Migraciones:** `runStorageMigrations()` actualiza versiones antiguas al arrancar.
- **Respaldos:** `parseBackupPayload` y `mergeBackupState` fusionan JSON exportado con el estado local.
- **Demo:** los registros de demo antiguos se detectan y eliminan con helpers de `syncEngine`.

### Sincronización

```text
App.tsx
  └─ syncOps.syncFromFile / writeSyncFile
       ├─ SyncFileAdapter (BrowserFsAdapter | NativeBridgeAdapter)
       └─ syncEngine (mergeEntityRecords, mergeBookRecords, mergeThemePrefs)
```

- `sync/syncOps.ts`: construye el payload, parsea JSON, fusiona y aplica el estado. Si el remoto está dañado devuelve `invalid-remote` y no escribe.
- `sync/syncEngine.ts`: reglas de fusión. Metadatos por `updatedAt`, progreso por `lastOpenedAt` más reciente y borrados por `deletedAt`.
- `sync/BrowserFsAdapter.ts`: File System Access API.
- `sync/NativeBridgeAdapter.ts`: usa `window.CRReaderNative` en Electron y Android.
- `sync/epubFolder.ts`: lectura manual de una carpeta sincronizada de EPUBs.

### Puente nativo

- `src/nativeBridge.ts` registra el plugin `SyncFile` de Capacitor y expone `window.CRReaderNative`.
- `electron/main.cjs` implementa diálogos, lectura/escritura atómica, respaldo del último sync válido y selección de carpeta.
- `electron/preload.cjs` expone la API al renderer con `contextIsolation`.
- `android/app/src/main/java/.../SyncFilePlugin.kt` usa Storage Access Framework para permisos persistentes sobre el archivo de sync y la carpeta de EPUBs.
- `MainActivity.java` registra el plugin y desactiva el ActionMode nativo para que la selección use el menú propio.

## Flujos clave

### Importar un EPUB

1. El usuario elige archivos (`input` o Capacitor).
2. Se calcula SHA-256; si ya existe el hash se omite o se actualiza.
3. Se guarda el binario en IndexedDB.
4. `makeBook` de foliate-js extrae título, autor, descripción, géneros y portada.
5. Se crea `BookRecord` con `shelves: []`, fechas y valores por defecto.
6. Se persiste en localStorage y se actualiza la UI.

### Abrir un libro

1. `openBook` carga el binario desde IndexedDB.
2. Si faltan metadatos/portada, intenta repararlos desde el archivo.
3. Se actualiza `lastOpenedAt` y se fija el libro activo.
4. `FoliateReaderStage` restaura CFI/capítulo y emite ubicación al padre.
5. `App` guarda progreso, CFI y capítulo con debounce y al cerrar/ocultar.

### Anotar o buscar

1. El lector captura selección o consulta.
2. Genera CFI/resumen y abre el menú contextual o el drawer.
3. `App` persiste `AnnotationRecord` en localStorage.
4. Al reapuntar un libro, `FoliateReaderStage` redibuja overlays por CFI.

### Sincronizar

1. Se elige o crea `crreader-sync.json`.
2. `syncFromFile` lee el remoto, lo compara con el payload local y fusiona.
3. Se aplica el estado fusionado y se escribe el archivo con `stableStringify`.
4. Se repite cada 60 segundos si la UI está visible, al cerrar libro/app y al usar **Sincronizar ahora**.
5. Errores de permiso o enlace perdido bloquean reintentos hasta una acción manual.

## Datos y ajustes

- `BookRecord`: identidad por `bookHash`; incluye título, autor, descripción, géneros, estanterías, favorito, progreso, capítulo, CFI, completado y marcas de tiempo.
- `AnnotationRecord`: subrayados y notas ligados a `bookHash` + CFI.
- `ReaderTypography`: fuente, tamaño, márgenes, interlineado, alineación, flujo, columnas y copia.
- `CRReaderSettings`: comportamiento de biblioteca, lector, barra inferior, sincronización, temas, modo de apariencia (`classic`/`editorial`) y diccionario local.
- `CustomTheme`: paleta de 7 colores con id/nombre y fechas de sync.

Los valores por defecto y las opciones válidas están en `src/constants/appConfig.ts` y `src/types.ts`.

## Temas y estilos

- `index.css` define variables CSS (`--bg-app`, `--bg-surface`, `--accent`, etc.) y temas integrados.
- Las paletas se aplican con variables en `document.documentElement`; biblioteca y lector pueden tener temas independientes.
- La apariencia de interfaz se controla con `data-appearance` (`classic` o `editorial`) y `appearance.ts`; los valores antiguos `modern` se normalizan a `editorial`.
- El estilo base/Clásico se apoya en utilidades Tailwind y componentes compartidos; la apariencia Editorial añade overrides específicos bajo `:root[data-appearance='editorial']` sin modificar el baseline clásico.
- Tailwind CSS v4 se integra mediante `@tailwindcss/vite`.
- La barra de progreso, overlays y diálogos usan clases utilitarias y variables para respetar el tema activo.

## Build y optimización

- `vite.config.ts` inyecta una CSP estricta solo en producción.
- `build.rolldownOptions.output.codeSplitting` separa `react-vendor`, `sanitize-vendor` y `capacitor-vendor` para mejorar caché y carga paralela.
- `FoliateReaderStage` y `SettingsView` son chunks diferidos.
- La cuadrícula renderiza por lotes incrementales; las portadas usan `loading="lazy"`.
- Búsqueda y persistencia usan debounce/timeouts para no bloquear la lectura.
- El andamiaje de foliate-js se carga de forma dinámica solo al importar o abrir libros.

## Dónde tocar según la tarea

| Quiero cambiar… | Archivo principal |
| --- | --- |
| Navegación, biblioteca, menús | `src/App.tsx`, `src/components/LibrarySidebar.tsx`, `AppHeader.tsx` |
| Carátulas o selección | `src/components/BookGrid.tsx`, `HomeView.tsx`, `BulkSelectionBar.tsx` |
| Modal de información o edición | `src/components/LibraryModals.tsx` |
| Ajustes y Personalización | `src/components/SettingsView.tsx`, `src/types.ts`, `src/constants/appConfig.ts` |
| Apariencia de interfaz | `src/index.css`, `src/appearance.ts`, `src/constants/appConfig.ts`, `src/components/SettingsView.tsx` |
| Paginado, scroll, progreso | `src/FoliateReaderStage.tsx`, `src/ScrolledReader.tsx` |
| Anotaciones, índice, búsqueda | `src/FoliateReaderStage.tsx`, `src/components/ReaderOverlays.tsx` |
| Diccionario local | `src/dictionaryLookup.ts`, `src/App.tsx`, `src/components/ReaderOverlays.tsx`, puente nativo / endpoint de desarrollo |
| Persistencia y migraciones | `src/storage.ts` |
| Sincronización | `src/sync/syncOps.ts`, `syncEngine.ts`, adaptadores |
| Windows / Android nativo | `electron/`, `android/`, `src/nativeBridge.ts` |
| Empaquetado y permisos | `docs/PACKAGING.md` |

## Convenciones del proyecto

- El código propio se mantiene sin comentarios; las explicaciones van en esta documentación.
- Los módulos de terceros en `src/foliate-js/` conservan su código y licencia original.
- Los textos de UI y documentación están en español.
- Los cambios deben pasar `npm run build`, `npm run lint` y `npm run test`.
- Antes de publicar una versión, ejecutar la lista manual de [docs/PRUEBAS.md](PRUEBAS.md) en Windows y Android.
- No se versiona ni se modifica `crreader-sync.json`.
