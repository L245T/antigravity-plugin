<p align="center">
  <a href="../UPDATES.md">简体中文</a> · <a href="../en/UPDATES.md">English</a> · <a href="../zh-TW/UPDATES.md">繁體中文</a> · <a href="../ja/UPDATES.md">日本語</a> · <a href="../ko/UPDATES.md">한국어</a> · <strong>Español</strong> · <a href="../fr/UPDATES.md">Français</a> · <a href="../de/UPDATES.md">Deutsch</a>
</p>

# Mecanismo de actualización del plugin

Tras instalar una vez mediante el script de tu plataforma (macOS, Linux o Windows), puedes gestionar la versión del plugin directamente desde **Ajustes → Plugin → Actualizaciones del plugin (Settings → Plugin → Plugin updates)**.

- **Instalar actualizaciones del plugin automáticamente**: activado por defecto en instalaciones estables gestionadas. El auxiliar comprueba actualizaciones cada 24 horas (y realiza una comprobación poco después del primer arranque tras instalar); la marca temporal de la última comprobación persiste entre reinicios y solo se ejecuta mientras el auxiliar está activo.
- **Recarga en caliente**: reinjecta los módulos más recientes de la capa de renderizado manteniendo abiertas tus sesiones de Gemini; en instalaciones con sincronización de código fuente aplica primero los cambios locales automáticamente. En Windows utiliza apagado ordenado y reintentos con retroceso en canal con nombre para evitar bloqueos de ventana.
- **Comprobar actualizaciones del plugin**: consulta GitHub inmediatamente sin esperar al ciclo de 24 horas, incluso con las actualizaciones automáticas desactivadas. Muestra avisos claros ante errores de red, ausencia de lanzamientos estables o límites de tasa de la API de GitHub.
- **Instalar actualización (con diálogo previo entre versiones)**: al pulsarlo muestra primero las indicaciones específicas de tu plataforma (macOS / Windows / Linux) para actualizaciones entre versiones y, tras confirmar, inicia la instalación de inmediato. También intercepta el acceso nativo «Reiniciar para actualizar» de Antigravity para orientar el reinicio; si el cliente oficial se reinicia tras actualizarse sin el argumento de depuración local, las tres plataformas muestran una notificación de escritorio recordando abrirlo desde el lanzador personalizado. Las instalaciones automáticas esperan a que se cierren los ajustes/editor del plugin y a que no haya una configuración de Uso del equipo en curso.
- La página muestra la versión instalada actual, la última versión estable, la hora de la última comprobación y detalles de progreso o error, omitiendo automáticamente versiones preliminares y degradaciones de versión.

## Verificación de seguridad y recuperación por reversión

El actualizador es independiente del mecanismo nativo de Antigravity y descarga paquetes desde los GitHub Releases de **L245T/antigravity-plugin**. Antes de reemplazar cualquier archivo instalado valida estrictamente el tamaño del archivo comprimido, el resumen SHA-256, el hash individual de cada archivo extraído, la plataforma objetivo, el número de versión y la coincidencia con el manifiesto de despliegue `common/distribution.json`, rechazando recorridos relativos, rutas duplicadas y destinos con enlaces simbólicos. El límite de confianza se apoya en HTTPS de GitHub y la titularidad del repositorio (SHA-256 verifica integridad y no equivale a una firma de código independiente del editor).

La actualización reemplaza únicamente los archivos dentro del directorio de runtime del plugin, sin alterar la aplicación oficial de Antigravity, tus conversaciones o configuraciones ni las preferencias del plugin. Durante el reinicio del proceso auxiliar, tanto la interfaz nativa como la vista integrada de Gemini permanecen montadas. Al concluir correctamente se elimina el directorio temporal de transacción; si el nuevo auxiliar falla al arrancar, el actualizador independiente revierte automáticamente a la versión anterior y la vuelve a levantar (si la reversión también se interrumpiera por un fallo del sistema, basta volver a ejecutar el script de instalación de tu plataforma para recuperar).

Un recibo de instalación detecta si los archivos se modificaron manualmente tras instalar. Las copias de desarrollo local y las compilaciones `-dev` o preliminares siguen pudiendo usar **Comprobar actualizaciones del plugin**, pero pausan la sobrescritura automática para no perder tus modificaciones sin publicar. Volver a ejecutar el script de instalación regenera el recibo. El actualizador del plugin nunca modifica tu repositorio Git local.

## Implementación por plataforma

- **macOS**: emplea un subproceso actualizador desacoplado junto con `launchctl bootout` / `bootstrap` para reiniciar el LaunchAgent `com.antigravity-plugin.helper` sin privilegios de administrador; el paquete usa arquitectura universal `darwin-universal` (compatible con Apple Silicon `arm64` e Intel `x64`).
- **Linux**: utiliza una tarea de actualización independiente de `systemd` a nivel de usuario para evitar que el reinicio del auxiliar interrumpa su propia instalación.
- **Windows**: utiliza un proceso en segundo plano desacoplado y el lanzador del usuario actual sin privilegios de administrador ni servicios elevados.

La configuración y el estado de actualizaciones se guardan en `updates/` dentro del directorio de configuración del plugin. Los paquetes de lanzamiento nunca incluyen configuraciones personales, conversaciones, credenciales ni Cua Driver. Los números de versión estable deben ser estrictamente crecientes y no reutilizarse.

## Compilación para mantenedores

`scripts/build-update.cjs` genera a partir de `common/distribution.json` los paquetes `linux-x64`, `win32-x64` y `darwin-universal` junto con el manifiesto `plugin-update.json`; la mascota nativa se compila con `scripts/build-pet-all-local.sh` generando archivos para las arquitecturas soportadas (`darwin-universal`, `win32-x64`, `win32-arm64`, `linux-x64`, `linux-arm64`) y `SHA256SUMS.txt` (macOS firmado y notarizado con Apple Developer ID; scripts, lanzadores y binarios de mascota de Windows firmados con certificado de código abierto Certum). El flujo de publicación en GitHub Actions (`.github/workflows/release.yml`) valida la coherencia de versiones al empujar etiquetas `vX.Y.Z`, ejecuta pruebas de regresión, empaqueta los artefactos y los publica automáticamente en Release. Los usuarios finales no necesitan Git ni herramientas de compilación para actualizar.
