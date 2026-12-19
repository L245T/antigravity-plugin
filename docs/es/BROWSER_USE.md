<p align="center">
  <a href="../BROWSER_USE.md">简体中文</a> · <a href="../en/BROWSER_USE.md">English</a> · <a href="../zh-TW/BROWSER_USE.md">繁體中文</a> · <a href="../ja/BROWSER_USE.md">日本語</a> · <a href="../ko/BROWSER_USE.md">한국어</a> · <strong>Español</strong> · <a href="../fr/BROWSER_USE.md">Français</a> · <a href="../de/BROWSER_USE.md">Deutsch</a>
</p>

# Navegador externo (External Browser)

Conecta tu navegador Chromium habitual y tus sesiones ya iniciadas mediante la herramienta oficial Chrome DevTools MCP de Google, sin instalar extensiones de navegador ni paquetes manuales. Para el navegador integrado u otros backends nativos, consulta la [documentación oficial del navegador de Antigravity](https://antigravity.google/docs/browser).

## Pasos de conexión

1. Abre **Ajustes → Navegador → Navegador externo (Settings → Browser → External browser)** y activa el interruptor.
2. Selecciona el navegador que deseas conectar:
   - **macOS / Linux**: pulsa **Conectar navegador (Connect browser)** y el plugin abrirá directamente la página de ajustes de depuración remota del navegador.
   - **Windows**: copia la dirección mostrada en la página de ajustes, pégala en la barra de direcciones del navegador y entra en los ajustes de **Depuración remota (Remote debugging)**.
3. Activa **Permitir depuración remota (Allow remote debugging)** en el navegador. En Windows, vuelve a Antigravity y pulsa **Conectar navegador**. Después acepta la solicitud de autorización que mostrará el navegador. Si tienes varios perfiles, ventanas o aplicaciones PWA abiertas, el cuadro de autorización puede aparecer en otra ventana; revísalas. Una vez conectado, el estado en la página de ajustes se actualiza automáticamente.

Con la conexión establecida, puedes pedir directamente en la conversación que Antigravity use tu navegador conectado para navegar por páginas, hacer clic, rellenar formularios, inspeccionar el DOM, tomar capturas o depurar la consola y las peticiones de red. La autorización cubre la instancia conectada del navegador, no pestañas individuales de forma aislada.

La primera conexión puede tardar unos segundos mientras el componente oficial inicializa la pestaña activa y la interfaz muestra un indicador de progreso. Si cerraste por error el cuadro de autorización del navegador, vuelve a pulsar **Conectar navegador**. Si no aparece la opción de depuración remota, actualiza tu navegador (el soporte varía entre derivados de Chromium). Actualmente no se escanean directorios de perfil personalizados. El plugin nunca reinicia el navegador, modifica sus preferencias, copia perfiles ni expone puertos de depuración en segundo plano por su cuenta.

## Controles

- **Navegador (Browser)**: cambia el navegador de destino y cierra automáticamente la sesión previa de la herramienta.
- **Activar / Desactivar**: al desactivar cierra el proceso de la herramienta y elimina su entrada MCP exclusiva, dejando visible solo el interruptor.

El navegador seleccionado se recuerda localmente. Cuando el navegador lo permite se reutiliza la autorización existente de depuración remota, aunque el navegador puede volver a pedir confirmación cuando sea necesario. Las reglas nativas de aprobación de herramientas MCP de Antigravity siguen vigentes. Las herramientas del navegador externo solo son visibles para el agente nativo de Antigravity y no se exponen a la página web integrada de Gemini.

### Aviso de automatización en el navegador

La barra superior «Un software de pruebas automatizado está controlando el navegador» la muestra el propio navegador y el plugin no puede modificarla ni ocultarla. El agente dispone de la herramienta **release_browser** para soltar el control al terminar; como mecanismo de seguridad, el plugin también desconecta automáticamente tras **60 segundos sin actividad del navegador** (incluida la prueba de conexión), esperando a que finalicen las operaciones en curso. Refrescar la página de ajustes o descubrir herramientas no mantiene viva la conexión ni reconecta automáticamente, y todas las ventanas y pestañas abiertas se conservan. Cualquier nueva tarea de navegador reconectará bajo demanda. El estado **Listo bajo demanda (Ready when needed)** indica que la configuración está verificada y el control está liberado. Si el aviso persiste tras desconectar, desactiva y vuelve a activar **Permitir depuración remota** en la página de ajustes del navegador para restablecerlo. No utilices argumentos de arranque para ocultar esta barra.

## Compatibilidad

El plugin utiliza directamente el paquete oficial sin bifurcar `chrome-devtools-mcp` (versión auditada fijada actualmente en **1.12.0**). Si la versión integrada en Antigravity es anterior, al conectar se descarga automáticamente esa versión fijada desde npm con verificación de integridad SHA-512 y se extrae en privado dentro del directorio de configuración del plugin, sin requerir el comando `npm`, extensiones de navegador ni copias de perfiles. Si la versión integrada ya cumple el requisito, se reutiliza directamente. Los objetivos oficialmente soportados son Chrome y Chrome for Testing; cuando se detectan Brave, Edge, Chromium, Vivaldi u Opera también aparecen en la lista usando el mismo protocolo DevTools (la compatibilidad concreta depende de cada navegador). En macOS se escanean automáticamente los navegadores compatibles en `/Applications` y `~/Applications`.

El comando nativo `/browser` continúa usando la configuración de navegador propia de Antigravity. Esta función añade un registro MCP independiente con las herramientas oficiales de DevTools sin interceptar el comando nativo.

## Limpieza de la extensión anterior

El plugin ya no despliega ni depende de la antigua extensión Antigravity Browser. Quienes la tuvieran instalada pueden desinstalarla directamente desde el gestor de extensiones del navegador sin afectar a perfiles, sesiones iniciadas ni historial.

## Documentación de origen

- [Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp)
- [Configuración de conexión del navegador](https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/main/docs/configuration.md)
- [Documentación del comando nativo `/browser` de Antigravity](https://antigravity.google/docs/commands/browser)
