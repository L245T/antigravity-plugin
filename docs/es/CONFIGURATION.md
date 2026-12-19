<p align="center">
  <a href="../CONFIGURATION.md">简体中文</a> · <a href="../en/CONFIGURATION.md">English</a> · <a href="../zh-TW/CONFIGURATION.md">繁體中文</a> · <a href="../ja/CONFIGURATION.md">日本語</a> · <a href="../ko/CONFIGURATION.md">한국어</a> · <strong>Español</strong> · <a href="../fr/CONFIGURATION.md">Français</a> · <a href="../de/CONFIGURATION.md">Deutsch</a>
</p>

# Referencia de configuración y uso

Consulta las instrucciones de instalación en el [README principal](../../README.es.md) y en las guías de [macOS](../../macos/README.es.md), [Windows](../../windows/README.es.md) y [Linux](../../linux/README.es.md).

## Opciones de la página de ajustes

### Apariencia (Settings → Appearance)

- **Icono de la aplicación**: fijo en Antigravity, fijo en Gemini o **Dinámico**, de modo que los iconos de la barra de tareas/Dock y de la bandeja del sistema cambian automáticamente según la vista activa.
- **Idioma**:
  - **Idioma de la interfaz**: desplegable con seguimiento del sistema y 8 idiomas completos (`English`, `简体中文`, `繁體中文`, `日本語`, `한국어`, `Español`, `Français`, `Deutsch`). La localización se aplica en la capa de renderizado, cede automáticamente si detecta soporte i18n oficial nativo y se revierte al instante al volver a inglés o desactivar el plugin.
  - **Sincronizar idioma de planificación del agente**: activado por defecto. Mantiene un bloque delimitado por comentarios de inicio y fin en `~/.gemini/GEMINI.md` para que los planes, resúmenes de estado y conclusiones del agente sigan el idioma activo de la interfaz sin añadir latencia de herramientas en el primer turno; se elimina automáticamente al desactivar la opción o volver a inglés sin tocar tus propias reglas.
  - **Traducir automáticamente al desplegar el razonamiento**: activado por defecto en idiomas distintos del inglés. Al desplegar un bloque de pensamiento, traduce por párrafos mediante Google Translate con cola de concurrencia en el proceso principal, combinación de segmentos y enfriamiento ante respuestas 429/403 sin consumir cuota de Gemini; los párrafos completados se guardan en una caché LRU independiente sin parpadeos y cada bloque incluye un botón para ver el texto original.
  - **Sincronizar automáticamente títulos de nuevas conversaciones**: desactivado por defecto para no retrasar el primer turno. Si se activa, traduce al idioma actual el título en inglés por defecto únicamente en nuevas conversaciones con tareas de varios pasos.
- **Tarjeta local de resumen de uso en inicio**: activada por defecto; muestra centradas en la página de nueva conversación 6 métricas KPI locales, el mapa de calor de actividad y la equivalencia aproximada en palabras (se oculta automáticamente si la altura de ventana es inferior a 550px para dejar espacio al cuadro de entrada). Al pulsar **Ver uso** en la barra lateral se abre el panel completo de 53 semanas con una línea temporal de estado de modelos que se actualiza automáticamente con los nuevos modelos disponibles.
- **Reemplazar el indicador nativo de contexto**: ubicado bajo la sección nativa **Apariencia → Ajustes avanzados → Diseño de conversación** (activado por defecto). Lee directamente los datos nativos de contexto y calibra el límite según el modelo y el nivel de razonamiento; al desactivarlo cede el espacio al control original de inmediato.
- **Barra lateral**: expandida, compacta (solo navegación e iconos de proyecto) o despliegue al pasar el ratón.
- **Biblioteca**: muestra u oculta el acceso «Biblioteca» en la barra lateral; al ocultarlo conserva tus favoritos y rutas añadidas manualmente.

### Plugin (Settings → Plugin)

<p align="center">
  <img src="../images/settings-plugin.png" width="760" alt="Página Ajustes → Plugin" />
</p>

- **Actualizaciones del plugin**: controla la comprobación e instalación automáticas, la comprobación manual, la **Recarga en caliente con un clic** (conservando la ventana y el estado de Gemini) y el interruptor general **Activar plugin**.
- **Integración de Gemini (experimental)**: esta tarjeta advierte del carácter experimental y del riesgo de adaptación ante cambios en la web de Gemini:
  - **Activar integración de Gemini**: añade **Chats de Gemini** y **Gemini Agent** (detectado automáticamente según permisos de la cuenta) en la barra lateral izquierda.
  - **Precalentar Gemini en segundo plano**: activado por defecto; precalienta la vista integrada tras arrancar para reducir la espera en la primera apertura.
  - **Chats de Gemini en la barra lateral**: sin límite dinámico por defecto, o configurable a los últimos 5/10/20/30 chats o desactivado; guarda localmente con permisos `0o600` los últimos 50 títulos y enlaces para abrir al instante, con ajuste de altura arrastrando el borde inferior, carga al desplazarse, refresco manual o seguro en segundo plano y menú contextual para fijar, renombrar o eliminar.
  - **Adaptar estilo al espacio de trabajo de Gemini**: activado por defecto; habilita la vista combinada de doble panel (conserva la barra lateral izquierda y los botones superiores, ocultando la barra lateral duplicada y los avisos de descarga de la web) y sincroniza en vivo el tema claro/oscuro del cliente.
  - **Generación de imágenes 2K con Google Flow**: al activarse registra automáticamente el servidor MCP local `antigravity-plugin-google-flow` y su Skill para reutilizar la cuota web de Google Flow y guardar imágenes 2K en disco.
- **Mejoras de interfaz**: estilizado del panel derecho de espacio de trabajo extendido, sincronización global del color de acento con el valor nativo `var(--primary)` en modo claro/oscuro y borde luminoso animado.
- **Ahorro de energía**:
  - **Modo de ahorro de energía con batería**: activado por defecto. Detecta la desconexión eléctrica mediante la interfaz nativa del sistema (`pmset` en macOS, `power_supply` en Linux y `PowerStatus` en Windows) y aplica automáticamente:
    1. Reemplazo del desenfoque intensivo `backdrop-filter` por colores sólidos de tarjeta nativos en toda la aplicación;
    2. Detención de barridos a 60fps y animaciones de pulso continuas, sustituyendo la matriz 2×2 y el texto «Trabajando» de la barra lateral y listas de pasos por **animación paso a paso en CSS puro a 2.2Hz y puntos suspensivos escalonados** para ahorrar energía sin parecer congelado;
    3. Reutilización de la limitación a 30fps / pausa sin foco del lienzo de nieve, desvanecimiento de brillos con batería y ampliación de los intervalos de sondeo en reposo de la mascota y comprobaciones periódicas.
- **Compatibilidad y correcciones nativas**:
  - **Corregir problemas conocidos de interfaz nativa**: activado por defecto; mitiga la zona de arrastre sobre la barra superior de vista previa en macOS, el desajuste del viewport al colapsar tarjetas de confirmación, menús contextuales localizables en la barra lateral, activación accidental de «Ocultar nieve» al pasar el ratón, aparición prematura de la barra de acciones del turno con tareas en segundo plano aún activas y la etiqueta redundante `This computer` en proyectos locales de la barra lateral.
  - **Corregir problemas conocidos de funcionalidad nativa**: activado por defecto; evita que enviar un mensaje en modo cola mientras hay una pregunta activa del modelo cancele la pregunta y se salte la cola.
  - Consulta la matriz de versiones y la política de retirada 3+1 completa en [NATIVE_WORKAROUNDS.md](NATIVE_WORKAROUNDS.md).

### Mascota de escritorio (Settings → Desktop Pet)

- **Activar mascota de escritorio**: activada por defecto; si la activas por primera vez y el binario nativo no está instalado en el equipo, muestra automáticamente un asistente tras arrancar; también puedes pulsar **Instalar/Reparar programa** o **Acariciar** en cualquier momento desde esta página.
- **Apariencia y energía**: menús desplegables con iconos para alternar entre las cuatro formas (**Arco Antigravity / Destello Gemini / Orbe Ferrofluido / Banda de Möbius**) y el modo de energía (**Seguir sistema / 3D con corriente / 2D pixel con batería**).
- **Interacción**: cuando aparece una burbuja persistente de confirmación pendiente, finalización o error, **un clic en la mascota** trae al frente la ventana correspondiente y limpia el aviso; el **doble clic** normal enfoca Antigravity en la sesión activa; arrastrar con clic derecho rota el modelo y el menú contextual permite cambiar forma, ángulo, tamaño y modo.

### Inicio de la aplicación (Settings → Application → Startup)

- **Vista inicial**: elige Antigravity, Gemini o **Recordar última vista** (compartida entre ventanas y conservada al reiniciar).
- **Iniciar al iniciar sesión**: configura el arranque automático al iniciar sesión en el escritorio (LaunchAgent en macOS, `~/.config/autostart/` en Linux y acceso directo en la carpeta Inicio del usuario en Windows).

### Atajos (Settings → Shortcuts)

Personaliza el atajo dentro de la ventana para alternar entre Antigravity y Gemini (por defecto `Ctrl+Alt+G`). Permite grabar combinaciones con `Ctrl+Alt` o `Ctrl+Shift`, restablecer el valor predeterminado o desactivarlo; surte efecto de inmediato y no registra atajos globales del sistema.

## Menú de modelos, deslizador de razonamiento y colores de aprobación

- **Selector de modelos**: conserva el orden oficial y la ubicación del botón de actualización, añadiendo iconos de proveedor, líneas divisorias por grupo, descripciones multilingües de modelos y un deslizador elástico de razonamiento con **doble sección Orchestrator + Executor** (recuerda el nivel por modelo en el archivo privado `models.json`).
- **Diseño de barra inferior y abreviatura en ventanas estrechas**: a la izquierda del cuadro de texto agrupa `+`, botón multiagente, anillo de contexto y medidor instantáneo `tok/s`; a la derecha coloca el selector de modelos, el nivel de aprobación con codificación semántica sin bordes (azul = solicitar revisión, verde = estándar, ámbar = automático, rojo = turbo), voz y envío. Al estrechar la ventana, todos los modelos nuevos y anteriores omiten primero el prefijo de proveedor para conservar el nombre completo del modelo (por ejemplo, `Gemini Neon High` → `Neon High`).

## Activación, pausa y desactivación completa

Al desactivar **Activar plugin** en **Ajustes → Plugin → Actualizaciones del plugin** y confirmar, el plugin desconecta el uso del equipo y el navegador externo, detiene la mascota de escritorio, retira los elementos inyectados y restaura los iconos nativos, conservando todas tus preferencias, sesiones y borradores. Puedes volver a activarlo en cualquier momento desde el mismo lugar (los permisos de escritorio y navegador no se reactivan en silencio y requieren volver a habilitarse manualmente).

Para detener por completo el servicio auxiliar en segundo plano:

- macOS: `./macos/disable.sh`
- Linux: `./linux/disable.sh`
- Windows: consulta [windows/README.es.md#actualización-y-desactivación](../../windows/README.es.md#actualización-y-desactivación)

## Sesión de Gemini y dos modos de vista

Gemini se ejecuta en una sesión WebView persistente e independiente: los enlaces externos se abren en el navegador predeterminado del sistema, los flujos de inicio de sesión de Google permanecen dentro de la vista integrada y no se importan cookies del navegador del sistema ni se reutilizan credenciales nativas de Antigravity.

- **Vista combinada de doble panel**: al hacer clic en un chat de Gemini o en `+` en la barra lateral izquierda, se mantiene la barra lateral de Antigravity y la página real de Gemini se carga a la derecha mientras el botón superior derecho permanece como **Gemini**.
- **Gemini nativo a pantalla completa**: al pulsar **Gemini** en la esquina superior derecha se entra en Gemini a pantalla completa (con su barra lateral nativa y tema sincronizado) y el botón cambia a **Antigravity** para volver con un clic; ambas vistas permanecen montadas y cambiar entre ellas no pierde borradores.

El aislamiento sandbox y el aislamiento de contexto de la WebView permanecen activos: la página de Gemini no tiene acceso a Node.js, a las API de preload de Antigravity ni al puente de ajustes del plugin.

## Directorios de datos locales y estructura del repositorio

- macOS: `~/Library/Application Support/antigravity-plugin/` (el runtime reside en `runtime/`)
- Linux: `~/.config/antigravity-plugin/` y `~/.local/share/antigravity-plugin/`
- Windows: `%APPDATA%\antigravity-plugin\` y `%LOCALAPPDATA%\antigravity-plugin\`

Directorios principales del repositorio:

- `common/`: inyección de renderizado multiplataforma compartida, páginas de ajustes, diccionarios de 8 idiomas, servicio de traducción con control de límites, preferencias y daemon auxiliar.
- `native/pet/`: código fuente de la mascota de escritorio para macOS (Swift/Metal), Windows (C++20/D3D11) y Linux (C++20/X11/EGL/GLES3) y protocolo de estado compartido.
- `native/launcher-windows/`: código fuente del lanzador gráfico de Windows (`x64` / `arm64`).
- `macos/`, `linux/`, `windows/`: lanzadores por plataforma, acople de iconos, inicio automático y scripts de instalación y desactivación.
- `tests/`: pruebas unitarias de Node y pruebas de regresión de navegador con Playwright; `common/distribution.json` lista los archivos realmente distribuidos.

## Uso del equipo y avisos

- Configuración y permisos de uso del equipo en [COMPUTER_USE.md](COMPUTER_USE.md).
- Atribución de marcas y recursos en [NOTICE.md](../../NOTICE.md) y [assets/SOURCES.md](../../assets/SOURCES.md).
