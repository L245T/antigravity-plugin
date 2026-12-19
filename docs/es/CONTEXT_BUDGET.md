<p align="center">
  <a href="../CONTEXT_BUDGET.md">简体中文</a> · <a href="../en/CONTEXT_BUDGET.md">English</a> · <a href="../zh-TW/CONTEXT_BUDGET.md">繁體中文</a> · <a href="../ja/CONTEXT_BUDGET.md">日本語</a> · <a href="../ko/CONTEXT_BUDGET.md">한국어</a> · <strong>Español</strong> · <a href="../fr/CONTEXT_BUDGET.md">Français</a> · <a href="../de/CONTEXT_BUDGET.md">Deutsch</a>
</p>

# Ventana de contexto y presupuesto de tokens

En la zona de estado inferior izquierda del cuadro de entrada aparecen dos indicadores en tiempo real: el anillo de ocupación de contexto (`<70%` gris, `70%–89%` amarillo, `≥90%` rojo) y el medidor instantáneo de velocidad `tok/s` junto a él. Ambos se ocultan automáticamente en conversaciones nuevas vacías y aparecen en cuanto hay datos.

- **Pasar el cursor por el anillo**: vista rápida del porcentaje actual y los tokens consumidos.
- **Hacer clic en el anillo**: abre el desglose con instrucciones de sistema y herramientas, uso de conversación, espacio restante, tasa de aciertos de caché, chips de salto a turnos de compactación `#N` y un botón para insertar `/compact` en el borrador del cuadro de entrada (sin enviarlo automáticamente).
- **Hacer clic en el medidor de velocidad**: calcula la velocidad instantánea de generación sobre una ventana de 3 segundos en el turno activo más reciente (filtrando desplazamientos por el historial y fluctuaciones de temporizador) y abre un gráfico desplazable horizontalmente de rendimiento por turno con el ID real del modelo enrutado en backend (por ejemplo `gemini-4-neon-r`) y su marca temporal.
- **Número de turno en cada respuesta**: muestra el índice exacto de turno (como `#75`) junto a la marca temporal en la barra inferior de cada respuesta del asistente, compatible con listas virtualizadas largas e independiente del interruptor de reemplazo del indicador de contexto.

<table width="100%">
  <tr>
    <td width="50%" align="center" valign="top"><img src="../images/context-window.png" width="290" alt="Desglose de ventana de contexto" /><br /><sub>Detalle de ventana de contexto</sub></td>
    <td width="50%" align="center" valign="top"><img src="../images/session-stats.png" width="290" alt="Estadísticas de sesión y gráfico de velocidad" /><br /><sub>Estadísticas de sesión y velocidad en vivo</sub></td>
  </tr>
</table>

## Lectura de datos nativos y calibración de límites

En **Ajustes → Apariencia → Ajustes avanzados → Diseño de conversación**, justo debajo del ajuste nativo «Indicador de contexto y cuota», se ofrece **Reemplazar el indicador nativo de contexto** (activado por defecto):

- **Activado**: lee directamente los datos en vivo de `ContextWindowUsage`, `TrajectoriesContextProvider` y `clientModelConfigs` en Redux de Antigravity, calibra automáticamente el límite según el modelo y el nivel de razonamiento (compatible con nombres nuevos y anteriores como `Gemini Neon`, `Gemini Helium`, `Carbon` o `Hydrogen`) y oculta el icono original duplicado. Además, la **línea temporal de estado de modelos** del panel de uso de 53 semanas sigue dinámicamente los últimos modelos disponibles.
- **Desactivado**: oculta de inmediato el anillo del plugin y devuelve el espacio al control nativo `context-usage-indicator` (el número de turno `#N` en el pie de las respuestas se conserva).
- No modifica ningún indicador de despliegue progresivo oficial ni configuración de cuenta.

Notas sobre la estimación de respaldo cuando no hay datos nativos en tiempo real:

- La capacidad inferida a partir del nombre del modelo y el coste estimado de instrucciones de sistema y herramientas son aproximaciones de referencia;
- Los tokens en caché no se contabilizan dos veces;
- Las métricas de instrucciones ausentes se marcan explícitamente como no disponibles en lugar de simular un 0.

Para los modelos con umbral de compactación conocido, el anillo calcula el avance respecto a ese umbral y el panel muestra tanto el margen restante hasta la compactación como la capacidad total estimada; en los demás modelos el cálculo usa directamente la capacidad total:

- **Gemini Argon / Carbon / Hydrogen**: umbral de compactación estimado de **512,000 tokens** (referencia: [nota oficial de Antigravity](https://x.com/_mohansolo/status/2122119826575646918)).
- **Gemini 3.8 Flash, Claude Opus / Sonnet 5.5 y algunos modelos Orchestrator**: estimación de **256,000 tokens** basada en observaciones históricas del catálogo.
- **Gemini Neon**: capacidad publicada oficialmente de **[1 millón (1M) de tokens](https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-4-neon/)**; la vista de respaldo muestra 1M mientras no se publique un umbral de compactación específico.

## Implementación

- `common/transcript-reader.cjs`: lectura acotada en modo solo lectura de archivos locales de transcripción (con análisis degradado automático para conversaciones de 32MB+ para no perder la velocidad en sesiones extensas) y lectura de solo lectura mediante `node:sqlite` integrado de `gen_metadata` en `~/.gemini/antigravity/conversations/<uuid>.db` (ID real del modelo enrutado, `time_to_first_token` y `streaming_duration`); los archivos sin cambios usan caché y nunca fuerzan desplazamiento de la interfaz.
- `common/context-budget.cjs`: mantiene los contadores globales de conversación y la calibración de doble ancla, descartando automáticamente telemetría legada por turno.
- `common/context-budget.js`: renderiza el anillo y el panel de detalles con cierre mediante `Esc` y posicionamiento adaptativo dentro del viewport.
- El daemon rechaza lecturas de transcripción cuando el plugin está desactivado u ocupado y limpia completamente el DOM y los listeners al descargarse.

## Cobertura de pruebas

Las pruebas de regresión cubren la preservación de contadores globales, el descarte de telemetría legada, el ocultamiento en conversaciones vacías, la cesión al control nativo, la posición en la barra inferior, el renderizado del desglose, las marcas de turnos de compactación y el posicionamiento adaptativo en el viewport.
