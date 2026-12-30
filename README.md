# CRReader - Foliate

Lector de EPUB local-first construido con React, TypeScript, Tailwind CSS y [foliate-js](https://github.com/johnfactotum/foliate-js). Funciona sin conexión, sin cuentas y sin backend. La sincronización entre dispositivos es opcional y se hace mediante un archivo JSON guardado en una carpeta que el usuario elige (Google Drive, OneDrive, Dropbox, Syncthing, carpeta local, etc.) que sincroniza el cliente de nube o la app de sincronización de carpetas.

## Características principales

- Biblioteca local con deduplicación por `SHA-256`, almacenamiento de archivos y portadas en IndexedDB y metadatos/preferencias en `localStorage`.
- Inicio (recientes, favoritos y agregados recientemente), estanterías personalizadas, filtros, búsqueda, ordenamiento (varios criterios + asc/desc) y selección múltiple en lote.
- Carpeta de EPUBs opcional: vincula una carpeta local o sincronizada y usa **Importar libros de carpeta** (menú de nube) o **Importar ahora** (Configuración › Sincronización) para incorporar los `.epub` nuevos sin duplicar los ya importados. La importación de carpeta es manual; no se ejecuta automáticamente al abrir la app.
- Lector EPUB paginado (1 o 2 columnas) en escritorio y modo de desplazamiento continuo en móvil. Incluye tipografía, márgenes, alineación izquierda/derecha/justificada, animación de página (fade o slide), modo enfoque, índice filtrado, búsqueda en el libro con CFI exacto, subrayados en 4 colores, notas y menú contextual de selección.
- Diccionario local sin conexión: al seleccionar una sola palabra (opcional, activable desde Ajustes) se muestra un popup con definiciones. La consulta ignora espacios accidentales y signos de puntuación alrededor de la palabra.
- 10 temas integrados + editor de temas personalizados (independientes para biblioteca y lector), y dos modos de apariencia de interfaz: **Clásico** y **Editorial**.
- Exportación/restauración de respaldos JSON con fusión incremental (`updatedAt` + `deletedAt`).
- Sincronización opcional entre dispositivos mediante un archivo `crreader-sync.json` elegido por el usuario: al abrir la app, al cerrar un libro, con guardado automático en segundo plano y al cerrar/ocultar la app. Sin OAuth, sin backend, sin cuotas de API y sin integración directa con Google Drive.
- Protección contra archivos de sincronización dañados (no se sobrescriben) y respaldo del último contenido válido.
- Lector con sanitización DOMPurify en modo desplazamiento, CSP de producción, metadatos PWA y migraciones versionadas del almacenamiento local.

## Documentación del proyecto

- [Arquitectura y guía de módulos](docs/ARQUITECTURA.md): estructura de carpetas, responsabilidades, flujos de datos, lector, almacenamiento, sincronización y puntos de extensión.
- [Empaquetado Windows y Android](docs/PACKAGING.md): puente nativo, Electron, Capacitor, SAF y permisos.
- [Lista de pruebas manuales Windows y Android](docs/PRUEBAS.md): checklist exhaustiva de biblioteca, lector, índice, temas, sincronización, respaldos y nativo.
- Código propio sin comentarios: las explicaciones se mantienen centralizadas en `docs/` y en este README.

## Requisitos y compatibilidad

- **Web/desarrollo:** Node.js 22+ recomendado y npm.
- **Sync en navegador web:** requiere File System Access API (Chrome/Edge). Firefox/Safari no soportan bien este flujo; en esos casos usa la app de Windows/Android o exporta/importa un respaldo JSON.
- **Windows (instalador):** `npm run desktop:build` genera el instalador NSIS con Electron + electron-builder.
- **Android (APK):** requiere Android SDK, JDK compatible con Gradle y Capacitor configurado. El proyecto incluye scripts para sincronizar y compilar.
- **Permisos Android:** la carpeta/archivo de sincronización se vincula mediante Storage Access Framework (SAF). El proveedor de nube debe exponer el archivo/carpeta en el selector de documentos del sistema.

## Comandos

```bash
npm run dev            # Servidor de desarrollo web
npm run lint           # Revisión con oxlint
npm run build          # Verificación de tipos y build web de producción (dist/)
npm run preview        # Vista previa del build web
npm run test           # Ejecuta los tests una vez (vitest)
npm run test:watch     # Ejecuta los tests en modo watch (vitest)

npm run desktop:dev    # Abre la app Electron (usa VITE_DEV_SERVER_URL o dist/)
npm run desktop:build  # Genera instalador Windows NSIS en release/

npm run android:sync   # Copia dist/ a la plataforma Android (Capacitor)
npm run android:build  # Build web + cap sync + Gradle assembleDebug
```

## Sincronización entre dispositivos

### Cómo funciona

CRReader no se conecta directamente a Google Drive, OneDrive ni a ningún servicio en la nube. En su lugar, guarda el estado compartido en un único archivo:

```text
crreader-sync.json
```

Ese archivo debe vivir en una carpeta que el cliente de nube o la app de sincronización replique entre tus dispositivos. La app lee y escribe el archivo directamente:

- En **Windows (Electron)** usa el selector nativo de archivos y guarda la ruta vinculada en `%APPDATA%\CRReader\sync-state.json`.
- En **Android** usa el selector de archivos del sistema (Storage Access Framework) y conserva el permiso sobre el archivo elegido, por lo que funciona con carpetas locales y con proveedores de nube que expongan SAF.
- En **navegador web** (Chrome/Edge) usa File System Access API sobre la carpeta local sincronizada por el cliente de nube.

El archivo se fusiona por registro: los metadatos y las anotaciones usan la versión más reciente según `updatedAt`, el progreso y la posición de lectura se toman del registro abierto más recientemente (`lastOpenedAt`) y las eliminaciones se propagan mediante `deletedAt`. La app hace una lectura de seguridad cada 60 segundos mientras está visible y escribe con un pequeño retraso tras cada cambio, además de al abrir, al cerrar un libro y al ocultar/cerrar la app. También puedes forzar el ciclo completo con **Sincronizar ahora**.

### Qué se sincroniza

- Libros: metadatos, título, autor, estanterías, favorito, estado y porcentaje de lectura, capítulo, posición/CFI y fechas de lectura.
- Anotaciones: subrayados, notas, colores y posición.
- Estanterías personalizadas y sus eliminaciones.

### Qué NO se sincroniza

- **Archivos EPUB ni portadas en binario.** Cada dispositivo guarda su propia copia local del EPUB. Si un libro llega por sincronización sin archivo local, la app lo indica y permite subir el EPUB en ese dispositivo (consulta [Sincronizar los archivos EPUB](#sincronizar-los-archivos-epub)).
- Temas, tamaños de letra, preferencias del lector, tamaño de carátulas, orden de la biblioteca, etc. Son ajustes por dispositivo.

### Puesta en marcha (primera vez)

1. Crea una carpeta dedicada, por ejemplo `CRReader`, dentro de tu carpeta de nube o de la carpeta compartida por Syncthing. Es recomendable separar la sincronización de los libros:
   ```text
   CRReader/
     crreader-sync.json
     Libros/            (opcional, para EPUBs)
   ```
2. En el primer dispositivo, abre **Configuración › Sincronización** (o el menú de nube de la cabecera):
   - En Windows/Escritorio pulsa **Crear archivo nuevo** y guarda el archivo dentro de la carpeta sincronizada con el nombre `crreader-sync.json`.
   - En la web (Chrome/Edge) pulsa **Crear archivo nuevo** y elige la misma ubicación.
   - En Android no existe el botón **Crear archivo nuevo**: crea primero un archivo vacío llamado `crreader-sync.json` en esa carpeta desde otro dispositivo, desde la app web del proveedor de nube o con un explorador de archivos; después pulsa **Vincular archivo de sincronización** y selecciónalo.
3. En cada dispositivo adicional pulsa **Vincular archivo existente** (Windows/Web) o **Vincular archivo de sincronización** (Android) y selecciona el **mismo** `crreader-sync.json`. La app fusionará el estado remoto con el local y escribirá el resultado.
4. Comprueba que en Configuración › Sincronización aparece el punto verde y «Vinculado a un archivo». Si quieres sincronizar en ese momento, pulsa **Sincronizar ahora**.
5. Espera a que el cliente de nube o Syncthing termine de subir el archivo antes de abrir CRReader en otro dispositivo.

> En Android, el archivo debe ser accesible a través del selector de documentos del sistema. Si tu proveedor de nube no aparece ahí o no permite leer/escribir el archivo, usa una carpeta local sincronizada por la app del proveedor o por Syncthing/FolderSync.

### Buenas prácticas y conflictos

- **No edites `crreader-sync.json` a mano.** Si el archivo está dañado o a medio sincronizar, la app no lo sobrescribe y muestra un aviso para proteger tus datos.
- **Vincula el mismo archivo, no una copia.** Si mueves, renombras o borras el archivo, la sincronización fallará. Vuelve a vincularlo en Configuración › Sincronización.
- **Evita escribir desde dos dispositivos a la vez.** La app no puede fusionar dos escrituras simultáneas si el proveedor de nube crea copias en conflicto. Acostúmbrate a pulsar **Sincronizar ahora** y esperar a que el cliente de nube/Syncthing termine antes de pasar a otro dispositivo.
- Los archivos de conflicto que generan algunos clientes (por ejemplo `crreader-sync.sync-conflict-....json` en Syncthing o «copia en conflicto» en OneDrive/Dropbox/Drive) **no se leen automáticamente**. Si aparecen, elige la versión que quieras conservar, sustitúyela por el nombre `crreader-sync.json` y vuelve a pulsar **Sincronizar ahora** o revincula el archivo.
- El cliente de nube debe tener el archivo **disponible localmente** (no solo en streaming). En Google Drive para escritorio se recomienda el modo Espejo si la carpeta se usa como carpeta de sincronización de CRReader.
- En Android, las restricciones de batería pueden retrasar la sincronización en segundo plano. Abre CRReader y pulsa **Sincronizar ahora** antes de cambiar de dispositivo; si usas Syncthing u otra app de carpeta, permite su ejecución en segundo plano.

### Sincronizar el archivo con la nube

La forma recomendada es instalar el cliente de escritorio del proveedor, sincronizar una carpeta local y guardar `crreader-sync.json` dentro de ella. La app solo ve un archivo local; el cliente de nube se encarga de replicarlo.

#### Google Drive

1. Instala **Google Drive para escritorio** en Windows y verifica que la carpeta esté disponible localmente (modo Espejo recomendado).
2. Crea una carpeta `CRReader` dentro de `Mi unidad` (por ejemplo `C:\Users\<usuario>\My Drive\CRReader` o la unidad que asigne Google Drive).
3. En CRReader (Windows) abre **Configuración › Sincronización › Crear archivo nuevo**, navega a esa carpeta y guarda `crreader-sync.json`.
   - Si empiezas por Android, crea primero un archivo vacío `crreader-sync.json` en `Mi unidad/CRReader` desde la web de Drive o desde otro dispositivo; en Android pulsa **Vincular archivo de sincronización**, elige **Drive** en el selector del sistema y selecciona el archivo.
4. En los demás dispositivos, vincula el mismo archivo: en Windows elige la ruta local dentro de la carpeta de Drive; en Android selecciona **Drive** en el selector de documentos y navega hasta `CRReader/crreader-sync.json`.
5. Tras leer o anotar, pulsa **Sincronizar ahora** y espera a que Drive muestre la subida completada antes de abrir el libro en otro dispositivo.

#### OneDrive

1. Instala **OneDrive** en Windows y mantén sincronizada la carpeta local (normalmente `C:\Users\<usuario>\OneDrive`). Evita la opción «Liberar espacio» sobre el archivo de sincronización.
2. Crea `C:\Users\<usuario>\OneDrive\CRReader`.
3. En CRReader usa **Crear archivo nuevo** en Windows y guarda `crreader-sync.json` ahí. En Android, crea el archivo vacío desde OneDrive web/otro dispositivo y vincúlalo con **Vincular archivo de sincronización** (si OneDrive aparece como proveedor en el selector de Android) o usa una carpeta local sincronizada por la app de OneDrive.
4. En cada dispositivo adicional selecciona el mismo archivo y pulsa **Sincronizar ahora** tras cada cambio.

#### Dropbox

1. Instala **Dropbox para escritorio** en Windows y espera a que la carpeta local (normalmente `C:\Users\<usuario>\Dropbox`) esté sincronizada.
2. Crea `C:\Users\<usuario>\Dropbox\CRReader` y guarda `crreader-sync.json` con **Crear archivo nuevo**.
3. En Android vincula el mismo archivo si Dropbox aparece como proveedor SAF en el selector del sistema; si no aparece, sincroniza una carpeta local con la app de Dropbox/FolderSync y vincula el archivo desde esa carpeta local.
4. Espera a que Dropbox complete la subida antes de usar el archivo en otro dispositivo.

#### Otros proveedores de nube

Funcionan igual si el proveedor ofrece un cliente de escritorio que sincronice una carpeta local (Nextcloud, pCloud, Mega, etc.) o un cliente Android con carpeta local. Guarda `crreader-sync.json` en la carpeta replicada, vincula ese archivo en cada dispositivo y evita carpetas virtuales que no descarguen el archivo bajo demanda.

### Sincronizar carpetas locales o con Syncthing

Puedes prescindir de la nube y sincronizar directamente una carpeta local entre Windows y Android con Syncthing u otra app de sincronización bidireccional.

#### Syncthing (Windows + Android)

1. Instala Syncthing en Windows (Syncthing o Syncthing Tray) y en Android un cliente compatible (por ejemplo Syncthing-Fork). Empareja ambos dispositivos mediante el ID de dispositivo.
2. En uno de los dispositivos crea una carpeta `CRReader` (por ejemplo `C:\Users\<usuario>\Syncthing\CRReader` en Windows o `Documents/CRReader` en Android) y compártela con el otro dispositivo desde la interfaz de Syncthing. Acepta la carpeta compartida en el segundo dispositivo.
3. En Windows, crea `crreader-sync.json` dentro de esa carpeta con **Configuración › Sincronización › Crear archivo nuevo**. Si prefieres empezar en Android, crea primero el archivo vacío desde un explorador de archivos o desde Windows y luego vincúlalo en Android.
4. En Android abre **Configuración › Sincronización › Vincular archivo de sincronización** y elige `crreader-sync.json` dentro de la carpeta de Syncthing usando el selector de archivos local. En Windows vincula la ruta local equivalente.
5. Verifica que Syncthing muestre la carpeta como **Up to date** en ambos equipos. Al leer o anotar en un dispositivo, pulsa **Sincronizar ahora**, espera a que Syncthing replique el archivo y luego ábrelo o pulsa **Sincronizar ahora** en el otro.
6. Si Syncthing crea un archivo `crreader-sync.sync-conflict-....json`, no lo usa la app: decide qué versión conservar, cópiala sobre `crreader-sync.json`, espera la sincronización y pulsa **Sincronizar ahora**.
7. En Android desactiva la optimización de batería para Syncthing si quieres que sincronice en segundo plano; aun así, abrir CRReader y pulsar **Sincronizar ahora** es la forma más fiable de forzar el intercambio.

#### Otras apps para sincronizar carpetas locales

- **Resilio Sync** funciona de forma similar a Syncthing: comparte una carpeta `CRReader`, guarda el archivo dentro y vincula esa ruta en CRReader en cada equipo.
- **FolderSync / Autosync (Android)** puede sincronizar una carpeta local de Android con SMB, WebDAV, FTP, Google Drive, OneDrive, etc. Configura una sincronización **bidireccional** de la carpeta `CRReader`, deja que la app copie `crreader-sync.json` a una carpeta local accesible (por ejemplo `Documents/CRReader`) y vincula ese archivo local desde CRReader.
- **Carpeta de red/SMB montada en Windows:** puedes mapear la unidad y elegir `crreader-sync.json` en ella, pero la unidad debe estar conectada cuando CRReader lea o escriba. Si se desconecta, la sincronización fallará hasta recuperar el acceso; es más estable una carpeta local replicada por un cliente de sincronización.
- No uses sincronizaciones de un solo sentido o «espejo» que puedan borrar `crreader-sync.json` en el otro extremo; usa sincronización bidireccional y espera a que termine antes de cambiar de dispositivo.

## Sincronizar los archivos EPUB

El archivo `crreader-sync.json` **no contiene los EPUB**, solo metadatos, progreso, notas y estanterías. Para tener los mismos libros en varios dispositivos tienes dos opciones:

1. **Copia manual:** copia el `.epub` a cada dispositivo e impórtalo con **Importar EPUBs** (cabecera o Configuración › Sincronización › Importar libros).
2. **Carpeta compartida de EPUBs:** coloca los `.epub` en una carpeta sincronizada (por ejemplo `CRReader/Libros` en Drive, OneDrive, Dropbox o Syncthing). En cada dispositivo:
   - Abre **Configuración › Sincronización › Carpeta de EPUBs** y pulsa **Seleccionar carpeta**; elige esa carpeta (en Android se usa el selector SAF y en Windows el diálogo de carpetas).
   - Pulsa **Importar libros de carpeta** en el menú de nube de la cabecera o **Importar ahora** en Configuración. La importación es manual: no se ejecuta sola al abrir la app.
   - Los libros ya importados se omiten por hash; si un libro llegó por sincronización sin su EPUB local, la importación completa el archivo y la portada sin perder el progreso.
   - CRReader guarda una copia local del EPUB en IndexedDB tras importarlo; borrar el archivo de la carpeta de nube no borra el libro ya importado.

## Respaldo y restauración JSON

Además de la sincronización por archivo, la app permite exportar/restaurar un respaldo JSON desde la configuración:

- **Exportar:** genera un JSON con el estado de la biblioteca (metadatos, progreso, notas, estanterías, etc.).
- **Restaurar/importar:** fusiona el respaldo con los datos locales usando `updatedAt`/`deletedAt` para evitar pisar cambios recientes.
- Úsalo como copia de seguridad manual o para migrar datos cuando no quieras usar una carpeta sincronizada.

## Solución de problemas de sincronización

- **«No vinculado» o el archivo ya no existe:** el archivo se movió, renombró o borró, o el permiso de Android se revocó. Vuelve a vincularlo desde Configuración › Sincronización.
- **«No se pudo sincronizar en segundo plano» en Android:** puede ser falta de conexión o que el proveedor SAF no responda temporalmente. Abre la app del proveedor, comprueba la conexión y pulsa **Sincronizar ahora**. Si el error persiste, vuelve a vincular el archivo.
- **«Archivo dañado o incompleto»:** la app no lo sobrescribe. Restaura una copia válida o crea un archivo nuevo y vuelve a vincularlo. En Windows hay un respaldo del último contenido válido en `%APPDATA%\CRReader\backups\crreader-sync.backup.json`.
- **Los libros aparecen en el otro dispositivo pero no se pueden abrir:** es normal si el EPUB no está en ese dispositivo; impórtalo o vuelve a importar la carpeta de EPUBs.
- **Los cambios no aparecen inmediatamente en el otro dispositivo:** espera a que el cliente de nube/Syncthing termine de replicar el archivo; la app revisa cambios cada 60 segundos estando visible, o al instante con **Sincronizar ahora**.

## Privacidad

- CRReader no usa cuentas, backend ni telemetría.
- Los libros, portadas, progreso y notas se guardan localmente en el dispositivo.
- `crreader-sync.json` contiene metadatos de lectura/notas/estanterías (no los EPUBs). Si lo guardas en una nube, quedará sujeto a la seguridad de ese proveedor; usa una carpeta privada y no lo compartas públicamente.

## Empaquetado

Consulta [docs/PACKAGING.md](docs/PACKAGING.md) para el puente nativo, Windows (Electron + NSIS) y Android (Capacitor + Storage Access Framework). CI ejecuta lint, tests y build en `.github/workflows/ci.yml`.

## Licencia

Este proyecto está distribuido bajo la licencia **MIT**. Consulta el archivo [LICENSE](LICENSE) para los términos completos.
