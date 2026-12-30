# Pruebas manuales (Windows y Android)

Lista exhaustiva para validar los cambios sin romper funciones existentes. No ejecutar en dispositivos reales por el agente; validar manualmente.

## Preparación
- [ ] Confirmar que `crreader-sync.json` no fue modificado ni agregado al commit.
- [ ] Verificar versión/app abre en Windows (Electron/web dev) y Android (Capacitor).
- [ ] Tener al menos 2 EPUB con TOC, capítulos largos, imágenes y texto seleccionable.
- [ ] Tener un libro con progreso previo, notas y subrayados existentes.

## Biblioteca (Windows y Android)
- [ ] La biblioteca ya no muestra el margen extra superior/lateral añadido; el espaciado vuelve al diseño normal.
- [ ] El scroll de biblioteca funciona y no hay contenido recortado abajo (barra inferior móvil / padding existente).
- [ ] Las carátulas no muestran botón/menú encima; menú contextual/long-press sigue funcionando.
- [ ] Búsqueda, filtros, orden, selección múltiple y edición de metadatos funcionan.
- [ ] Importar EPUB desde archivo funciona.
- [ ] Carpeta EPUB: seleccionar/escáner manual funciona; no se importa al abrir la app.
- [ ] Eliminar libro (con confirmación según ajuste) funciona.
- [ ] Las vistas Inicio/Estanterías/Completados/Configuración mantienen apariencia CRReader.

## Lector general
- [ ] El lector muestra margen alrededor del contenido en Windows y Android (sin pegarse al borde).
- [ ] Abrir/cerrar libro conserva progreso y ubicación.
- [ ] Tap/click en centro muestra/oculta controles en modo enfoque móvil.
- [ ] Botones buscar, diseño, índice/notas y enfoque funcionan.
- [ ] El menú de diseño (bottom sheet en Android / popover en escritorio) abre, cierra y no bloquea la lectura.
- [ ] Los controles del menú de diseño tienen touch targets cómodos (>=44px en móvil).
- [ ] Cambiar tamaño de letra, interlineado, fuente, alineación, márgenes, tema y columnas se aplica y persiste.

## Paginado (Windows y Android)
- [ ] Avanzar/retroceder por botones funciona.
- [ ] Swipe horizontal cambia página; swipe no abre el menú.
- [ ] Tap lateral no interfiere con selección de texto.
- [ ] El footer muestra datos configurados: página actual/total y/o páginas restantes del capítulo.
- [ ] El indicador principal del footer respeta “Dato principal en la barra inferior”.
- [ ] En Android/enfoque móvil, el footer compacto muestra el dato configurado.
- [ ] La barra de progreso del libro se muestra/oculta según ajuste y no tapa controles.
- [ ] Al cambiar márgenes/columnas, la paginación se recalcula sin romper la ubicación.
- [ ] TOC navega al capítulo correcto y muestra página del capítulo cuando está disponible.

## Desplazamiento (scroll móvil)
- [ ] El modo desplazamiento solo aparece/actúa en móvil.
- [ ] Scroll vertical es fluido; no hay salto extraño al cargar capítulo.
- [ ] El footer muestra páginas restantes del capítulo y los datos configurables (según ajustes).
- [ ] En enfoque móvil, el footer compacto muestra el dato configurado (no queda oculto).
- [ ] Cambiar de capítulo con botones/TOC funciona.
- [ ] Links internos del EPUB navegan correctamente.
- [ ] Progreso del libro se actualiza al hacer scroll.

## Notas y subrayados
- [ ] Crear subrayado en paginado funciona.
- [ ] Crear subrayado en desplazamiento funciona.
- [ ] La transparencia/color del subrayado se ve equivalente en paginado y desplazamiento.
- [ ] El mismo rango seleccionado produce el mismo texto resaltado (sin correrse al inicio/final).
- [ ] Selección con toque largo en Android no abre menú nativo del WebView.
- [ ] El menú contextual propio aparece tras selección (~450 ms) y permite copiar, subrayar, nota y buscar web.
- [ ] Copiar texto funciona donde está permitido.
- [ ] Agregar nota desde selección funciona y se guarda.
- [ ] Notas/subrayados existentes se muestran al reabrir el libro.
- [ ] Eliminar nota/subrayado funciona.
- [ ] Navegar desde panel de notas lleva a la ubicación correcta.

## Ajustes del lector / Android
- [ ] En Ajustes > Lector se puede cambiar “Dato principal en la barra inferior”.
- [ ] En Ajustes > Lector funcionan toggles de página actual/total, páginas restantes, porcentaje libro, etc.
- [ ] En Android, el menú de diseño del lector muestra el bloque “Pie de página del lector” y permite cambiar el dato principal.
- [ ] El cambio hecho en Android se refleja inmediatamente en el footer (paginado y scroll).
- [ ] “Estandarizar márgenes” y márgenes horizontal/vertical afectan el lector en ambos dispositivos.

## Apariencia y diccionario
- [ ] En Ajustes > General aparecen los modos de apariencia **Clásico** y **Editorial**; cambiar entre ambos actualiza la interfaz inmediatamente.
- [ ] El modo **Clásico** conserva el aspecto original; **Editorial** se ve claramente distinto en inicio, biblioteca, ajustes y lector.
- [ ] La apariencia elegida persiste al recargar/reabrir la app.
- [ ] Si existía una configuración antigua con el valor `modern`, la app la migra a **Editorial** sin romper ajustes.
- [ ] En Ajustes > General funciona el toggle **Diccionario local**.
- [ ] Con diccionario activado, seleccionar una sola palabra en el lector muestra el popup de definiciones (sin romper el menú normal de selección).
- [ ] La búsqueda de diccionario ignora espacios accidentales y signos de puntuación alrededor de la palabra.
- [ ] Selecciones de varias palabras o solo signos de puntuación no disparan el popup de diccionario.
- [ ] Con diccionario desactivado, la selección de una palabra no muestra el popup de definiciones.

## Sync y persistencia
- [ ] “Sincronizar ahora” funciona con archivo vinculado.
- [ ] No aparece opción de crear archivo nuevo en Android.
- [ ] Errores de permiso/enlace se muestran y no spamean; sincronizar manual limpia bloqueo.
- [ ] Progreso, notas, estanterías y ajustes persisten tras reiniciar app.

## Actualizaciones (Windows y Android)
- [ ] En Configuración > Acerca de aparecen los botones «Buscar actualizaciones» y «Actualizar automáticamente» (en escritorio y Android).
- [ ] Con la última versión publicada igual o menor que la instalada, «Buscar actualizaciones» muestra el mensaje de que ya se usa la última versión y desactiva la actualización.
- [ ] Con una release más nueva en GitHub, «Buscar actualizaciones» muestra la versión disponible y «Actualizar automáticamente» se activa.
- [ ] En Windows, «Actualizar automáticamente» muestra progreso, descarga el instalador, la app se cierra, se instala sobre la versión anterior sin desinstalar manualmente y vuelve a abrir con la versión nueva.
- [ ] En Android, «Actualizar automáticamente» muestra progreso, descarga el APK; si faltan permisos abre los ajustes de «Instalar apps desconocidas» y, al volver a pulsar, abre el instalador de Android y actualiza conservando los datos.
- [ ] En la versión web (navegador) el bloque de actualizaciones indica que solo está disponible en escritorio y Android.
- [ ] Los errores de red o de GitHub se muestran en español y no dejan los botones bloqueados.

## Regresión visual/accesibilidad
- [ ] No hay overflow horizontal inesperado en móvil.
- [ ] Textos y controles son legibles en temas claros/oscuros.
- [ ] Focus visible y botones accesibles por teclado en escritorio.
- [ ] No hay errores visibles en consola al abrir lector, cambiar capítulo o crear subrayado.
