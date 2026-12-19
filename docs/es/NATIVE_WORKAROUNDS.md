<p align="center">
  <a href="../NATIVE_WORKAROUNDS.md">简体中文</a> · <a href="../en/NATIVE_WORKAROUNDS.md">English</a> · <a href="../zh-TW/NATIVE_WORKAROUNDS.md">繁體中文</a> · <a href="../ja/NATIVE_WORKAROUNDS.md">日本語</a> · <a href="../ko/NATIVE_WORKAROUNDS.md">한국어</a> · <strong>Español</strong> · <a href="../fr/NATIVE_WORKAROUNDS.md">Français</a> · <a href="../de/NATIVE_WORKAROUNDS.md">Deutsch</a>
</p>

# Seguimiento y política de retirada de correcciones de fallos nativos

El plugin ofrece dos interruptores independientes en **Ajustes → Plugin → Compatibilidad y correcciones nativas** para mitigar temporalmente defectos conocidos del cliente oficial de Antigravity sin modificar sus binarios:

- **Corregir problemas conocidos de interfaz nativa** (`nativeWorkarounds`, implementado en [common/native-workarounds.js](../../common/native-workarounds.js))
- **Corregir problemas conocidos de funcionalidad nativa** (`nativeFunctionalWorkarounds`, implementado en [common/native-workarounds.js](../../common/native-workarounds.js))

> Todas las correcciones son parches reversibles en tiempo de ejecución. Si notas algún comportamiento anómalo, actualiza primero a la última versión de Antigravity o desactiva el interruptor correspondiente en los ajustes en cualquier momento.

## Ciclo de vida y política de retirada 3+1

Para evitar acumular parches obsoletos con el paso de las versiones oficiales —o interferir con nuevas capacidades nativas—, todas las correcciones siguen una regla uniforme de **«compatibilidad condicional durante 3 versiones oficiales de Antigravity y eliminación directa en la 4.ª versión oficial»** (el conteo se basa en **versiones oficiales de Antigravity**, no en parches internos del plugin):

| Fase | Condición de entrada | Comportamiento del plugin | Duración |
| --- | --- | --- | --- |
| **1. Activa (Active)** | El defecto sigue presente en la última versión oficial de Antigravity auditada | Activada por defecto; el usuario puede apagarla en ajustes | Hasta confirmación de corrección oficial |
| **2. Compatibilidad condicional (Conditional)** | Una versión oficial de Antigravity (versión 1 del contador) corrige el fallo o incorpora capacidad equivalente | Cambia a **detección de características en tiempo de ejecución (Feature Detection)**: cede automáticamente (`no-op`) en versiones corregidas y solo actúa como respaldo en clientes antiguos | **3 versiones oficiales consecutivas de Antigravity** (versiones 1, 2 y 3 incluida la primera corregida) |
| **3. Retirada (Removed)** | Supera 3 versiones oficiales consecutivas de Antigravity sin regresiones | **Al adaptar la 4.ª versión oficial de Antigravity se elimina directamente** la lógica, estilos y textos de ajuste, archivando el registro aquí e invitando a actualizar Antigravity | Eliminación permanente |

> **Gestión de regresiones**: si el defecto reaparece en una versión oficial nueva durante la ventana condicional de 3 versiones (regresión), se detiene la cuenta atrás y la entrada vuelve a la **Fase 1 (Activa)**.

---

## Matriz de versiones por defecto

> Última auditoría frente al paquete oficial de escritorio: **Antigravity `2.39.0`** (fecha de auditoría: `2026-12-08`).

| ID | Categoría | Resumen del problema | Interruptor | Versiones oficiales afectadas | Primera versión oficial corregida / nativa | Fase actual | Contador de retirada (versiones oficiales: ventana de 3 → retirada en la 4.ª) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `UI-01` | Interfaz | En macOS, los botones superiores de vista previa de medios quedan tapados por la zona de arrastre de la barra de título | Corregir problemas conocidos de interfaz nativa | `≤ 2.39.0` | Sin corregir | Activa | Sin iniciar cuenta atrás |
| `UI-02` | Interfaz | Al colapsar una tarjeta de confirmación o pregunta en línea, el viewport de la conversación queda en blanco o desalineado ocasionalmente | Corregir problemas conocidos de interfaz nativa | `≤ 2.37.x` (muy mitigado en `2.38.0+`) | `2.38.0` (anclaje final añadido a la lista virtualizada, en observación) | Compatibilidad condicional (activación por síntoma) | `0 / 3` (pendiente de confirmar estabilidad continua para iniciar cuenta atrás) |
| `UI-03` | Interfaz | El clic derecho en filas de conversación y encabezados de proyecto de la barra lateral abre el menú DOM de tres puntos localizable | Corregir problemas conocidos de interfaz nativa | `≤ 2.39.0` (`2.38+` conectó un NSMenu nativo del sistema no localizable y sin edición de proyecto) | Sin menú contextual DOM localizable | Activa | Sin iniciar cuenta atrás |
| `UI-04` | Interfaz | Al pasar el cursor sobre el borde superior del cuadro de entrada aparece el botón flotante «Ocultar nieve (hide snow)» | Corregir problemas conocidos de interfaz nativa | `≤ 2.39.0` | Botón flotante aún presente (`2.38+` añadió menú contextual; `2.39.0` incorpora icono Material `close` y doble lienzo festivo) | Activa | Sin iniciar cuenta atrás |
| `UI-05` | Interfaz | La barra de acciones de fin de turno (copiar/bifurcar/duración) aparece antes de tiempo mientras aún hay tareas en segundo plano o subagentes ejecutándose | Corregir problemas conocidos de interfaz nativa | `≤ 2.42.x` | Sin corregir | Activa | Sin iniciar cuenta atrás |
| `UI-06` | Interfaz | Los proyectos locales y subtítulos de sesiones en la barra lateral repiten innecesariamente la etiqueta `This computer` | Corregir problemas conocidos de interfaz nativa | `≤ 2.42.x` | Sin corregir | Activa | Sin iniciar cuenta atrás |
| `FN-01` | Funcionalidad | En modo cola, enviar un mensaje mientras existe una pregunta activa del modelo (`ask_question`) cancela la pregunta y salta la cola para enviarse de inmediato | Corregir problemas conocidos de funcionalidad nativa | `≤ 2.39.0` | Sin corregir | Activa | Sin iniciar cuenta atrás |

---

## Verificación técnica y reglas de detección por elemento

### `UI-01`: Botones superiores de vista previa de medios en macOS bloqueados por la zona de arrastre

- **Síntoma**: al abrir el modal de vista previa de imagen/vídeo (`[data-testid="media-modal"]`) en macOS, la barra superior de acciones (copiar, descargar, cerrar) cae dentro de la zona arrastrable de la barra de título transparente de Electron, por lo que pulsar un botón arrastra la ventana.
- **Auditoría (`2.38.0`)**: **sigue presente**. `desktopWindow.enableDrag` es `true` por defecto en Electron en macOS; aunque el modal de ajustes declara explícitamente `WebkitAppRegion: "no-drag"`, `media-modal`, `media-modal-header` y su contenedor exterior aún carecen de `no-drag`.
- **Corrección del plugin**: inyecta `-webkit-app-region: no-drag !important` sobre `[data-testid="media-modal"]` y sus botones internos.
- **Condición para pasar a condicional**: cuando el `media-modal` oficial o su contenedor declaren explícitamente `-webkit-app-region: no-drag`, cambiar a comprobación de estilo computado para ceder automáticamente e iniciar la cuenta atrás 3+1.

### `UI-02`: Viewport de conversación en blanco tras colapsar tarjetas de confirmación/pregunta

- **Síntoma**: tras enviar o plegar una tarjeta en línea de permiso o pregunta al final del chat, la altura desplazable de la lista virtualizada cae de golpe y el viewport queda ocasionalmente en una zona vacía o despegado del fondo.
- **Auditoría (`2.38.0`)**: **notablemente mitigado; mantenido en observación como respaldo de bajo coste**. La lista virtualizada de `2.38.0` incorporó `anchorTo === "end"` y compensación `pendingScrollAnchor`; la rutina `recoverScroll` del plugin solo interviene tras pulsar un botón de confirmación y únicamente si detecta realmente que no hay mensajes visibles en el viewport o que hubo una caída brusca de anclaje al final, sin alterar el desplazamiento en uso normal.
- **Condición de retirada**: tras confirmar la desaparición completa del problema en `2.38.0` y versiones posteriores, iniciar la ventana de 3 versiones y eliminar en la 4.ª.

### `UI-03`: Redirigir el clic derecho en barra lateral al menú DOM de tres puntos localizable

- **Síntoma**: en versiones anteriores, las filas de conversación (`[data-testid="conversation-row-sidebar"]`) y encabezados de proyecto (`[data-testid="project-header"]`) no admitían clic derecho; aunque `2.38.0` conectó `window.electronNative.showContextMenu`, despliega un **menú nativo del sistema en inglés (AppKit NSMenu)** renderizado por el proceso principal fuera del DOM y congelado por `contextBridge`, impidiendo localizar sus opciones y ocultando el acceso «Editar icono/color de proyecto» inyectado en el menú DOM de tres puntos.
- **Auditoría (`2.38.0`)**: **se mantiene activa**. Con «Corregir problemas conocidos de interfaz nativa» activado, el plugin intercepta el clic derecho en filas de conversación, encabezados de proyecto y la zona de nieve superior (`[data-testid="holiday-snow-ridge-hit"]`) para abrir el menú DOM completamente localizado con edición de apariencia del proyecto (o la opción localizada «Ocultar nieve»); al apagar el interruptor vuelve al instante al menú nativo del sistema de 2.38.0.
- **Condición de retirada**: cuando el cliente oficial ofrezca menús contextuales localizados nativamente o un menú contextual DOM personalizable, iniciar el ciclo 3+1.

### `UI-04`: Ocultar el botón flotante «Ocultar nieve (Hide snow)» al pasar el cursor

- **Síntoma**: con los adornos festivos activos, acercar el ratón al borde superior del cuadro de entrada despliega automáticamente el botón «Ocultar nieve (Hide snow)», provocando clics accidentales y distracción visual.
- **Auditoría (`2.39.0`)**: **sigue presente**. En `2.39.0` el botón flotante (`[data-testid="holiday-frost-dismiss-button"]`) incrusta un icono Material (`textContent` concatenado como `"hide snowclose"`, `aria-label="Hide Seasonal Touches"`) y se añade el lienzo de escarcha `[data-testid="holiday-frost-overlay"]`. El plugin identifica ahora el botón directamente por `data-testid` filtrando el texto del icono y aplica la limitación de fotogramas de ahorro de energía a ambos lienzos (nieve y escarcha).
- **Corrección del plugin**: oculta el botón flotante al pasar el cursor y solo lo muestra al hacer clic derecho sobre la franja de nieve superior del cuadro de entrada.
- **Condición de retirada**: si el cliente oficial elimina el botón flotante al pasar el cursor (dejando solo el menú contextual o el interruptor en ajustes), iniciar el ciclo 3+1.

### `FN-01`: Enviar un mensaje en modo cola durante una pregunta del modelo la cancela y se salta la cola

- **Síntoma**: con «Mensajes en cola (Queued messages)» configurado en **Encolar (Queue / `WHEN_IDLE`)** y una pregunta activa del modelo mediante `ask_question`, enviar un nuevo mensaje desde el cuadro de entrada cancela directamente la pregunta sin responder y fuerza su envío inmediato por delante de mensajes ya encolados.
- **Auditoría (`2.38.0`)**: **sigue presente**. La función de envío `U6c` en `2.38.0` continúa codificando de forma rígida que, si existe `cancelActiveQuestionBeforeSend`, se invoque incondicionalmente y se sobrescriba `deliveryStrategy` con `NEXT_INVOCATION`.
- **Corrección del plugin**: instala una guarda dinámica reversible sobre `cancelActiveQuestionBeforeSend` antes del envío; cuando el usuario está en modo cola y no usa `Alt+Enter` ni el botón «Enviar ahora» de la tarjeta de cola, devuelve `undefined` para mantener la pregunta activa y respetar el orden de la cola.
- **Condición para pasar a condicional**: cuando el cliente oficial respete `WHEN_IDLE` en `U6c`, cambiar a detección de comportamiento en tiempo de ejecución (ceder si el cliente deja de sobrescribir la estrategia) e iniciar el ciclo 3+1.

---

## Lista de verificación previa a cada lanzamiento

Antes de publicar una actualización del plugin junto a una nueva versión de Antigravity, actualiza este documento y el código siguiendo estos pasos:

1. Revisa el estado de los elementos anteriores en el paquete frontend oficial más reciente de Antigravity y registra la nueva versión y fecha auditadas.
2. Si algún defecto ya fue corregido oficialmente:
   - Cámbialo a detección de características en tiempo de ejecución (cesión en versiones nuevas y respaldo en antiguas), actualiza su estado a **Compatibilidad condicional** y comienza el conteo de 3 versiones.
3. Avanza el contador de versiones de las entradas en fase **Compatibilidad condicional** (`1/3` → `2/3` → `3/3`) únicamente cuando salga una **nueva versión oficial de Antigravity** sin regresiones; los lanzamientos menores o hotfixes del plugin no consumen contador.
4. Cuando un elemento llegue a la **4.ª versión oficial de Antigravity** sin regresiones:
   - Elimina su lógica de `common/native-workarounds.js`;
   - Limpia las entradas correspondientes en `common/app-settings.js` y `common/locales.json` (los 8 idiomas);
   - Actualiza `tests/native-workarounds.test.cjs` y registra la versión de retirada en la sección «Archivo de retiradas» más abajo.

## Archivo de retiradas

(Todavía no hay entradas retiradas definitivamente; `UI-03` fue la primera candidata evaluada para el ciclo de retirada 3+1.)
