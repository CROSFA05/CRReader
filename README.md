# CRReader - Foliate

Lector web de EPUB construido con React, TypeScript, Tailwind CSS y [foliate-js](https://github.com/johnfactotum/foliate-js).

## Características principales

- Biblioteca local con deduplicación por `SHA-256`, almacenamiento de archivos y portadas en IndexedDB y metadatos/preferencias en `localStorage`.
- Inicio (recientes, favoritos y agregados recientemente), estanterías personalizadas, filtros, búsqueda, ordenamiento y selección múltiple en lote.
- Lector EPUB paginado (1 o 2 columnas) con tipografía, márgenes, modo enfoque, índice filtrado, búsqueda en el libro con CFI exacto, subrayados en 4 colores y notas.
- 10 temas integrados + editor de temas personalizados (independientes para biblioteca y lector).
- Exportación/restauración de respaldos JSON con fusión incremental (`updatedAt` + `deletedAt`).
- Base preparada para sincronización con Google Drive (`DriveSyncAdapter`) e importación de metadatos de Cantook (`src/cantookImport.ts`).

## Comandos

```bash
npm run dev      # Servidor de desarrollo
npm run lint     # Revisión con oxlint
npm run build    # Verificación de tipos y build de producción
npm run preview  # Vista previa del build
```

## Estructura de `src/`

- `components/`: Vistas y componentes de UI (`AppHeader`, `LibrarySidebar`, `BookGrid`, `HomeView`, `SettingsView`, `LibraryModals`, `BulkSelectionBar`, `LibraryContextMenu`, `ReaderOverlays`, `Icons`).
- `constants/appConfig.ts`: Configuración por defecto, temas, fuentes y tipos compartidos.
- `hooks/useDismissOutside.ts`: Hook para cerrar menús/paneles al hacer clic fuera o pulsar `Escape`.
- `FoliateReaderStage.tsx`: Integración con `foliate-js` (renderizado, búsqueda, anotaciones, progreso unificado).
- `storage.ts`: Persistencia en `localStorage` e `IndexedDB`, más utilidades de merge incremental.
- `epubEngine.ts`: Extracción de metadatos, portada y texto para la importación de EPUBs.
- `cantookImport.ts`: Fusión de metadatos y notas importadas desde JSON de Cantook.
