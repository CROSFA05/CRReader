# Empaquetado de CRReader (Windows `.exe` y Android `.apk`)

La app web se compila a `dist/` con `npm run build`. La sincronización entre dispositivos usa un archivo JSON elegido por el usuario (`crreader-sync.json`) y puede vivir en una carpeta de Google Drive, OneDrive, Dropbox, Syncthing o similar. El componente nativo solo aporta un puente para elegir/leer/escribir ese archivo sin depender de File System Access API.

## Contrato del puente nativo

`src/sync/NativeBridgeAdapter.ts` detecta `window.CRReaderNative` al arrancar. Si existe, se usa en lugar de `BrowserFsAdapter`. El objeto debe exponer:

| Método | Firma | Descripción |
| --- | --- | --- |
| `pickSyncFile` | `(options?: { create?: boolean }) => Promise<{ name?: string } \| null>` | Abre selector para vincular un archivo existente o crear uno nuevo. `null`/vacío si se cancela. |
| `readSyncFile` | `() => Promise<string \| null>` | Devuelve el contenido UTF-8 o `null` si no hay archivo. |
| `writeSyncFile` | `(content: string) => Promise<void>` | Escribe el JSON de sincronización. |
| `unlinkSyncFile` | `() => Promise<void>` | Desvincula el archivo (no lo borra). |
| `describeSyncFile` | `() => Promise<{ name: string; lastModified?: number } \| null>` | Indica si hay archivo vinculado. |
| `backupSyncFile` | `(content: string) => Promise<void>` | Respaldo best-effort del último contenido válido. |

La app nunca sobrescribe un archivo de sincronización que no pueda parsear: `syncOps.ts` devuelve `error: 'invalid-remote'` y muestra un aviso al usuario.

## Windows (Electron)

Ya están incluidos `electron/main.cjs`, `electron/preload.cjs` y `electron-builder.yml`. El proceso principal implementa los diálogos nativos y la lectura/escritura atómica del archivo de sincronización; el preload expone `window.CRReaderNative`.

```bash
npm install
npm install -D electron electron-builder
# Desarrollo de escritorio (con `npm run dev` en otra terminal y VITE_DEV_SERVER_URL=http://localhost:5173)
npm run desktop:dev
# Instalador NSIS en release/
npm run desktop:build
```

Notas:

- `vite.config.ts` usa `base: './'` para que `dist/index.html` funcione con `file://`.
- La ventana de escritorio tiene un ancho mínimo de 784 px (768 px de contenido) para que nunca se active la interfaz móvil/Android al reducirla. El alto mínimo es de 420 px.
- El icono de la app está en `build/icon.ico` (Windows), `public/icon-192.png`, `public/icon-512.png`, `public/icon-maskable-512.png`, `public/apple-touch-icon.png` y `public/favicon.ico` (web/PWA). `electron-builder` toma automáticamente `build/icon.ico`.
- El archivo de configuración del puente se guarda en `%APPDATA%/CRReader/sync-state.json`; el respaldo del último sync válido en `%APPDATA%/CRReader/backups/crreader-sync.backup.json`.
- Para firmar el `.exe`, configura `CSC_LINK`/`CSC_KEY_PASSWORD` (o un certificado en `build/`) antes de `desktop:build`.
- `electron/updater.cjs` implementa las actualizaciones de **Configuración > Acerca de**. Consulta la última release estable de GitHub (`CROSFA05/CRReader`), compara la versión con `package.json`/`app.getVersion()` y, si hay una nueva, descarga el asset `CRReader-<versión>-setup.exe` en la carpeta temporal, verifica tamaño y SHA-256 (cuando GitHub expone `digest`) y lo ejecuta en silencio con `/S --updated --force-run`. La app se cierra para que NSIS complete la instalación y vuelva a abrir la versión nueva. La release debe publicarse como latest (no borrador ni prerelease) con el instalador adjunto.

## Android (Capacitor + Storage Access Framework)

1. Instala Capacitor y añade la plataforma Android:

   ```bash
   npm install @capacitor/core @capacitor/cli @capacitor/android
   npx cap init CRReader com.crreader.app --web-dir dist
   npm run build
   npx cap add android
   ```

2. Copia `docs/native/android/SyncFilePlugin.kt` y `docs/native/android/AppUpdaterPlugin.kt` a `android/app/src/main/java/com/CROsFa05/CRReader/` (o al paquete `applicationId` que uses).

   El icono de Android está preparado en `resources/icon.png` (1024×1024). Puedes generar los mipmaps con `npx @capacitor/assets generate --android` o copiarlo manualmente en `android/app/src/main/res/mipmap-*/ic_launcher.png` (y sus variantes round/foreground) desde Android Studio.

3. Registra el plugin en `MainActivity`:

   ```java
   package com.crreader.app;

   import android.os.Bundle;
   import com.getcapacitor.BridgeActivity;

   public class MainActivity extends BridgeActivity {
     @Override
     public void onCreate(Bundle savedInstanceState) {
       registerPlugin(SyncFilePlugin.class);
       registerPlugin(AppUpdaterPlugin.class);
       super.onCreate(savedInstanceState);
     }
   }
   ```

4. El puente JS ya está en `src/nativeBridge.ts` (importado desde `src/main.tsx` antes de `createRoot`): expone `window.CRReaderNative` solo en plataforma nativa (en Electron no sobrescribe el preload), abre enlaces externos con `@capacitor/browser` y traduce el botón atrás de Android al evento `crreader:android-back` (la app cierra menús/lector o vuelve a Inicio; si nadie lo maneja, la app se cierra). Requiere `@capacitor/app` y `@capacitor/browser` instalados. Equivalente manual:

   ```ts
   import { registerPlugin } from '@capacitor/core';

   const SyncFile = registerPlugin<{
     pickSyncFile(o: { create: boolean }): Promise<{ name?: string } | null>;
     readSyncFile(): Promise<{ content: string | null }>;
     writeSyncFile(o: { content: string }): Promise<void>;
     unlinkSyncFile(): Promise<void>;
     describeSyncFile(): Promise<{ name?: string; lastModified?: number }>;
     backupSyncFile(o: { content: string }): Promise<void>;
     pickEpubFolder(): Promise<{ name?: string } | null>;
     describeEpubFolder(): Promise<{ name?: string }>;
     unlinkEpubFolder(): Promise<void>;
     listEpubFolder(): Promise<{ files: Array<{ name: string; uri: string; lastModified?: number; size?: number }> }>;
     readEpubFolderFile(o: { uri: string; name?: string }): Promise<{ name: string; dataBase64: string }>;
   }>('SyncFile');

   (window as unknown as { CRReaderNative: unknown }).CRReaderNative = {
     pickSyncFile: async (options?: { create?: boolean }) => {
       const picked = await SyncFile.pickSyncFile({ create: Boolean(options?.create) });
       return picked && picked.name ? { name: picked.name } : null;
     },
     readSyncFile: async () => (await SyncFile.readSyncFile()).content ?? null,
     writeSyncFile: (content: string) => SyncFile.writeSyncFile({ content }),
     unlinkSyncFile: () => SyncFile.unlinkSyncFile(),
     describeSyncFile: async () => {
       const info = await SyncFile.describeSyncFile();
       return info && info.name ? info : null;
     },
     backupSyncFile: (content: string) => SyncFile.backupSyncFile({ content }),
     pickEpubFolder: async () => {
       const picked = await SyncFile.pickEpubFolder();
       return picked && picked.name ? { name: picked.name } : null;
     },
     describeEpubFolder: async () => {
       const info = await SyncFile.describeEpubFolder();
       return info && info.name ? { name: info.name } : null;
     },
     unlinkEpubFolder: () => SyncFile.unlinkEpubFolder(),
     listEpubFolder: async () => (await SyncFile.listEpubFolder()).files ?? [],
     readEpubFolderFile: (file) => SyncFile.readEpubFolderFile({ uri: file.uri ?? '', name: file.name }),
   };
   ```

   Instala `@capacitor/core`, `@capacitor/app` y `@capacitor/browser` como dependencias de la app. El código solo debe ejecutarse en entorno Android; en la web se deja que `BrowserFsAdapter` actúe.

5. Sincroniza y compila:

   ```bash
   npm run build
   npx cap sync android
   cd android
   gradlew.bat assembleDebug
   # APK de depuración en android/app/build/outputs/apk/debug/app-debug.apk
   ```

   Para release: `gradlew.bat assembleRelease` o `bundleRelease` con tu keystore configurada en `android/app/build.gradle` / `android/gradle.properties` (`RELEASE_STORE_FILE`, `RELEASE_STORE_PASSWORD`, `RELEASE_KEY_ALIAS`, `RELEASE_KEY_PASSWORD`). No subas la keystore ni contraseñas al repositorio.

- El plugin usa `ACTION_OPEN_DOCUMENT` / `ACTION_CREATE_DOCUMENT` y guarda el URI con permiso persistente, así funciona con archivos locales y con proveedores de nube que expongan SAF (Drive, OneDrive, Dropbox, etc.).
- Si el proveedor (Drive, etc.) no responde o el archivo/carpeta se mueve o borra, Android devuelve *FileNotFound* («A requested file or directory could not be found…»). Ese error **no** borra el vínculo (puede ser transitorio: sin conexión): la app deja de reintentar en esa sesión y lo reintenta al reiniciar. Solo un `SecurityException` (permiso revocado) limpia el URI guardado. Si el fallo persiste en cada inicio, vuelve a vincular en **Configuración > Sincronización**. Tras actualizar el plugin hay que recompilar el APK.
- Si el proveedor de nube no actualiza el archivo en segundo plano, la app sincroniza al abrir, al cerrar un libro, con debounce tras cambios y al ocultar/cerrar la app (`pagehide`, `beforeunload`, `visibilitychange`).

### Actualizaciones en Android

- `android/app/build.gradle` toma `versionName` de `package.json` y calcula `versionCode` como `major * 10000 + minor * 100 + patch` (por ejemplo `1.3.6` → `10306`). Sube la versión en `package.json` antes de compilar una release.
- `AppUpdaterPlugin` consulta la última release estable de GitHub, elige el asset `.apk` (preferentemente `CRReader-<versión>.apk`), lo descarga en `cacheDir/updates` mostrando progreso, verifica tamaño y SHA-256 si existe `digest`, y abre el instalador de Android mediante `FileProvider` (`${applicationId}.fileprovider`).
- El manifiesto debe declarar `android.permission.REQUEST_INSTALL_PACKAGES`. La primera vez Android puede pedir activar «Instalar apps desconocidas» para CRReader; el plugin abre esa pantalla y la app muestra el aviso correspondiente. Android siempre muestra una confirmación antes de instalar.
- Para que una actualización instale sobre la app existente, el APK nuevo debe estar firmado con la misma keystore que el anterior y tener un `versionCode` mayor. Publica el APK en la misma release de GitHub que el instalador de Windows.
- La comprobación y descarga usan el puente nativo (`AppUpdater` en Android, IPC en Electron) porque la CSP de producción bloquea peticiones de red desde el renderer. En la web solo se muestra un aviso de que no está disponible.

## Verificación previa

```bash
npm run lint
npm test
npm run build
```

El workflow `.github/workflows/ci.yml` ejecuta estos tres comandos en cada push/PR.
