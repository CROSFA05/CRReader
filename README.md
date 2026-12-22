# CRReader - Foliate

Lector de EPUB local-first construido con React, TypeScript, Tailwind CSS y [foliate-js](https://github.com/johnfactotum/foliate-js). Funciona sin conexión, sin cuentas y sin backend. La sincronización entre dispositivos es opcional y se hace mediante un archivo JSON en una carpeta que el usuario elige (Google Drive, OneDrive, Syncthing, carpeta local, etc.).

## Características principales

- Biblioteca local con deduplicación por `SHA-256`, almacenamiento de archivos y portadas en IndexedDB y metadatos/preferencias en `localStorage`.
- Inicio (recientes, favoritos y agregados recientemente), estanterías personalizadas, filtros, búsqueda, ordenamiento y selección múltiple en lote.
- Lector EPUB paginado (1 o 2 columnas) con tipografía, márgenes, modo enfoque, índice filtrado, búsqueda en el libro con CFI exacto, subrayados en 4 colores y notas.
- 10 temas integrados + editor de temas personalizados (independientes para biblioteca y lector).
- Exportación/restauración de respaldos JSON con fusión incremental (`updatedAt` + `deletedAt`).
- Sincronización opcional entre dispositivos mediante un archivo `crreader-sync.json` (Nivel 1: al abrir la app y al cerrar un libro). Sin OAuth, sin backend, sin cuotas de API.
- Base preparada para importación de metadatos de Cantook (`src/cantookImport.ts`).

## Comandos

```bash
npm run dev        # Servidor de desarrollo
npm run lint       # Revisión con oxlint
npm run build      # Verificación de tipos y build de producción
npm run preview    # Vista previa del build
npm run test       # Ejecuta los tests una vez (vitest)
npm run test:watch # Ejecuta los tests en modo watch (vitest)