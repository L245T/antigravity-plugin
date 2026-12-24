<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <strong>Español</strong> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

# Guía de instalación y uso en macOS

Guía de [Antigravity Plugin](../README.es.md) para Mac con Apple Silicon (`arm64`) e Intel (`x64`).

## Requisitos previos

- Tener instalado el cliente oficial de **Google Antigravity** para macOS (por defecto en `/Applications/Antigravity.app` o `~/Applications/Antigravity.app`).
- No es necesario instalar Node.js por separado: el proceso auxiliar reutiliza directamente el entorno Electron Node incluido en Antigravity (`ELECTRON_RUN_AS_NODE=1`).
- La aplicación oficial `Antigravity.app`, `app.asar`, la firma de código y la base de datos de conversaciones permanecen intactos en modo solo lectura.

## Instalación

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
chmod +x macos/install.sh macos/disable.sh macos/start.sh macos/build-app.sh
./macos/install.sh --launch
```

Opciones frecuentes:

- `--app-path "/path/to/Antigravity.app"`: especifica una ruta personalizada para el cliente oficial.
- `--source-sync`: vincula `~/Applications/Antigravity (Customized).app` con tu repositorio local; tras actualizar o editar el código fuente, basta con reiniciar la aplicación o pulsar «Recarga en caliente» para sincronizar los cambios de forma incremental sin volver a ejecutar `install.sh`.
- `--no-app-wrapper` / `--no-launchd`: omite la creación del lanzador `.app` o del LaunchAgent en segundo plano.

### Empaquetar un `.app` / `.dmg` independiente

`Antigravity (Customized).app` incluye el runtime y `macos/bootstrap.cjs`. En el primer arranque o cuando cambian los archivos, sincroniza automáticamente hacia `~/Library/Application Support/antigravity-plugin/runtime` con protección frente a degradación de versión (no sobrescribe una versión superior ya instalada mediante actualizaciones integradas):

```bash
./macos/build-app.sh --output ./dist --dmg
# Firma con Apple Developer ID:
./macos/build-app.sh --output ./dist --sign "Developer ID Application: Your Name (TEAMID)" --dmg
```

## Inicio habitual

Una vez instalado, abre **Antigravity (Customized)** mediante cualquiera de estos métodos:

- Buscar `Antigravity (Customized)` en Spotlight (`Cmd+Space`)
- Abrir `~/Applications/Antigravity (Customized).app` desde el Finder
- Ejecutar `./macos/start.sh` en la terminal

> Abrir directamente la aplicación original `/Applications/Antigravity.app` no añade el argumento de depuración local (`--remote-debugging-port=0`) y el plugin no se acoplará. Si la aplicación original ya está abierta, sal completamente con `Cmd+Q` y vuelve a iniciarla desde `Antigravity (Customized)`.

## Notas específicas de macOS

- **Interfaz en 8 idiomas y traducción del razonamiento**: soporta seguimiento del idioma del sistema y 8 idiomas completos, además de sincronización del idioma de planificación del agente y traducción por párrafos con Google Translate y control de límite de peticiones.
- **Mascota de escritorio nativa 3D/2D**: binario universal independiente en Swift + Metal 4×MSAA (`arm64` y `x64`, firmado y notarizado con Apple Developer ID). Incluye las cuatro formas (Arco Antigravity, Destello Gemini, Orbe Ferrofluido y Banda de Möbius), satélites de cuatro puntas para Subagents, paso automático a pixel art 2D a 8fps con batería y enfoque directo a la ventana principal al hacer clic en las burbujas; está activada por defecto y muestra un asistente de instalación al arrancar si aún no está descargada.
- **Ahorro de energía global con batería**: control independiente en **Ajustes → Plugin → Ahorro de energía**; detecta la desconexión eléctrica mediante `pmset` para sustituir el desenfoque por colores sólidos nativos, reemplazar los barridos de 60fps por indicadores paso a paso a 2.2Hz y reducir la frecuencia de la nieve y del sondeo en segundo plano.
- **Iconos dinámicos en el Dock y la barra de menús**: durante el arranque utiliza un Inspector local efímero (`--inspect=127.0.0.1:0`, cerrado inmediatamente tras el acople) para sincronizar el icono de color del Dock y el icono monocromo de plantilla en la barra de menús.
- **Integración de Gemini (experimental)**: gestionada en **Ajustes → Plugin → Integración de Gemini**, precalienta en segundo plano la página integrada por defecto; al volver a la interfaz principal, el botón superior derecho alterna automáticamente a **Antigravity**.
- **Servicio en segundo plano e inicio automático**: gestionados mediante LaunchAgents estándar de usuario:
  - `~/Library/LaunchAgents/com.antigravity-plugin.helper.plist`
  - `~/Library/LaunchAgents/com.antigravity-plugin.autostart.plist`
- **Uso del equipo (Computer Use)**: descarga y verifica automáticamente el controlador universal oficial para macOS `cua-driver-rs-0.85.0-darwin-universal-binary.tar.gz` y lo ejecuta en modo directo; la página de ajustes incluye botones para abrir **Accesibilidad** y **Grabación de pantalla y audio del sistema**. Consulta [docs/es/COMPUTER_USE.md](../docs/es/COMPUTER_USE.md).
- **Navegador externo**: detecta automáticamente Chrome, Brave, Edge, Vivaldi, Opera y Chromium en `/Applications` y `~/Applications`, con soporte para conexión mediante DevTools y depuración remota. Consulta [docs/es/BROWSER_USE.md](../docs/es/BROWSER_USE.md).
- **Actualizaciones del plugin**: comprueba e instala lanzamientos `darwin-universal` desde `L245T/antigravity-plugin` con reversión segura; consulta [docs/es/UPDATES.md](../docs/es/UPDATES.md).

## Directorios de datos locales

- Configuración y estado del plugin: `~/Library/Application Support/antigravity-plugin/`
- Runtime del plugin: `~/Library/Application Support/antigravity-plugin/runtime/`
- Datos oficiales de Antigravity (solo lectura): `~/Library/Application Support/Antigravity/`

## Desactivación y restauración

```bash
./macos/disable.sh
```

El script detiene el proceso auxiliar, elimina el LaunchAgent y restaura los iconos nativos, conservando tus preferencias personales y la sesión iniciada de Gemini.
