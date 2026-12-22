# Notas de versión de Koda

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
