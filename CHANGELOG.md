# Notas de versión de Koda

## 0.5.1 — 2026-12-23

- **Recuperación automática ante errores `401 Unauthorized`:** al recibir un `401` en acciones autenticadas (como agregar o quitar canciones de playlists), Koda renueva silenciosamente las cookies de sesión y reintenta la operación automáticamente; si la sesión realmente expiró, muestra un aviso claro de reconexión. Además prioriza `SAPISID` de forma determinista y envía las firmas `SAPISIDHASH`, `SAPISID1PHASH` y `SAPISID3PHASH` juntas.
- **Cierre de sesión y cambio de cuenta real:** limpieza completa de cookies de sesión y multi-cuenta de Google/YouTube en WebView2 (conservando cookies de dispositivo confiable 2FA), paso por cierre limpio de Google al cambiar de cuenta o entrar como invitado, y uso dinámico de `X-Goog-AuthUser` según la cuenta iniciada en lugar de dejarlo fijo en `0`.
- **Validación de YouTube Premium / YouTube Music Premium:** al iniciar sesión y al verificar sesiones existentes, Koda valida si la cuenta tiene una suscripción activa; si detecta una cuenta gratuita, bloquea el acceso, limpia esas cookies y muestra una alerta clara en la pantalla de inicio de sesión para probar con otra cuenta.
- **Conservación de la última pista y cola al relogear:** la última reproducción guardada en Koda ahora queda asociada a la cuenta sin borrarse al cerrar sesión; al volver a iniciar sesión con la misma cuenta se restauran tu pista y cola locales en lugar de pisarlas con el inicio de YouTube Music, y al cambiar a una cuenta distinta se reinicia limpia.

## 0.5.0 — 2026-12-22

- **Playlists reales sincronizadas con YouTube Music:** ahora puedes crear playlists con nombre, descripción y privacidad (pública, no listada o privada), agregar o quitar canciones desde los menús contextuales, renombrar, cambiar descripción o privacidad y eliminar playlists propias directamente en tu cuenta (`playlist/create`, `browse/edit_playlist`, `playlist/delete`), reflejándose también en el celular.
- **Editor dinámico de playlists:** nueva vista de edición inline en la propia playlist con edición rápida de título, descripción y privacidad, botón directo para quitar canciones y reordenamiento táctil mediante arrastrar y soltar (con tarjeta flotante, barra luminosa de inserción, ranura de origen punteada, cursor de arrastre y auto-scroll en listas largas), sincronizado con el orden real en YouTube Music.
- **Recomendaciones acordes a cada playlist:** sección **Recomendado** dentro de las playlists editables con 5 pistas sugeridas a partir de múltiples canciones y artistas de la misma lista, botones **Agregar** y **Actualizar** y filtrado estricto para priorizar versiones de audio oficial (`ATV`) y evitar videos musicales o títulos duplicados.
- **Suscripción a artistas y biblioteca ampliada:** botón interactivo **Seguir / Siguiendo** en la página de cada artista con contador de suscriptores sincronizado con tu cuenta, junto al nuevo filtro **Artistas** en Tu Biblioteca para consultar los artistas seguidos.
- **Historial reciente sincronizado:** nuevo acceso a **Historial** junto a Inicio con las reproducciones reales de YouTube Music agrupadas por fecha (`Hoy`, `Ayer`, etc.), integración optimista de la sesión actual y reporte automático de reproducciones desde Koda tras unos segundos de escucha.
- **Reproducción individual y vista expandida manual:** reproducir una canción suelta desde Inicio, Búsqueda, Historial, canciones populares de un artista, Recomendaciones o el modo edición de una playlist ahora la reproduce como pista individual sin crear colas ni radios automáticas. La vista expandida del reproductor pasa a ser estrictamente manual en toda la app (se eliminó la opción de apertura automática en Configuración).
- **Botón Aleatorio directo y mejoras visuales:** nuevo botón **Aleatorio** en las cabeceras de playlists, álbumes y mixes que inicia la reproducción al azar inmediatamente, y alineación vertical corregida para los íconos dentro de los botones secundarios.

## 0.4.1 — 2026-12-22

- Recuperación automática en transiciones de pista: invalida caché de audio vencida, mejora el respaldo con `yt-dlp` con tiempo límite y salta pistas no disponibles sin dejar la cola detenida en `00:00`.
- Monitoreo de red más tolerante a micro-cortes y reanudación automática de la música al restablecer la conexión.
- Configuración de WebView2 para evitar pausas o ralentizaciones en segundo plano mientras juegas.
- Al cerrar la ventana (`X`) Koda siempre se cierra por completo; la opción de bandeja del sistema ahora aplica al minimizar.

## 0.4.0 — 2026-12-18

- Mini reproductor flotante siempre visible que aparece automáticamente al minimizar Koda a la barra de tareas o a la bandeja del sistema y se oculta al restaurar la ventana.
- Tres diseños configurables en **Configuración → Mini reproductor**: Cápsula (`320 × 64`), Tarjeta (`296 × 106`) y Portada (`168 × 168`).
- Transparencia en reposo ajustable, portada desaturada o a color suave que se activa al pasar el mouse y color de énfasis sincronizado con Koda o personalizado.
- Cola de reproducción flotante completa con despliegue automático según la esquina del monitor, memoria de estado y posición entre minimizaciones.
- Barra de progreso con zona táctil ampliada, arrastre con vista previa de tiempo y ajuste de volumen con la rueda del mouse.
- Modularización interna de la integración de escritorio para facilitar próximas mejoras en Windows.

## 0.3.2 — 2026-12-18

- Detección real de desconexión a internet en Windows con pantalla de carga y aviso visual sin conexión.
- Renovación automática de sesión de YouTube Music al iniciar la aplicación.

## 0.3.1 — 2026-12-18

- Sincronización de Me gusta con YouTube Music y botón rápido en cada fila de pista.
- Carga completa de playlists, repetición de pista individual y duraciones corregidas en mixes.
- Mejoras en menús contextuales, inicio de radio y botón para salir en pantalla completa.

## 0.3.0 — 2026-12-17

- Bandeja del sistema, inicio automático con Windows y controles de reproducción en la miniatura de la barra de tareas.
- Ventana de Configuración dedicada y restauración de última canción y cola con integración de MediaSession.

## 0.2.1 — 2026-12-17

- Mejoras en la detección de sesiones confiables de Google, mixes personales en inicio, placeholders y encuadre de artista.

## 0.2.0 — 2026-12-17

- Página de artista estilo YouTube Music, paginación y scroll infinito en búsqueda, historial de navegación atrás/adelante, instalador NSIS en español y actualizaciones automáticas con GitHub Actions.
