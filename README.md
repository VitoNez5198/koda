# Koda

Cliente de escritorio nativo para Windows construido con **Tauri v2**, **Rust**, **React** y **TypeScript**, enfocado en una experiencia fluida y visualmente cuidada para escuchar música.

## Características principales

- **Interfaz nativa para Windows:** controles de ventana propios, navegación con historial (`<` / `>`, botones laterales del mouse y `Alt + ←/→`) y barra lateral colapsable.
- **Estilo Liquid Glass personalizable:** refracción sutil, brillo especular y selector de color de acento.
- **Reproductor en grande y letras sincronizadas:** vista expandida con cola interactiva, vista de álbum/playlist y letras sincronizadas con ajuste de desfase y pantalla completa.
- **Panel de información de pista:** detalles de artista, álbum, año y género musical con enlaces directos dentro de la aplicación.
- **Privacidad local:** no utiliza servidores propios ni telemetría; la sesión y preferencias permanecen únicamente en el equipo del usuario.

## Desarrollo local

Requisitos: Node.js, Rust (`cargo`) y herramientas de compilación de WebView2 en Windows.

```bash
npm install
npm run tauri dev
```

## Compilar instalador (Windows)

```bash
npx tauri build --bundles nsis
```

## Términos y condiciones

Al iniciar sesión y usar la aplicación, aplican las condiciones detalladas en [TERMS.md](./TERMS.md).
