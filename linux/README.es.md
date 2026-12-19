<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <strong>Español</strong> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

# Guía de instalación y uso en Linux (x86-64 y ARM64)

Para un resumen rápido consulta el [README principal](../README.es.md); para todas las opciones revisa la [Referencia de configuración](../docs/es/CONFIGURATION.md).

## Entorno probado y dependencias

- AppImage oficial de Antigravity para Linux `x86-64` / `ARM64`.
- Referencia de escritorio probada: Zorin OS (GNOME Shell 46, Wayland, barra de tareas de Zorin y AppIndicator).
- Node.js **22+** (requiere `fetch` y `WebSocket` integrados).
- Python 3 (con PyGObject/Gio), sesión de usuario de `systemd`, `update-desktop-database` y `gtk-update-icon-cache`; la mascota de escritorio nativa se basa en X11 + EGL/GLES3 + Cairo/Pango.

El plugin se acopla a la capa de renderizado a través del puerto de depuración local en loopback y añade explícitamente los argumentos de depuración local en el lanzador detectado y en la entrada de inicio automático gestionada. El icono de bandeja se detecta según el entorno de escritorio y no garantiza compatibilidad con todas las implementaciones de bandeja de Linux.

## Instalación

Instala primero la última versión oficial del AppImage de Antigravity. La detección automática busca lanzadores `.desktop` en los directorios de usuario y del sistema XDG (para lanzadores del sistema solo crea una anulación a nivel de usuario sin modificar directorios del sistema); si no encuentra ninguno, explora `~/.local/opt`, `~/.local/bin`, `~/Applications`, `~/AppImages` y el directorio de descargas (solo genera un lanzador automáticamente cuando existe un único AppImage, sin adivinar si hay varias versiones).

Si necesitas especificar la ruta manualmente, ejecuta `systemctl --user edit antigravity-plugin.service` y añade:

```ini
[Service]
Environment="AGPA_APPIMAGE=/absolute/path/Antigravity.AppImage"
Environment="AGPA_DESKTOP_FILE=/absolute/path/antigravity.desktop"
```

Guarda y ejecuta `systemctl --user restart antigravity-plugin.service`. Si el lanzador todavía no incluye los argumentos de depuración, el plugin añade automáticamente `--remote-debugging-address=127.0.0.1 --remote-debugging-port=0` y los revierte al desactivar.

> Nota: tras una actualización automática del AppImage oficial, el reinicio puede omitir los argumentos de depuración local. Si recibes el aviso de escritorio del plugin, guarda tu trabajo, elige **Salir (Quit)** en el menú y vuelve a abrir Antigravity desde el lanzador de aplicaciones para reconectar.

Clona el repositorio e instala:

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
./linux/install.sh
```

Si quieres sincronizar automáticamente los cambios del repositorio local en cada inicio:

```bash
./linux/install.sh --source-sync
~/.local/share/antigravity-plugin/linux/start.sh
```

Ejecutar `./linux/start.sh` directamente desde el repositorio también realiza la instalación inicial automática, omite archivos sin cambios y nunca degrada una versión superior instalada desde las actualizaciones integradas. La instalación no requiere `root` ni dependencias npm adicionales. Para revisar el estado del servicio auxiliar:

```bash
systemctl --user status antigravity-plugin.service
journalctl --user -u antigravity-plugin.service -n 30 --no-pager
```

Después de instalar, abre Antigravity desde el lanzador de aplicaciones (si ya estaba abierto sin argumentos de depuración, ciérralo por completo y ábrelo de nuevo una vez).

## Secciones principales

- **Ajustes → Apariencia**: modo de icono de aplicación y bandeja; interfaz en 8 idiomas (seguir sistema y 8 idiomas), sincronización del idioma de planificación del agente y traducción por párrafos de los bloques de pensamiento con control de límite de peticiones; tarjeta local de uso en inicio y reemplazo del indicador nativo de contexto.
- **Ajustes → Plugin**: actualizaciones del plugin, recarga en caliente e interruptor general; Integración de Gemini (experimental) y precalentamiento en segundo plano; mejoras visuales; **Ahorro de energía** (sustitución de desenfoque con batería, indicadores paso a paso a 2.2Hz y reducción de sondeos); interruptores de compatibilidad y correcciones nativas.
- **Ajustes → Mascota de escritorio**: mascota nativa independiente en C++20 + X11/EGL/GLES3 + Cairo/Pango con menú contextual multilingüe, evasión en pantalla completa, selector de las cuatro formas y modo de energía, y paso a pixel art 2D a 8fps con batería.
- **Ajustes → Uso del equipo**: instalación bajo demanda del paquete oficial Cua Driver `0.77.0` para Linux `x86-64`/`ARM64`; consulta [docs/es/COMPUTER_USE.md](../docs/es/COMPUTER_USE.md).
- **Ajustes → Atajos**: personaliza el atajo de cambio de vista (por defecto `Ctrl+Alt+G`).

## Cómo funcionan los iconos dinámicos

El plugin conserva la identidad oficial de la aplicación y una ruta de icono estable, guardando copia de seguridad de los iconos originales para poder restaurarlos. Para evitar el problema de caché de iconos en GNOME, el proceso auxiliar cambia brevemente a un tema temporal vacío que hereda el tema actual y vuelve de inmediato, refrescando la caché sin reiniciar Shell. El icono de bandeja utiliza `custom-icons` de AppIndicator en Zorin/GNOME para identificar el indicador de Antigravity sin alterar otros indicadores.

## Rutas de archivos locales

```text
~/.local/share/antigravity-plugin/       Runtime del plugin y recursos de iconos
~/.config/antigravity-plugin/projects.json
~/.config/antigravity-plugin/app.json
~/.config/antigravity-plugin/session.json  Registro de última vista
~/.config/antigravity-plugin/icon-originals/
~/.config/antigravity-plugin/asset-originals/
~/.config/antigravity-plugin/tray-settings-original.json
~/.config/antigravity-plugin/installation.json
~/.config/antigravity-plugin/bootstrap-state.json
~/.config/systemd/user/antigravity-plugin.service
~/.config/autostart/antigravity-plugin.desktop  Solo existe si el inicio automático está activo
~/.config/Antigravity/Partitions/agpa-gemini/   Sesión web aislada de Gemini
```

El AppImage oficial, los archivos de proyecto y la base de datos de conversaciones nunca se modifican. No borres manualmente `icon-originals/` para poder restaurar con exactitud los iconos originales en cualquier momento.

## Actualización y desactivación

Tras obtener código nuevo, vuelve a ejecutar `./linux/install.sh`. Para desactivar y restaurar los iconos:

```bash
./linux/disable.sh
```

La desactivación detiene el servicio en segundo plano y elimina la entrada de inicio automático, conservando preferencias, copias de seguridad de iconos y la sesión iniciada de Gemini; guarda cualquier borrador pendiente en Gemini antes de ejecutarlo.
