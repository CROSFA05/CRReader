# CRReader - Foliate

Lector de EPUB local-first construido con React, TypeScript, Tailwind CSS y [foliate-js](https://github.com/johnfactotum/foliate-js). Funciona sin conexión, sin cuentas y sin backend. La sincronización entre dispositivos es opcional y se hace mediante un archivo JSON guardado en una carpeta que el usuario elige (Google Drive, OneDrive, Dropbox, Syncthing, carpeta local, etc.) sincronizada por el explorador de archivos o la app de escritorio del servicio de nube.

## Características principales

- Biblioteca local con deduplicación por `SHA-256`, almacenamiento de archivos y portadas en IndexedDB y metadatos/preferencias en `localStorage`.
- Inicio (recientes, favoritos y agregados recientemente), estanterías personalizadas, filtros, búsqueda, ordenamiento (varios criterios + asc/desc) y selección múltiple en lote.
- Carpeta de EPUBs vinculada: al abrir la app importa automáticamente los `.epub` de la carpeta seleccionada (sin duplicar libros ya importados). Útil con una carpeta local o sincronizada por la nube.
- Lector EPUB paginado (1 o 2 columnas) con tipografía, márgenes, animación de página, modo enfoque, índice filtrado, búsqueda en el libro con CFI exacto, subrayados en 4 colores y notas.
- 10 temas integrados + editor de temas personalizados (independientes para biblioteca y lector).
- Exportación/restauración de respaldos JSON con fusión incremental (`updatedAt` + `deletedAt`).
- Sincronización opcional entre dispositivos mediante un archivo `crreader-sync.json` elegido por el usuario: al abrir la app, al cerrar un libro, con guardado automático en segundo plano y al cerrar/ocultar la app. Sin OAuth, sin backend, sin cuotas de API y sin integración directa con Google Drive. Se sincronizan metadatos, progreso, notas y estanterías; el EPUB se guarda en cada dispositivo y la app avisa si falta para subirlo.
- Protección contra archivos de sincronización dañados (no se sobrescriben) y respaldo del último contenido válido.
- Lector con sanitización DOMPurify en modo desplazamiento, CSP de producción, metadatos PWA y migraciones versionadas del almacenamiento local.

## Comandos

```bash
npm run dev        # Servidor de desarrollo
npm run lint       # Revisión con oxlint
npm run build      # Verificación de tipos y build de producción
npm run preview    # Vista previa del build
npm run test       # Ejecuta los tests una vez (vitest)
npm run test:watch # Ejecuta los tests en modo watch (vitest)
```

## Empaquetado

Consulta [docs/PACKAGING.md](docs/PACKAGING.md) para el puente nativo, Windows (Electron + NSIS) y Android (Capacitor + Storage Access Framework). CI ejecuta lint, tests y build en `.github/workflows/ci.yml`.