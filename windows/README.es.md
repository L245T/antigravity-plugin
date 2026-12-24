<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <strong>Español</strong> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

# Guía de instalación y uso en Windows (x64 y ARM64)

Esta es la distribución para Windows de [Antigravity Plugin](../README.es.md), con código de interfaz completamente compartido con macOS y Linux. La aplicación oficial, `app.asar`, los Electron Fuses, los datos de cuenta y la base de datos de conversaciones permanecen en modo solo lectura.

**Estado actual**: todos los scripts de instalación y arranque en PowerShell para Windows, los lanzadores gráficos de doble arquitectura (`x64` / `arm64`) y la mascota nativa en C++20 D3D11 cuentan con **firma de código de fuente abierta Certum**. La instalación estándar, los accesos directos, el arranque y la desinstalación están verificados en Windows 11; funciones avanzadas como el uso del equipo siguen recopilando comentarios de pruebas en equipos reales.

## Requisitos del entorno

- Windows 11 (`x64` o `ARM64`).
- Última versión oficial del cliente de Antigravity para Windows instalada desde la [web oficial de Google](https://antigravity.google/download).
- Windows PowerShell 5.1 o superior (incluido en el sistema).
- Sesión interactiva de usuario estándar; no requiere privilegios de administrador.

Dado que algunas compilaciones tempranas oficiales para Windows se distribuyeron sin firmar (`NotSigned`), el script de instalación permite compilaciones sin firma, pero cuando detecta una firma digital exige que sea válida y pertenezca a Google LLC; descarga siempre el cliente únicamente desde el canal oficial. El instalador también comprueba los requisitos de tiempo de ejecución y notifica incompatibilidad si una versión futura desactiva las capacidades necesarias, sin alterar nunca la aplicación original.

## Instalación e inicio

Ejecuta desde la raíz del repositorio:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -Launch
```

Para activar la sincronización incremental automática con tu repositorio local (de modo que los cambios de código se apliquen al reabrir desde el menú Inicio sin volver a ejecutar el instalador):

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -SourceSync -Launch
```

También puedes ejecutar `.\windows\start.ps1 -Launch` para una autoinstalación portátil en el primer uso; omite archivos sin cambios y no degrada una versión más reciente instalada desde las actualizaciones integradas. Si el cliente oficial está en una ruta personalizada:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -AppExe 'D:\Apps\Antigravity\Antigravity.exe' -Launch
```

`-ExecutionPolicy Bypass` solo afecta al proceso actual y no modifica la política global del sistema. Por defecto, el script crea accesos directos `Antigravity (customized)` en el menú Inicio y el escritorio (añade `-NoDesktopShortcut` para omitir el del escritorio).

Tras instalar, inicia siempre desde `Antigravity (customized)`. El lanzador habilita automáticamente la depuración de renderizado en un puerto local aleatorio en loopback (compatible tanto con `http://127.0.0.1:<port>` en 2.40+ como con el esquema anterior `https://`). Si ya habías abierto la aplicación desde el acceso directo original, ciérrala por completo y ábrela de nuevo desde el acceso directo personalizado; si la aplicación ya está ejecutándose, el lanzador solo enfoca la ventana existente sin forzar un reinicio que pueda perder borradores.

## Secciones principales

- **Ajustes → Apariencia**: modo de icono de aplicación y bandeja; interfaz en 8 idiomas (seguir sistema, English, 简体中文, 繁體中文, 日本語, 한국어, Español, Français, Deutsch), sincronización del idioma de planificación del agente (compatible con CRLF) y traducción por párrafos de los bloques de pensamiento con protección contra límites de peticiones; tarjeta local de uso en inicio y reemplazo del indicador nativo de contexto.
- **Ajustes → Plugin**: actualizaciones del plugin, recarga en caliente con un clic e interruptor general; Integración de Gemini (con aviso experimental y precalentamiento en segundo plano); mejoras visuales; **Ahorro de energía** (sustitución de desenfoque con batería, indicadores paso a paso a 2.2Hz y reducción de sondeos); interruptores de compatibilidad y correcciones nativas.
- **Ajustes → Mascota de escritorio**: mascota nativa independiente en C++20 + D3D11 + DirectComposition (con respaldo por software WARP y soporte para alto DPI), con menús desplegables para elegir las cuatro formas y el modo de energía; activada por defecto con asistente en el primer arranque si falta instalarla.
- **Ajustes → Uso del equipo**: descarga bajo demanda de Cua Driver `0.85.0` verificado y configuración del alcance de acceso; consulta [docs/es/COMPUTER_USE.md](../docs/es/COMPUTER_USE.md).
- **Ajustes → Atajos**: personaliza el atajo de cambio de vista (por defecto `Ctrl+Alt+G`), con opción de restablecer o desactivar.

## Iconos nativos de ventana y bandeja

Durante el arranque, el lanzador abre un Inspector del proceso principal en un puerto aleatorio de `127.0.0.1`, acopla un controlador ligero de iconos y lo cierra de inmediato (con tiempo límite de seguridad). El controlador solo acepta una lista blanca de iconos predefinidos e invoca las API nativas de Electron, conservando la bandeja y los menús originales; la vista web integrada de Gemini queda completamente aislada de este canal.

Nota: Windows en ocasiones guarda en caché los iconos de accesos directos fijados a la barra de tareas; se recomienda iniciar desde `Antigravity (customized)` y comprobar el resultado directamente en la barra de tareas.

## Notas sobre el inicio automático

- La entrada del registro de usuario actual `AntigravityLocalCustomizations` solo inicia el proceso auxiliar en reposo al iniciar sesión y no abre automáticamente la ventana principal de Antigravity.
- La opción «Iniciar al iniciar sesión» en los ajustes gestiona por separado el acceso directo `Antigravity Customizations.lnk` en la carpeta Inicio del usuario, sin tocar otros programas de arranque.

## Rutas de archivos locales

```text
%LOCALAPPDATA%\antigravity-plugin\          Runtime del plugin y recursos de iconos
%APPDATA%\antigravity-plugin\app.json       Preferencias de la aplicación
%APPDATA%\antigravity-plugin\projects.json  Iconos y colores personalizados de proyectos
%APPDATA%\antigravity-plugin\session.json   Registro de última vista
%APPDATA%\antigravity-plugin\installation.json
%APPDATA%\antigravity-plugin\bootstrap-state.json
%APPDATA%\antigravity-plugin\windows-icon-request.json
%APPDATA%\antigravity-plugin\windows-native-status.json
%APPDATA%\antigravity-plugin\helper.log
%APPDATA%\antigravity-plugin\launcher.log
```

La configuración oficial sigue residiendo en `%APPDATA%\Antigravity`. La sesión integrada de Gemini está completamente aislada de la sesión oficial y del navegador del sistema; inicia sesión dentro de la vista cuando lo necesites.

## Actualización y desactivación

Tras actualizar el código fuente, vuelve a ejecutar `.\windows\install.ps1` desde el repositorio (no cerrará a la fuerza una ventana principal en ejecución). Para desactivar y restaurar:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\antigravity-plugin\windows\disable.ps1"
```

Esta operación restaura los iconos originales, elimina los accesos directos creados por el plugin y la entrada Run del auxiliar, y detiene el proceso auxiliar; al volver a abrir Antigravity normalmente regresará a su estado oficial limpio. Las preferencias personales y sesiones locales se conservan.

## Límites de verificación

- La lógica compartida, los adaptadores de rutas y estado de Windows, el acople y cierre del Inspector en loopback y la validación sintáctica de PowerShell están cubiertos por pruebas automatizadas en CI.
- Uso del equipo (Computer Use) incluye extracción del controlador Windows x64 y puente de UI Automation, pero los escenarios con ventanas elevadas, multimonitor con alto DPI y pantalla bloqueada o escritorio remoto siguen pendientes de más pruebas en hardware real, por lo que continúa marcado como experimental.
