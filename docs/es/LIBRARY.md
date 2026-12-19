<p align="center">
  <a href="../LIBRARY.md">简体中文</a> · <a href="../en/LIBRARY.md">English</a> · <a href="../zh-TW/LIBRARY.md">繁體中文</a> · <a href="../ja/LIBRARY.md">日本語</a> · <a href="../ko/LIBRARY.md">한국어</a> · <strong>Español</strong> · <a href="../fr/LIBRARY.md">Français</a> · <a href="../de/LIBRARY.md">Deutsch</a>
</p>

# Biblioteca local (Library)

Abre **Biblioteca (Library)** en la barra lateral justo debajo de **Automatizaciones (Automations)**. La vista predeterminada es **Generados (Generated)**; **Subidos (Uploaded)** muestra los adjuntos de conversaciones y archivos añadidos manualmente; **Todos (All)** combina ambos. La búsqueda, los filtros por tipo de archivo y **Favoritos (Favorites)** funcionan de forma independiente en cada vista, con ordenación por fecha, nombre o tamaño. Cada tarjeta indica su origen y las rutas duplicadas solo se muestran una vez. Al pulsar **Añadir archivos (Add files)** se registran archivos locales compatibles sin copiarlos; **Quitar de la Biblioteca (Remove from Library)** solo elimina la entrada del índice y nunca borra el archivo original.

## Alcance de indexación

La Biblioteca explora únicamente los archivos guardados en los directorios locales de artefactos de conversaciones de Antigravity y los archivos de salida compatibles referenciados en las transcripciones del asistente mediante herramientas de escritura o enlaces de archivo; no escanea tu directorio personal, perfiles del navegador ni árboles completos de proyectos. Los adjuntos locales compatibles bajo `.user_uploaded` de cada conversación aparecen en la vista **Subidos**. Se excluyen metadatos ocultos, registros internos, directorios temporales y enlaces simbólicos. Los adjuntos almacenados solo en remoto, que ya no están en disco o que residen fuera del directorio oficial de subidas pueden añadirse manualmente con **Añadir archivos**.

Pulsa **Actualizar Biblioteca (Refresh Library)** para buscar archivos nuevos o modificados. Para controlar el uso de recursos, existen límites para transcripciones y directorios muy grandes; si el escaneo resulta parcial, la interfaz lo indica y ofrece la opción de añadir archivos manualmente.

Si prefieres ocultar la Biblioteca, desactiva **Ajustes → Apariencia → Biblioteca → Activar Biblioteca**: se quita el acceso de la barra lateral, se cierran las vistas previas y se detiene la indexación, conservando tus favoritos y rutas manuales sin borrar ningún archivo original.

## Capacidades de vista previa local

Las tarjetas de archivo cargan sus miniaturas bajo demanda al entrar en el área visible: las imágenes de mapa de bits (incluidas las mayores de 512 KB), la primera página de PDF y los modelos 3D autocontenidos generan miniaturas; los documentos y HTML muestran un extracto de contenido. Las miniaturas de tarjetas HTML nunca ejecutan scripts ni cargan recursos en línea. Los archivos no compatibles o que superan el límite de tamaño conservan un icono de tipo. El sistema utiliza un único renderizador en sandbox y una caché acotada en memoria; al cerrar o desactivar la Biblioteca se libera el renderizador de inmediato y las miniaturas nunca se escriben en disco.

| Formato | Vista previa integrada |
| --- | --- |
| DOCX | Renderizado paginado de solo lectura con formato estándar, imágenes y tablas (algunas funciones avanzadas de Word pueden variar ligeramente) |
| XLSX | Pestañas de hojas y valores guardados en celdas, hasta 1,000 filas × 100 columnas por hoja (sin recálculo de fórmulas ni gráficos) |
| PPTX | Texto de diapositivas e imágenes incrustadas (no es una reproducción fiel al píxel ni reproductor de animaciones) |
| Markdown, texto plano, TeX | Vista formateada de Markdown o código fuente (sin compilación de TeX) |
| Imágenes, audio y vídeo | Visualización y reproducción locales mediante los códecs integrados de Chromium |
| PDF | Renderizado sin conexión con PDF.js, con paginación y selección de texto |
| GLB, glTF autocontenido, STL, OBJ, PLY | Rotación, zoom y desplazamiento 3D interactivos (sin texturas externas, búferes externos ni extensiones de descompresión) |
| HTML | Vista previa interactiva aislada en sandbox; bloquea recursos externos por defecto y permite habilitar HTTPS solo para la vista activa mediante **Permitir recursos en línea** |
| ODT, ODS, ODP, RTF | Listados con opción de localizar en el gestor de archivos y abrir con la aplicación de escritorio predeterminada |

Los archivos mayores de 25 MiB siguen apareciendo en la lista pero no se cargan en el visor integrado. Puedes pulsar **Mostrar en carpeta (Show in folder)** para localizar el archivo original; los archivos generados con origen trazable también incluyen **Abrir conversación (Open conversation)**.

Para PDF, Markdown, audio y vídeo, si la conversación de origen ya contiene el enlace correspondiente, **Abrir en Antigravity (Open in Antigravity)** lo abre directamente en el panel lateral nativo.

Al seleccionar texto dentro de una vista previa de documento compatible y pulsar **Comentar selección (Discuss selection)**, el plugin añade la ruta del archivo y el fragmento elegido al borrador del cuadro de entrada nativo, conservando el borrador existente sin enviarlo automáticamente.

## Procesamiento exclusivamente local

Todos los motores de vista previa vienen empaquetados sin conexión con el plugin y se cargan bajo demanda; ningún documento se sube a servicios de conversión en línea. El visor se ejecuta en un iframe aislado con origen opaco (`opaque origin`), sin acceso a Node.js, API nativas de la aplicación ni herramientas del agente. Las vistas previas HTML solo permiten peticiones HTTPS si pulsas **Permitir recursos en línea**, y ese permiso se restablece automáticamente al cerrar la vista.

Solo la lista de favoritos y las rutas añadidas manualmente persisten en el archivo privado `library.json` del plugin; los índices de directorios y referencias de transcripciones permanecen únicamente en memoria. El modo de barra lateral y el interruptor de Biblioteca se guardan en el archivo privado `workspace.json`. Los archivos oficiales de conversaciones y los documentos originales permanecen siempre en solo lectura.
