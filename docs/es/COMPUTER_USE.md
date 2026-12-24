<p align="center">
  <a href="../COMPUTER_USE.md">简体中文</a> · <a href="../en/COMPUTER_USE.md">English</a> · <a href="../zh-TW/COMPUTER_USE.md">繁體中文</a> · <a href="../ja/COMPUTER_USE.md">日本語</a> · <a href="../ko/COMPUTER_USE.md">한국어</a> · <strong>Español</strong> · <a href="../fr/COMPUTER_USE.md">Français</a> · <a href="../de/COMPUTER_USE.md">Deutsch</a>
</p>

# Uso del equipo (Computer Use)

Proporciona herramientas de control del escritorio al **agente nativo de Antigravity** mediante el proyecto mantenido [Cua Driver](https://github.com/trycua/cua/tree/main/libs/cua-driver). El agente utiliza directamente el modelo que tengas seleccionado; el controlador no requiere una clave API de modelo independiente. La página web integrada de Gemini continúa ejecutándose en su sesión web aislada y no recibe acceso a estas herramientas de escritorio.

## Inicio rápido

1. Abre **Ajustes → Uso del equipo (Settings → Computer use)**, una página dedicada dentro del menú de ajustes. La barra de navegación de ajustes incluye iconos y su sección «Proyectos» es plegable respetando la apariencia configurada de cada proyecto.
2. Activa el interruptor superior **Uso del equipo**. Se reutilizará el alcance guardado anteriormente; en la primera configuración se usa **Todo el escritorio** por defecto. Una vez activo, si prefieres restringirlo a una lista blanca de aplicaciones, cambia a **Aplicaciones seleccionadas** y pulsa **Aplicar cambios de acceso**.
3. Un diálogo centrado de progreso muestra el paso actual, el estado, el avance de cada comprobación y el tamaño real de descarga (MB). Pulsa **Continuar en segundo plano** o `Esc` para ocultarlo mientras sigue la configuración; pulsa **Cancelar configuración** para detener y revertir el proceso. El flujo descarga automáticamente el controlador verificado, comprueba su SHA-256, instala la extensión de escritorio GNOME cuando corresponde, escribe la configuración MCP exclusiva del plugin y el archivo de Skill, verifica el handshake del protocolo y solicita a Antigravity refrescar únicamente este servidor.
4. Concede los permisos solicitados por el sistema operativo:
   - **macOS**: en **Ajustes del Sistema → Privacidad y seguridad**, concede a Antigravity los permisos de **Accesibilidad** y **Grabación de pantalla y audio del sistema**. La tarjeta **Permisos del sistema macOS** de la página incluye un botón directo **Abrir Ajustes del Sistema**; tras autorizarlos, pulsa **Actualizar estado** o **Probar captura de pantalla** dentro de **Detalles de conexión** para verificarlos.
   - **Linux (GNOME/Wayland)**: la extensión de escritorio requiere **cerrar sesión y volver a iniciar sesión en Linux una vez** para cargarse. Guarda tu trabajo, cierra sesión desde el menú del sistema, vuelve a entrar, abre de nuevo Antigravity y pulsa **Actualizar estado** en **Detalles de conexión**. Bloquear la pantalla, cerrar la aplicación o cerrar sesión en tu cuenta de Google no carga la extensión. El asistente nunca cierra tu sesión ni reinicia tus aplicaciones automáticamente.
5. Inicia una **nueva conversación de Antigravity** y describe el resultado esperado (las conversaciones anteriores pueden conservar la lista previa de herramientas).

Ejemplo de prueba: «Abre la calculadora, calcula 6 × 7 y confirma el resultado visible en pantalla». El agente debería **ver 42** en la aplicación, no solo informar que la llamada de herramienta tuvo éxito.

**Detalles de conexión** aparece plegado por defecto y muestra el estado general de conexión a la derecha del encabezado. Al expandirlo muestra comprobación de actualizaciones del controlador, diagnósticos línea por línea y el botón de desinstalación. La lista de comprobaciones muestra un tic verde para elementos superados y un punto naranja para pendientes: instalación del controlador, registro MCP, Skill del agente, handshake del protocolo MCP, detección del servidor nativo en Antigravity y estado de la extensión de escritorio. En modo **Todo el escritorio**, en cuanto el acceso del sistema está listo, la prueba de captura se ejecuta automáticamente una vez; si falla queda pendiente sin reintentos en segundo plano y puedes reintentarla manualmente con **Probar captura de pantalla**. El plugin descarta de inmediato la imagen tras validarla, solo informa el resultado y no simula entradas de ratón ni teclado. El modo **Aplicaciones seleccionadas** no ejecuta captura de escritorio completo y superar únicamente el handshake MCP no marca la captura como superada.

Si una actualización oficial de Antigravity impide refrescar el estado MCP automáticamente, actualiza manualmente desde la sección nativa **Personalización → Instalado → Servidores MCP** (o su equivalente en ajustes) o reabre Antigravity cuando te resulte cómodo.

En Linux, si el servicio auxiliar arrancó antes del inicio de sesión gráfico, recupera únicamente las variables de pantalla necesarias desde la sesión `systemd` del usuario para que el controlador identifique correctamente Wayland/X11 y detecte la extensión de GNOME. Las sesiones no reconocidas permanecen en estado pendiente y la prueba manual de captura informa el error de detección en lugar de degradarse silenciosamente a comprobar solo MCP.

## Comprobar actualizaciones de Cua Driver

Pulsa el icono de actualización junto al número de versión del controlador en **Detalles de conexión** para consultar la última versión oficial. El icono gira durante la consulta y al terminar abre un diálogo con la versión verificada actual, la última versión disponible, notas de cambios o error de red. La comprobación consulta los GitHub Releases oficiales de `trycua/cua` y solo acepta etiquetas numéricas estándar `cua-driver-rs-vX.Y.Z`, excluyendo otros componentes, borradores, compilaciones nightly y versiones preliminares con sufijo; si una versión numérica figura como prerelease en GitHub, el diálogo lo indica explícitamente. Los resultados correctos se guardan en caché durante 1 minuto.

Esta comprobación nunca instala ni ejecuta versiones nuevas automáticamente. El proceso de configuración instala siempre la versión auditada fijada por SHA-256; el soporte para nuevas versiones del controlador llega con las actualizaciones del plugin.

## Selección del alcance de acceso

| Modo | Capacidades de acceso |
| --- | --- |
| **Todo el escritorio** | Descubrir aplicaciones y ventanas, capturar pantalla completa y ventanas, mover/hacer clic/arrastrar el ratón, escribir con el teclado y abrir aplicaciones. El controlador se ejecuta en modo de permisos habitual `standard`, conservando las protecciones de objetivos y comprobaciones de autorización normales. |
| **Aplicaciones seleccionadas** | Permite únicamente rutas ejecutables en la lista blanca junto con sus ventanas y acciones de lanzamiento. Utiliza el modo `bounded` del controlador y un manifiesto de capacidades (`capability manifest`), excluyendo la enumeración global de aplicaciones y las capturas de pantalla completa. Incluye un selector de aplicaciones detectadas y entrada manual de rutas absolutas. |

Tras cambiar el alcance es necesario pulsar **Aplicar cambios de acceso** para que entre en vigor. Antes de aplicar el cambio se revoca la conexión anterior y luego se inicia con el nuevo alcance. Elegir **Todo el escritorio** no desactiva los controles de aprobación: las reglas nativas de aprobación de acciones de Antigravity siguen aplicándose.

En ambos modos, el puente expone solo el conjunto revisado de herramientas GUI (en el controlador 0.85.0, 17 herramientas para «Todo el escritorio» y 14 para «Aplicaciones seleccionadas»), excluyendo explícitamente ejecución directa de shell, scripts arbitrarios, herramientas de sistema de archivos, terminación de procesos y acople a perfiles del navegador. Aun así, operar aplicaciones mediante la GUI puede modificar archivos, cuentas o el estado de sesiones abiertas, y el contenido visible en pantalla puede enviarse al modelo activo de Antigravity. Estas restricciones se aplican únicamente a este controlador y no afectan a la terminal integrada propia de Antigravity ni a otros procesos del sistema.

## Activación, desactivación y cambio de estado

El interruptor superior refleja directamente el estado real de la conexión. Apagarlo (**OFF**) revoca el acceso al escritorio y desconecta al agente nativo, conservando el controlador instalado y el alcance configurado; encenderlo (**ON**) reconecta o configura según el alcance guardado (**Todo el escritorio** la primera vez) reutilizando directamente el controlador verificado ya instalado. Si modificas el alcance mientras está activo, pulsa **Aplicar cambios de acceso** para guardarlo.

El interruptor superior actúa como control maestro único de la conexión y permite cancelar la configuración incluso si ocultaste el diálogo en segundo plano. El diálogo también ofrece el botón **Cancelar configuración**. El botón rojo **Eliminar Uso del equipo** borra los componentes gestionados previa confirmación.

Cuando el alcance y la lista de aplicaciones elegidos en pantalla coinciden con la configuración guardada, el botón **Aplicar cambios de acceso** permanece deshabilitado; solo se habilita al cambiar el modo o añadir/quitar aplicaciones. Reordenar aplicaciones o introducir rutas duplicadas no se considera un cambio de permisos.

Al desactivarlo, la página muestra únicamente el interruptor superior y una descripción breve, ocultando alcance, diagnósticos, comprobación de versión, desinstalación y ejemplos; al reactivarlo restaura toda la interfaz y la configuración previa. Si ocurre un error al activar, el mensaje permanece visible y nunca falla en silencio.

Incluso con la opción del sistema «Reducir movimiento» activada, el indicador giratorio de tareas sigue animándose para mostrar progreso activo, respetando el resto de preferencias de movimiento del sistema.

## Desconexión y cancelación

Apagar el interruptor aborta la configuración en curso, revoca el permiso activo y elimina únicamente la entrada MCP propia del plugin sin tocar otros servidores MCP. El proceso puente comprueba la revocación cada 300 ms, intenta salir de forma ordenada y fuerza el cierre si es necesario (las acciones individuales ya emitidas no pueden deshacerse). Los archivos del controlador, el alcance guardado y la Skill del plugin se conservan para facilitar futuras reconexiones.

Los scripts de desactivación de cada plataforma (`./macos/disable.sh`, `./linux/disable.sh`, etc.) también desconectan Uso del equipo. En modo **Aplicaciones seleccionadas**, la sesión de capacidades caduca tras 8 horas o 30 minutos de inactividad y basta reconectar para crear una nueva; **Todo el escritorio** sigue el ciclo de vida estándar del controlador.

## Desinstalación y reinstalación

Abre **Ajustes → Uso del equipo → Detalles de conexión → Eliminar Uso del equipo** (botón rojo) y confirma en el diálogo; cancelar o pulsar `Esc` deja todo sin cambios. La eliminación revoca la conexión, borra solo la entrada MCP propia del plugin, limpia el controlador gestionado, el estado de configuración y la Skill autogenerada si no ha sido modificada. Luego puedes volver a activar el interruptor superior para descargar y configurar todo de nuevo.

Otros servidores MCP, el historial de conversaciones, los datos de Antigravity/Gemini, otras instalaciones de Cua en el sistema y la extensión compartida **WinRects de GNOME** en Linux no se ven afectados. Si editaste manualmente el archivo de Skill, se conserva intacto con aviso para que puedas renombrarlo o eliminarlo tú mismo. Si el directorio del controlador no coincide o falta el recibo de instalación válido, la limpieza se detiene para evitar borrar archivos desconocidos.

## macOS

El asistente descarga y verifica automáticamente el paquete universal oficial para macOS (Apple Silicon `arm64` e Intel `x64`) de Cua Driver (`cua-driver-rs-0.85.0-darwin-universal-binary.tar.gz`) y ejecuta el puente MCP en modo directo (`cua-driver mcp --direct`), sin requerir instalar `CuaDriver.app` ni extensiones de escritorio adicionales.

Antes del primer uso, concede estos dos permisos a Antigravity en **Ajustes del Sistema → Privacidad y seguridad**:

- **Accesibilidad (Accessibility)**: permite a Antigravity hacer clic, escribir e interactuar con ventanas del escritorio.
- **Grabación de pantalla y audio del sistema (Screen Recording)**: permite a Antigravity capturar el escritorio y las ventanas.

En macOS, la página **Ajustes → Uso del equipo** incluye la sección **Permisos del sistema macOS** con un botón **Abrir Ajustes del Sistema** que abre directamente el panel correspondiente. Tras otorgarlos, pulsa **Actualizar estado** o **Probar captura de pantalla** en **Detalles de conexión** para comprobar que las 7 verificaciones pasan correctamente.

## Linux

El asistente instala el paquete oficial `x86-64` o `ARM64` y requiere una sesión gráfica activa con soporte AT-SPI (algunas distribuciones requieren `at-spi2-core` y `libxi6`). No invoca `sudo`, no modifica `PATH` y no instala el obsoleto `cua-agent` ni paquetes de modelos de visión.

GNOME/Mutter sobre Wayland utiliza la extensión Shell integrada WinRects y puede requerir autorización del Portal del sistema; el instalador conserva versiones más nuevas de la extensión compartida y las demás extensiones activas. Mientras GNOME no haya cargado la extensión, la página muestra un aviso compacto con pasos claros para cerrar y volver a iniciar sesión. El nivel de soporte varía entre X11, GNOME, KDE y otros compositores; consulta la [documentación oficial de soporte de plataformas](https://cua.ai/docs/cua-driver/concepts/platform-support).

Ten en cuenta que completar el handshake MCP solo confirma que el protocolo y la lista de herramientas funcionan, **no equivale** a que el sistema operativo haya autorizado capturas/entradas ni a que la tarea vaya a completarse; ambos estados se muestran por separado.

## Windows (experimental)

El asistente utiliza el paquete ZIP oficial para Windows x64 y el runtime integrado de Antigravity, sin instalar Node.js ni Python por separado ni requerir privilegios de administrador o tareas programadas. El paquete incluye los componentes auxiliares de UI Automation. Inicia mediante **Antigravity (customized)** en una sesión interactiva y mantén visible la ventana de destino; las aplicaciones ejecutadas como administrador pueden rechazar entradas de procesos con privilegios estándar.

Windows cuenta actualmente con pruebas de adaptadores, configuración, estructura del paquete y sintaxis de PowerShell; las pruebas GUI completas de extremo a extremo siguen pendientes de mayor validación por la comunidad.

## Instalación, privacidad y compatibilidad

- **Versión verificada del controlador**: **0.85.0**, validada estrictamente mediante SHA-256 del paquete oficial. Si tanto Uso del equipo como las actualizaciones automáticas del plugin están activados y se detecta un controlador gestionado más antiguo, el auxiliar lo actualiza al arrancar a la versión verificada manteniendo tu alcance configurado.
- **Sin scripts remotos de instalación**: el controlador es una dependencia externa bajo licencia MIT y no se relicencia bajo la licencia 0BSD de este plugin. El repositorio no redistribuye binarios del controlador ni configuraciones privadas. La verificación SHA-256 garantiza la integridad del archivo y no equivale a una verificación de firma Sigstore.
- **Telemetría desactivada**: todas las invocaciones del controlador lanzadas por el plugin fijan obligatoriamente `CUA_DRIVER_RS_TELEMETRY_ENABLED=0` y `CUA_TELEMETRY_ENABLED=0`, sin afectar a otros componentes Cua instalados por el usuario.
- **Almacenamiento local**: los archivos se guardan en `computer-use/` dentro del directorio de configuración del plugin (en macOS: `~/Library/Application Support/antigravity-plugin/computer-use/`), incluyendo `state.json`, `capabilities.json` y `driver-0.85.0/`; pueden contener rutas locales de aplicaciones, por lo que no deben subirse ni compartirse.
- **Fusión segura de MCP y Skill**: el asistente fusiona de forma segura `~/.gemini/config/mcp_config.json` e instala la Skill en `~/.gemini/config/skills/antigravity-plugin-computer-use/`. Las entradas MCP ajenas y las Skills editadas manualmente se preservan; ante JSON inválido, enlaces simbólicos, conflictos de nombre o modificaciones concurrentes, la operación se detiene automáticamente.
- **Refresco nativo del estado MCP**: refresca únicamente el servidor del plugin a través de una interfaz restringida de estado nativo de Antigravity, con detección adaptable o respaldo a refresco manual si cambia la estructura interna de Redux.

## Alcance de verificación

- **macOS**: verificado en hardware real Apple Silicon en las 7 comprobaciones: página de ajustes independiente, acceso directo a permisos de macOS, descarga y verificación del binario universal, handshake MCP `--direct`, detección nativa del servidor MCP en Antigravity, autoprueba de captura de pantalla, desactivación, desinstalación y reinstalación.
- **Linux**: verificados en entorno real la página de ajustes, el plegado de grupos, la configuración de escritorio completo y lista blanca, el descubrimiento nativo de herramientas, el handshake, la desactivación, la desinstalación/reinstalación y tareas de escritorio en GNOME/Wayland.
- **Windows**: sigue en fase experimental.

## Referencias

- [Documentación de MCP de Google Antigravity](https://antigravity.google/docs/mcp)
- [Guía de uso de Cua con Antigravity / Gemini](https://cua.ai/docs/cua-driver/guides/gemini)
- [Modelo de permisos de Cua](https://cua.ai/docs/cua-driver/guides/permissions)
- [Página de lanzamiento de Cua Driver 0.85.0](https://github.com/trycua/cua/releases/tag/cua-driver-rs-v0.85.0)
