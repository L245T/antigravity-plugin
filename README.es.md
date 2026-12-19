<p align="center">
  <img src="assets/logos/antigravity.svg" width="72" alt="Antigravity Plugin" />
</p>

<h1 align="center">Antigravity Plugin</h1>

<p align="center">
  Extensión complementaria para el cliente de escritorio de Google Antigravity que añade utilidades de uso diario sin modificar el paquete oficial, su firma digital ni la base de datos local.
</p>

<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <strong>Español</strong> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a>
</p>

<p align="center">
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-2.0.0-2563eb?style=flat-square" alt="Version 2.0.0" /></a>
  <a href="https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml"><img src="https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml/badge.svg?branch=main" alt="Checks" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-0BSD-16a34a?style=flat-square" alt="License 0BSD" /></a>
  <a href="NOTICE.md"><img src="https://img.shields.io/badge/unofficial-Google%20Antigravity-64748b?style=flat-square" alt="Unofficial" /></a>
</p>

<p align="center">
  <a href="#instalación">Instalación</a> ·
  <a href="#funciones-principales">Funciones principales</a> ·
  <a href="#mascota-de-escritorio">Mascota de escritorio</a> ·
  <a href="#arquitectura-y-límites">Cómo funciona</a> ·
  <a href="#documentación">Documentación</a>
</p>

---

Antigravity funciona muy bien de base, pero en sesiones intensivas del día a día se echan en falta varios detalles prácticos: interfaz multilingüe, visibilidad del uso de contexto y la velocidad de generación en sesiones largas, menor consumo de batería cuando el desenfoque y las animaciones a pantalla completa siguen activos sin corriente, y una forma clara de saber qué ventana espera aprobación cuando hay varias tareas en paralelo.

Este proyecto acopla estas extensiones en tiempo de ejecución a través del canal de depuración local en loopback (`127.0.0.1`). No toca el archivo oficial `app.asar`, ni los Electron Fuses, ni la base de datos de conversaciones; incluye un interruptor general en los ajustes para desactivarlo y volver al estado original en cualquier momento.

> Proyecto independiente de código abierto sin afiliación ni respaldo de Google (consulta [NOTICE.md](NOTICE.md)). Requiere tener instalado el cliente de escritorio oficial de [Google Antigravity](https://antigravity.google/download).

<table width="100%">
  <tr>
    <td width="50%" align="center" valign="middle"><img src="docs/images/home-overview.png" width="460" alt="Tarjeta local de resumen de uso en inicio y barra de entrada" /><br /><sub>Resumen local de uso en inicio y barra de entrada</sub></td>
    <td width="50%" align="center" valign="middle"><img src="docs/images/settings-plugin.png" width="460" alt="Página Ajustes → Plugin" /><br /><sub>Página dedicada «Ajustes → Plugin»</sub></td>
  </tr>
</table>

## Instalación

macOS y Windows reutilizan directamente el entorno Electron Node integrado en Antigravity, por lo que no requieren instalar Node.js por separado; Linux necesita Node.js 22+ instalado localmente. Consulta los pasos completos y opciones en [macOS](macos/README.es.md) · [Windows](windows/README.es.md) · [Linux](linux/README.es.md).

<details>
<summary>Mostrar comandos de instalación y desactivación para macOS / Windows 11 / Linux</summary>

<br />

### macOS (Apple Silicon e Intel)

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
chmod +x macos/install.sh macos/disable.sh macos/start.sh
./macos/install.sh --launch
```

Tras la instalación, inicia la aplicación mediante `Antigravity (Customized).app` (abrir directamente la aplicación original `Antigravity.app` no habilita el puerto de depuración local y el plugin no se acoplará). Si sigues el repositorio de código fuente, añade `--source-sync` al instalar para sincronizar cambios automáticamente al reiniciar o pulsar «Recarga en caliente». Para desactivar ejecuta `./macos/disable.sh`. Más detalles en [macos/README.es.md](macos/README.es.md).

### Windows 11 (x64 y ARM64)

```powershell
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -Launch
```

Tras instalar, abre `Antigravity (customized)` desde el menú Inicio o el escritorio; añade `-SourceSync` para sincronizar automáticamente cambios del repositorio local. Para desactivar ejecuta `%LOCALAPPDATA%\antigravity-plugin\windows\disable.ps1`. Más detalles en [windows/README.es.md](windows/README.es.md).

### Linux (x86-64 y ARM64)

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
./linux/install.sh
```

Para desactivar ejecuta `./linux/disable.sh`. Más detalles en [linux/README.es.md](linux/README.es.md).

</details>

## Mascota de escritorio

La mascota de escritorio se ejecuta en un proceso nativo completamente independiente (Swift + Metal en macOS, C++20 + D3D11 en Windows y C++20 + X11/EGL/GLES3 en Linux) sin ocupar el hilo de renderizado de la ventana principal. Las cuatro animaciones siguientes se han capturado fotograma a fotograma directamente desde el motor nativo Metal:

<table width="100%">
  <tr>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-prism-live.png" width="150" alt="Renderizado nativo Metal de Arco Antigravity" /><br />
      <strong>Arco Antigravity (Prism)</strong><br />
      <sub>Estado de pensamiento + satélites de subagentes</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-gemini-live.png" width="150" alt="Renderizado nativo Metal de Destello Gemini" /><br />
      <strong>Destello Gemini (Gemini Spark)</strong><br />
      <sub>Giro horario en salida rápida (&gt;60 tok/s)</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-ferro-live.png" width="150" alt="Renderizado nativo Metal de Orbe Ferrofluido" /><br />
      <strong>Orbe Ferrofluido (Ferro)</strong><br />
      <sub>Ondulación magnética durante la salida</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-mobius-live.png" width="150" alt="Renderizado nativo Metal de Banda de Möbius" /><br />
      <strong>Banda de Möbius (Mobius)</strong><br />
      <sub>Levitación rotatoria con núcleo pulsante</sub>
    </td>
  </tr>
</table>

- **Seguimiento de estado sin cambiar de ventana**: en reposo permanece en una esquina del escritorio en suspensión a `0 Draw/s`; cambia automáticamente de animación y burbuja al pensar, generar a alta velocidad, esperar aprobación, completar o fallar. Cuando aparece una burbuja persistente de aprobación, finalización o error, **un solo clic en la mascota** trae al frente la ventana correspondiente y limpia el aviso; el **doble clic** normal también enfoca la sesión activa.
- **Satélites de subagentes**: al ejecutarse Subagents, pequeños destellos de cuatro puntas salen del cuerpo principal y orbitan a su alrededor (hasta 10, cada uno con inclinación y velocidad independientes); al terminar regresan al cuerpo con un rebote.
- **Cambio automático a 2D con batería**: con corriente ejecuta el modo 3D y al pasar a batería cambia automáticamente a pixel art 2D a 8fps; además se aparta al detectar vídeo o presentaciones a pantalla completa. Tanto la forma como el modo de energía pueden fijarse manualmente en **Ajustes → Mascota de escritorio**.
- **Asistente inicial**: activado por defecto; si el binario nativo aún no está instalado en el equipo, tras el arranque muestra un diálogo de instalación de un clic para descargar el binario firmado de tu arquitectura.

## Funciones principales

### Interfaz en 8 idiomas y traducción del razonamiento

- En **Ajustes → Apariencia → Idioma** soporta seguir el idioma del sistema y 8 idiomas completos: `English`, `简体中文`, `繁體中文`, `日本語`, `한국어`, `Español`, `Français` y `Deutsch`.
- La traducción de la interfaz conserva los textos originales en memoria mediante `WeakMap` en la capa de renderizado, de modo que al volver a inglés o desactivar el plugin se restaura al instante; si detecta soporte i18n oficial nativo, cede automáticamente para evitar duplicaciones.
- Opcionalmente inserta un bloque delimitado en `~/.gemini/GEMINI.md` para que los planes y resúmenes de pasos del agente sigan el idioma de la interfaz (se elimina al desactivarlo sin tocar tus propias reglas).
- Al desplegar bloques de pensamiento puede traducir por párrafos mediante Google Translate sin consumir cuota de los modelos Gemini; el proceso principal gestiona cola de concurrencia, combinación de fragmentos y retroceso ante respuestas 429/403 para evitar bloqueos en razonamientos largos, con botón de alternancia para ver el original en cada bloque.

### Contexto, velocidad y uso local

- **HUD en la barra de entrada**: añade a la izquierda del cuadro de texto un anillo de ocupación de contexto (amarillo al `70%`, rojo al `90%`, con clic para ver el desglose e insertar `/compact` en el borrador) y un medidor instantáneo de `tok/s` sobre ventana de 3 segundos (con análisis degradado para conversaciones de 32MB+ y gráfico interactivo por turno al hacer clic).
- **Abreviatura de modelos en ventanas estrechas**: tanto con nombres anteriores como con los renombrados `Gemini Neon` y `Gemini Helium`, al estrecharse la ventana se omite primero el prefijo de marca y se conserva el modelo y el nivel completos, evitando recortes como `Gem... High`.
- **Selector de modelos y deslizador de razonamiento**: conserva el orden oficial de modelos y la posición del botón de actualización, añadiendo iconos de proveedor, separadores de grupo y un deslizador de nivel de razonamiento con **doble sección Orchestrator + Executor**.
- **Panel de uso local**: muestra una tarjeta compacta en la página de nueva conversación (se oculta automáticamente si la altura de ventana baja de 550px) y abre el panel completo de 53 semanas desde **Ver uso** en la barra lateral, cuya línea temporal de estado de modelos sigue automáticamente los nuevos modelos disponibles. Consulta [docs/es/CONTEXT_BUDGET.md](docs/es/CONTEXT_BUDGET.md).

<table width="100%">
  <tr>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/model-picker.png" width="240" alt="Selector de modelos y deslizador de razonamiento" /><br /><sub>Selector de modelos y nivel de razonamiento</sub></td>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/context-window.png" width="240" alt="Tarjeta de detalle de ventana de contexto" /><br /><sub>Detalle de ventana de contexto</sub></td>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/session-stats.png" width="240" alt="Estadísticas de sesión y gráfico de velocidad" /><br /><sub>Estadísticas de sesión y velocidad en vivo</sub></td>
  </tr>
</table>

### Modo de ahorro de energía con batería

Al desconectar el portátil de la corriente, si **Ajustes → Plugin → Ahorro de energía** está activado (por defecto), se aplican tres medidas automáticamente:

1. Sustituye los efectos intensivos `backdrop-filter` de vidrio esmerilado por fondos sólidos nativos para reducir la carga de composición en la GPU;
2. Detiene los barridos a 60fps y animaciones de pulso continuas, reemplazando la matriz de puntos 2×2 y el texto «Trabajando» en la barra lateral y listas de pasos por **animación paso a paso en CSS puro a 2.2Hz y puntos suspensivos escalonados**, ahorrando energía sin dar sensación de bloqueo;
3. Reutiliza la limitación a 30fps / pausa en segundo plano del lienzo de nieve y amplía los intervalos de sondeo en reposo de la mascota y comprobaciones periódicas.

### Integración de Gemini (experimental)

- Al activarla en **Ajustes → Plugin → Integración de Gemini** (marcada como experimental, sujeta a adaptaciones si cambia la web de Gemini), la barra lateral izquierda sincroniza tu historial de chats de Gemini con caché local cifrada para apertura inmediata, ajuste de altura por arrastre, desplazamiento infinito y menú contextual para fijar, renombrar o eliminar; las cuentas con acceso muestran automáticamente la entrada **Gemini Agent**.
- La vista combinada de doble panel y la vista completa de Gemini desde el botón superior derecho comparten la misma ventana precalentada en segundo plano y sesión aislada, con cambio casi instantáneo y sincronización automática del tema claro/oscuro con Antigravity.

### Generación de imágenes 2K con Google Flow

- Al activarla en **Ajustes → Plugin → Extensiones**, registra automáticamente el servidor MCP local `antigravity-plugin-google-flow` y su Skill asociada, reutilizando la sesión web compartida para invocar Google Flow (Nano Banana), generar imágenes 2K y guardarlas localmente sin pérdida, reduciendo el consumo de la cuota nativa de generación de imágenes de Antigravity.

### Uso del equipo, navegador externo, biblioteca y correcciones nativas

- **Uso del equipo (Computer Use)**: descarga con un clic desde **Ajustes → Uso del equipo** la versión verificada por SHA-256 de Cua Driver `0.77.0`, permitiendo elegir entre «Todo el escritorio» o una lista blanca en «Aplicaciones seleccionadas». Consulta [docs/es/COMPUTER_USE.md](docs/es/COMPUTER_USE.md).
- **Navegador externo**: soporta conexión directa mediante Chrome DevTools MCP y depuración remota (CDP), reutilizando tu navegador habitual con sus sesiones ya iniciadas. Consulta [docs/es/BROWSER_USE.md](docs/es/BROWSER_USE.md).
- **Biblioteca local (Library)**: centraliza en la barra lateral los archivos generados y subidos en las conversaciones con vista previa local sin conexión para imágenes, PDF, documentos Office, Markdown, audio/vídeo y modelos 3D comunes. Consulta [docs/es/LIBRARY.md](docs/es/LIBRARY.md).
- **Correcciones temporales de fallos nativos**: disponibles con interruptores reversibles en **Ajustes → Plugin → Compatibilidad y correcciones nativas** para mitigar la zona de arrastre sobre la barra superior de vista previa en macOS, menús contextuales sin localización, activación accidental de «Ocultar nieve» al pasar el ratón y aparición prematura de la barra de acciones cuando aún hay tareas en segundo plano. Siguen la regla de retirada de 3 versiones oficiales de observación y eliminación en la 4.ª. Consulta [docs/es/NATIVE_WORKAROUNDS.md](docs/es/NATIVE_WORKAROUNDS.md).

## Arquitectura y límites

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/architecture-v2-dark.en.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/images/architecture-v2-light.en.svg" />
    <img src="docs/images/architecture-v2-light.en.svg" alt="Arquitectura de dos procesos y límites de confianza" width="100%" />
  </picture>
</p>

- **Sin tocar el paquete oficial**: los binarios oficiales, `app.asar`, Electron Fuses, firmas digitales y bases de datos de conversaciones permanecen intactos en modo solo lectura.
- **Sin proxy de red**: el inicio de sesión, las conversaciones y las consultas de cuota continúan conectándose directamente desde Antigravity a Google; el plugin no interpone proxies ni reenvía tráfico.
- **Solo loopback local**: el proceso auxiliar se ejecuta con `ELECTRON_RUN_AS_NODE=1`, se conecta únicamente al puerto de depuración en `127.0.0.1` y solo expone su puente a la ventana principal verificada; la vista web integrada de Gemini y los iframes de vista previa mantienen aislamiento en sandbox.
- **Reversible en cualquier momento**: dispone de un interruptor general «Activar plugin» en los ajustes y de scripts `disable` en cada plataforma para detener los servicios en segundo plano y restaurar los iconos originales. Consulta los detalles de privacidad en [docs/es/PRIVACY.md](docs/es/PRIVACY.md).

## Plataformas y estado de firma

| Plataforma | Guía | Estado |
| --- | --- | --- |
| macOS (Apple Silicon / Intel) | [macos/README.es.md](macos/README.es.md) | Plataforma principal de desarrollo con verificación completa en hardware real; mascota universal y lanzador `.app` firmados y notarizados con Apple Developer ID |
| Windows 11 (x64 / ARM64) | [windows/README.es.md](windows/README.es.md) | Todos los scripts `.ps1`, lanzadores para ambas arquitecturas y la mascota nativa cuentan con firma de código de fuente abierta Certum; recopilando comentarios en equipos reales para funciones avanzadas de escritorio |
| Linux (x86-64 / ARM64) | [linux/README.es.md](linux/README.es.md) | Funciones compartidas y mascota nativa en ambas arquitecturas listas y cubiertas por pruebas automatizadas y CI |

> La versión estable actual es `v2.0.0`. Para ejecutar la batería completa de pruebas unitarias localmente: `node --test tests/*.test.cjs`.

## Documentación

- Instalación por plataforma: [macOS](macos/README.es.md) · [Windows](windows/README.es.md) · [Linux](linux/README.es.md)
- Configuración y funciones: [Referencia de configuración](docs/es/CONFIGURATION.md) · [Ventana de contexto y presupuesto de tokens](docs/es/CONTEXT_BUDGET.md) · [Biblioteca local](docs/es/LIBRARY.md)
- Extensiones de automatización: [Uso del equipo (Computer Use)](docs/es/COMPUTER_USE.md) · [Navegador externo](docs/es/BROWSER_USE.md)
- Compatibilidad y seguridad: [Seguimiento y retirada de correcciones nativas](docs/es/NATIVE_WORKAROUNDS.md) · [Compatibilidad con el host](docs/HOST_COMPATIBILITY.md) · [Privacidad y límites de datos](docs/es/PRIVACY.md) · [Mecanismo de actualización](docs/es/UPDATES.md)
- Desarrollo: [Guía de desarrollo](docs/DEVELOPMENT.md) · [Guía de contribución](CONTRIBUTING.md)

## Agradecimientos y licencia

- Agradecimientos a [Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin), cuyo enfoque multiplataforma no intrusivo sirvió como punto de partida antes de la evolución independiente y reescritura hacia la versión 2.0.
- Agradecimientos a [WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools) y [0DNANCY/agy-claude-style](https://github.com/0DNANCY/agy-claude-style) por sus ideas en el panel local de uso, el HUD de contexto y la adaptación de interfaz.
- Agradecimientos a los mantenedores de código abierto de Playwright, Cua Driver y los ecosistemas gráficos de cada plataforma.

El código de este repositorio se publica bajo licencia [0BSD](LICENSE). Las marcas comerciales y el software oficial de Google, Antigravity y Gemini pertenecen a Google; consulta [NOTICE.md](NOTICE.md).
