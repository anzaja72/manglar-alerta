# Manglar Alerta · Plan v3 (reto oficial)

Versión del viernes 27 de noviembre, después de la presentación del reto por la CRA. El plan v2 queda en el historial de git.

## 1. El reto, tal como lo presentó la CRA

> Diseña y prototipa una herramienta digital de ciencia ciudadana para monitorear el manglar del Atlántico. Debe poder usarla cualquier persona (colegio, turista, ciudadano) que esté en la zona de manglar, **con o sin conexión a internet**.

**Contexto:** la CRA está construyendo una plataforma abierta de restauración y conservación del manglar. Esa plataforma ya incluye registro de actores, propuesta de acciones, seguimiento y proyectos. Falta el módulo de **monitoreo ciudadano**, y eso es lo que construimos. Hoy la CRA se entera tarde de lo que pasa, por denuncias sueltas con una foto, y no tiene guardabosques en el terreno.

**Ejemplos de amenazas que dieron:**
- Daño a la fauna.
- Tala para construir (por ejemplo, en Juan de Acosta).
- Quema o incendio.
- Vertimiento o contaminación del agua.
- Taponamiento de un cuerpo de agua que alimenta el manglar con agua dulce.

### Las tres preguntas de gobernanza que el prototipo debe responder

| # | Pregunta | Nuestra respuesta |
|---|---|---|
| 1 | **¿Dónde** está ocurriendo una amenaza o un cambio en el manglar **ahora mismo**, y con qué **nivel de prioridad de conservación** coincide? | GPS con precisión, hora de observación del dispositivo, mapa en tiempo real y **prioridad calculada y explicada**: tipo de amenaza, dentro o cerca del polígono de manglar de la CRA, especies amenazadas registradas en la zona y si otros reportes la corroboran. |
| 2 | ¿Cómo se garantiza que el dato ciudadano es **confiable** antes de usarlo en un **expediente oficial**? | **Tres capas.** (a) Evidencia capturada en la app: foto de cámara, hora, GPS y huella SHA-256 de la foto como cadena de custodia. (b) **Nivel de confianza automático** con sus razones: precisión, cercanía al manglar, tiempo entre observación y envío, corroboración por otros dispositivos e historial del observador. (c) **Validación humana** con trazabilidad de quién decidió y cuándo. Solo un reporte validado pasa a expediente y a datos abiertos. |
| 3 | ¿Cómo se **sostiene** la participación de colegios y turistas más allá del entusiasmo del evento? | **Cerrar el ciclo:** cada persona ve qué pasó con su reporte. **Colegios:** código de grupo, tablero de su institución y una propuesta de horas de servicio social certificadas por la CRA (por confirmar). **Turistas:** QR en los accesos (Ecoparque Mallorquín, Puerto Colombia), sin instalar nada ni registrarse. |

### Entregables oficiales

1. **Prototipo funcional, no maqueta.** Debe demostrar cómo el reporte se geolocaliza en la zona de manglar.
2. **Vista del panel de control** (dashboard).
3. **Muestra de exportación en formato abierto.** Lo exige Gobierno Digital.
4. **Pitch de 7 minutos.**
5. **Repositorio y ficha técnica** con las herramientas usadas y **por qué se usó IA**.
6. **Video del prototipo**, que se sube a la plataforma.

### Datos

- La CRA entrega hoy los **polígonos de manglar del departamento**. Se cargan en `capa_manglar` con su fuente. INVEMAR queda como respaldo y comparación.
- **La CRA dijo que la herramienta ciudadana no necesita datos satelitales**, porque son históricos. Lo que importa es georreferenciar el suceso en tiempo real. **Por eso el comparador Wayback baja a P2**, como apoyo opcional en la ficha del técnico. Deja de ser un momento central del pitch.

## 2. Alcance acotado para hoy

**P0, el recorrido que hay que mostrar funcionando**

- **Reportar (celular, sin registro):**
  - 8 categorías con ícono: tala o corte, relleno o construcción, quema o incendio, vertimiento o agua contaminada, taponamiento de caño o paso de agua, basura o residuos, fauna afectada, otro cambio.
  - Foto tomada con la cámara, comprimida y sin EXIF.
  - GPS con precisión, o punto manual.
  - Hora de observación.
  - Nota corta.
  - Código opcional de grupo o colegio.
  - **Sin conexión:** se guarda en IndexedDB y se reenvía solo al volver la señal, sin duplicarse.
  - Al terminar, la persona recibe un código y un QR de seguimiento.
- **Panel (técnico con login):**
  - Mapa y lista en tiempo real, ordenados por prioridad.
  - Ficha con foto, prioridad y confianza (cada una con sus razones), reportes cercanos que la corroboran y especies amenazadas de la zona.
  - Decisión del técnico: en revisión, validado o no confirmado, con nota.
  - Historial de quién decidió y cuándo.
- **Seguimiento:** la persona ingresa su código y ve el estado y la respuesta de la CRA.
- **Datos abiertos:** GeoJSON y CSV de los reportes validados, más una URL viva que QGIS abre como capa.

**P1, si P0 está listo a la 1:00 p. m.**

- Tablero por colegio o grupo: reportes enviados y validados.
- Página pública de impacto con cifras agregadas.
- Comparador satelital en la ficha.

**P2**

- Dictado por voz con runonweb.
- PWA instalable.

## 3. Cambios técnicos (sobre la base ya desplegada)

**Migración v2:**
- Ampliar la lista `categoria_reporte`.
- Columnas nuevas: `observado_en`, `foto_sha256`, `grupo_codigo`, `prioridad` (alta, media o baja), `prioridad_razones jsonb`, `confianza` (0 a 100) y `confianza_razones jsonb`.
- Tabla `reportes_historial` para la auditoría.
- Función que calcula la prioridad y la confianza al crear el reporte. La corroboración se recalcula en el panel.
- Las reglas de RLS siguen igual de estrictas.

**Prioridad.** La CRA y el mentor ambiental validan los pesos. La propuesta inicial:
- La severidad base depende de la categoría: tala, relleno, quema y vertimiento son alta; taponamiento y fauna, media-alta; basura, media; otro, baja.
- Suben la prioridad: que el reporte esté dentro del manglar o a menos de 100 m, que haya especies amenazadas en la zona (GBIF) y que otros reportes lo corroboren.

**Confianza.** Suman puntos:
- Precisión del GPS de 30 m o menos.
- Foto tomada en la app.
- Menos de 1 hora entre la observación y el envío.
- Ubicación dentro de la zona de manglar.
- Corroboración por otros dispositivos.
- Un historial de reportes validados.

## 4. Preguntas para los mentores (primera hora)

1. **Técnico:** ¿en qué formato vienen los polígonos de la CRA? ¿Traen zonificación o prioridad de conservación? ¿A qué formato de exportación se integran mejor con su plataforma (GeoJSON, CSV, WFS)?
2. **Ambiental:** ¿son correctas estas 8 categorías y su severidad? ¿Qué evidencia mínima necesita un expediente?
3. **Comunitario:** ¿cómo nombra la gente estas amenazas? Un reporte anónimo protege a quien denuncia, pero ¿sirve para un expediente? Propuesta: anónimo por defecto, con contacto opcional y consentimiento según la Ley 1581.
4. **Colegios:** ¿la CRA podría certificar horas de servicio social por monitoreo ciudadano?

## 5. Cronograma de hoy

| Hora | Resultado |
|---|---|
| Ahora–10:30 | Preguntas a los mentores. Migración v2 aplicada. Polígonos de la CRA cargados. |
| 10:30–12:30 | Reportar, con offline, y panel en tiempo real, en la URL de producción. |
| 12:30–13:30 | Prioridad y confianza visibles, seguimiento por código y exportación GeoJSON y CSV abierta en QGIS. |
| **13:30 checkpoint** | Si el recorrido completo no funciona, todo el equipo se dedica a eso. |
| 13:30–14:45 | P1: tablero de colegio e impacto. |
| **14:45** | **Se congela el código.** |
| 14:45–16:15 | Grabar el video, ensayar el pitch de 7 minutos dos veces, ficha técnica con la justificación de la IA. |
| **16:30** | Entrega, en cuanto abre la ventana. |

## 6. Pitch de 7 minutos (borrador)

1. **El problema (1 min):** la CRA se entera tarde; usar la frase «las cosas solo las conoce quien está en el territorio».
2. **Demo en vivo (3 min):** un estudiante en modo avión reporta un taponamiento → se reconecta → el reporte aparece en el panel con prioridad alta y confianza 85, con sus razones → el técnico valida → el estudiante consulta su código → el dato abre en QGIS.
3. **Las tres preguntas de gobernanza respondidas (2 min):** una diapositiva por pregunta.
4. **Sostenibilidad y escala (1 min):** colegios, QR para turistas, módulo integrable a la plataforma de la CRA, datos abiertos. Cierre con el colibrí cienaguero.

## 7. Seguridad (no se negocia)

- RLS en todas las tablas y escritura solo a través de funciones validadas.
- Fotos privadas.
- Ninguna clave secreta en el frontend.
- Exportación sin nota, foto ni datos del dispositivo.
- El líder revisa cada migración antes de aplicarla.
