<p align="center">
  <a href="../PRIVACY.md">简体中文</a> · <a href="../en/PRIVACY.md">English</a> · <a href="../zh-TW/PRIVACY.md">繁體中文</a> · <a href="../ja/PRIVACY.md">日本語</a> · <a href="../ko/PRIVACY.md">한국어</a> · <strong>Español</strong> · <a href="../fr/PRIVACY.md">Français</a> · <a href="../de/PRIVACY.md">Deutsch</a>
</p>

# Privacidad y límites de datos

Este repositorio contiene únicamente el código de integración del plugin, casos de prueba genéricos y capturas de interfaz para documentación; no incluye credenciales de cuentas de Google/Microsoft, cookies, historiales de conversaciones, rutas locales de proyectos ni configuraciones privadas.

Los registros de diagnóstico locales, artefactos temporales de compilación y configuraciones personales están excluidos en `.gitignore`. Los scripts de instalación de cada plataforma copian solo los archivos gestionados listados explícitamente en `common/distribution.json`, nunca el repositorio completo.

## Uso del equipo opcional (Computer use)

La integración opcional de Cua Driver guarda localmente únicamente el alcance de acceso, las rutas ejecutables seleccionadas, el manifiesto de capacidades y su entrada MCP dedicada; al desactivar se elimina la entrada MCP y se conservan las opciones locales. Ninguno de estos archivos se sube ni se publica.

- El modo **Todo el escritorio** opera bajo el nivel habitual `standard` del controlador; el contenido de pantalla, información de ventanas y capturas tomadas durante una tarea se devuelven al modelo activo de Antigravity para su procesamiento, por lo que conviene prestar atención a información sensible visible en pantalla.
- El modo **Aplicaciones seleccionadas** se ejecuta en modo `bounded` aplicando estrictamente la lista blanca de aplicaciones.
- El plugin desactiva obligatoriamente la telemetría de los procesos del controlador que inicia (`CUA_DRIVER_RS_TELEMETRY_ENABLED=0`, `CUA_TELEMETRY_ENABLED=0`), no añade reglas globales de autoaprobación y filtra las herramientas para excluir ejecución directa de shell, acceso directo al sistema de archivos y acople a perfiles de navegador.
- La **autoprueba de captura de pantalla** toma una única captura dentro del proceso local del controlador, descarta la imagen inmediatamente en memoria y solo informa de estado superado o pendiente; nunca se envía al modelo ni se guarda en disco.
- **Comprobar actualizaciones de Cua Driver** consulta únicamente la API pública de GitHub Releases de `trycua/cua`, sin enviar credenciales, capturas ni rutas locales.

## Conexión de navegador externo (External browser)

El navegador externo conecta con el navegador elegido en los ajustes mediante el paquete oficial `chrome-devtools-mcp`. Cuando la versión integrada es anterior, el plugin descarga la versión fijada desde npm con verificación SHA-512 y la extrae en privado dentro del directorio de configuración del plugin sin usar extensiones de navegador. El plugin solo lee el archivo de descubrimiento `DevToolsActivePort` del navegador elegido y se conecta a la dirección local en loopback; nunca copia cookies, contraseñas, historial ni perfiles, y desactiva por defecto estadísticas de uso, comprobaciones de actualización y peticiones CrUX del componente oficial. La autorización depende del interruptor de depuración remota del propio navegador; desactivar o cambiar de navegador cierra de inmediato el proceso anterior y elimina su entrada MCP. La página web integrada de Gemini no puede acceder a estas herramientas.

## Comprobación de actualizaciones, idioma de interfaz y traducción del razonamiento

- **Actualizaciones del plugin**: las comprobaciones automáticas y manuales acceden únicamente a la API pública de GitHub Releases de este repositorio (`L245T/antigravity-plugin`) y a su CDN de activos usando un User-Agent genérico, sin enviar conversaciones, datos de cuenta, proyectos ni datos de Uso del equipo.
- **Interfaz en 8 idiomas y sincronización de idioma de planificación**: la preferencia de idioma se guarda únicamente en la configuración local. La localización nativa se ejecuta por completo en la capa local de renderizado y puede revertirse a inglés en un clic. Solo cuando activas **Sincronizar idioma de planificación** (con un idioma distinto del inglés) el plugin escribe en `~/.gemini/GEMINI.md` un bloque claramente delimitado por comentarios de inicio y fin, y lo limpia automáticamente al apagar la opción o volver a inglés sin tocar tus demás reglas globales.
- **Traducción por párrafos del razonamiento (opcional)**: únicamente cuando activas esta opción y despliegas manualmente un bloque de pensamiento, el servicio de traducción del proceso principal envía el texto del párrafo actual a través de una cola con control de concurrencia hacia el endpoint público de Google Translate, sin credenciales, cookies, contexto de código ni metadatos de sesión, y sin consumir cuota de modelos Gemini; las traducciones se guardan únicamente en una caché LRU en memoria.

## Mascota de escritorio, Biblioteca, preferencias de modelos y registros

- **Mascota de escritorio nativa**: el proceso independiente recibe por entrada/salida estándar local únicamente enumeraciones mínimas de estado (reposo/pensando/velocidad de salida/número de satélites/avisos de burbuja) y nunca accede a la red, datos de usuario ni credenciales; solo descarga el archivo firmado verificado por SHA-256 desde los GitHub Releases de este repositorio cuando pulsas instalar o confirmas el asistente inicial.
- **Biblioteca**: escanea bajo demanda en modo solo lectura los directorios locales de artefactos, adjuntos `.user_uploaded` y referencias acotadas de transcripciones, sin copiar originales ni subir archivos a servicios de conversión; solo guarda favoritos y rutas manuales en el archivo local `library.json`.
- **Preferencias de modelos**: los niveles de razonamiento recordados por modelo se guardan localmente en `models.json`.
- **Registros en segundo plano**: los logs del auxiliar registran únicamente códigos de evento acotados y códigos estándar de error del sistema operativo, sin texto de excepciones brutas, pilas de llamadas, rutas locales, URL ni contenidos de documentos o solicitudes.
- **Enlaces externos en Gemini**: se abren mediante el navegador predeterminado del sistema sin transferir cookies ni sesiones de la WebView integrada y sin registrar las direcciones URL.
