# Manglar Alerta

## Guía de uso y funcionamiento

Manglar Alerta es un prototipo de ciencia ciudadana para monitorear amenazas y cambios en el manglar del Atlántico. La comunidad registra lo que observa desde el celular. Los revisores de la Corporación Autónoma Regional del Atlántico (CRA) reciben los reportes en un mapa, evalúan la evidencia y registran su decisión. La persona que reportó puede consultar el resultado con un código.

| Módulo | Entrada | Quién lo usa |
| --- | --- | --- |
| Reporte ciudadano | `/reportar` | Comunidad, colegios, visitantes |
| Seguimiento | `/seguimiento` o `/seguimiento/:codigo` | Quien tenga el código de un reporte |
| Panel técnico | `/panel` | Revisores autorizados |
| Comparador satelital | Desde la ficha del reporte o `/demo/comparador` | Revisores y personas que consultan la demo |

## 1. Reportar desde el celular

1. Escanea un **QR de acceso** que apunte a `/reportar` o abre la ruta en el navegador. El formulario abre directamente, sin crear una cuenta. Los enlaces de puntos de acceso reconocidos pueden mostrar el nombre del sitio, como el Ecoparque Ciénaga de Mallorquín.
2. Permite el acceso a la ubicación. La aplicación empieza a buscar una lectura desde que se abre el formulario.
3. En **¿Qué viste?**, elige una categoría y toca **Siguiente**. Las opciones son aplicación de agroquímicos, tala de mangle o vegetación, desvío o taponamiento de aguas, contaminación, incendio o quema, caza de fauna, construcción ilegal, vertimiento de aguas servidas y otro cambio.
4. En **Foto**, toca **Tomar foto**. Revisa la imagen y cámbiala o quítala si hace falta. Puedes elegir **Continuar sin foto**. Cuando incluyes una imagen, el navegador la convierte en JPEG, elimina los metadatos originales y calcula una huella SHA-256 sobre el archivo procesado.
5. En **Enviar**, revisa la ubicación automática, el margen de precisión y la hora. El mapa muestra el punto donde estaba el dispositivo y un círculo que representa la precisión estimada. La aplicación intenta mejorar la lectura antes de enviar. Si el GPS está bloqueado o la lectura queda fuera de la zona habilitada de Atlántico, el envío requiere corregir la ubicación del dispositivo o sus permisos.
6. Si quieres, escribe una nota de hasta 500 caracteres y añade el código del colegio o grupo. El código admite de 3 a 20 letras, números o guiones. El formulario lo convierte a mayúsculas.
7. Toca **Enviar reporte**. Cuando el servidor confirma la recepción, la pantalla indica si el punto está dentro del manglar mapeado o a qué distancia aproximada quedó. Copia el código, guarda el QR o toca **Ver el estado de mi reporte**.

**Si se corta la conexión.** Con el formulario ya cargado y una lectura GPS disponible, el reporte se guarda en el navegador antes del intento de envío. La cola vuelve a intentar enviarlo cuando regresa la conexión, al abrir la aplicación y periódicamente mientras haya señal. También puedes tocar **Reintentar ahora**. El estado **Guardado en tu celular** indica que la CRA aún no confirmó la recepción. Un rechazo definitivo aparece con su motivo. Mantén el mismo navegador para acceder a los pendientes.

**Qué se registra.** Categoría, punto, margen de precisión, hora de observación, hora de recepción y, si se suministran, foto, huella, nota y grupo. El flujo ciudadano funciona sin nombre, teléfono ni cuenta. El servidor usa un identificador aleatorio del navegador para controlar reintentos y considerar corroboraciones entre dispositivos.

[Formulario ciudadano](../src/pages/Reportar.tsx) · [Cola de envío](../src/lib/reportes/cola.ts) · [Migración de reporte público](../supabase/migrations/20261127000004_reportar_sin_login.sql)

## 2. Consultar fauna y flora en 3D

1. En **¿Qué viste?**, elige **Caza de fauna** para explorar animales o **Tala de mangle o vegetación** para explorar plantas.
2. Toca una miniatura y arrastra el modelo para girarlo. Consulta el nombre común, el científico, los rasgos y, cuando aparecen en la ficha, el estado de conservación y los datos sobre hábitat e importancia ecológica.
3. Elige la especie que se parece a lo observado. También puedes tocar **No estoy seguro** y continuar. Si eliges una especie, el sistema incorpora su nombre a la nota que recibe el revisor.
4. En **Foto**, adjunta una imagen de lo observado si puedes. El revisor usa la foto y la nota del caso como evidencia. El catálogo 3D sirve de referencia visual para quien reporta.

El selector incluye cinco GLB texturizados de Tripo AI optimizados para web. Corresponden a la lisa, el cangrejo azul, la iguana verde, el mapache cangrejero y el mangle rojo. Otras especies se ilustran con modelos generados en la aplicación. Si un GLB tarda o falla, el selector conserva la ilustración disponible. Al finalizar el reporte aparece también una tarjeta educativa de especies del manglar.

[Catálogo y fichas](../src/lib/especies/catalogo.ts) · [Selector](../src/components/reporte/SelectorEspecie.tsx) · [Visor](../src/components/reporte/VisorEspecie.tsx)

## 3. Consultar el seguimiento

1. Abre **Consultar mis reportes**, escanea el QR de seguimiento que se generó al enviar o entra a `/seguimiento`.
2. Escribe el código de diez caracteres. El QR abre directamente el enlace con ese código. En el navegador que hizo el envío, **Mis reportes** reúne los códigos guardados localmente.
3. Lee la línea de tiempo y, si el técnico escribió una nota, la **Respuesta de la CRA**. Los estados son **Recibido**, **En revisión**, **Validado** y **No se pudo confirmar**.
4. Si el reporte sigue en la cola de ese navegador, la pantalla indica que está pendiente de envío. Vuelve a consultar cuando se restablezca la conexión.

El QR de acceso al formulario y el QR de seguimiento cumplen funciones distintas. El primero abre un formulario nuevo. El segundo permite consultar un reporte concreto y su respuesta, por lo que conviene compartirlo solo con quien necesita esa consulta.

[Página de seguimiento](../src/pages/Seguimiento.tsx) · [Pantalla de confirmación](../src/components/reporte/PantallaExito.tsx)

## 4. Ingresar al panel técnico

1. Abre `/panel` e inicia sesión con el correo y la contraseña de una cuenta autorizada.
2. La aplicación verifica el rol de revisor en Supabase antes de cargar los datos. Si la verificación falla, el panel indica el problema y permite reintentar o cerrar sesión, según el caso.
3. Usa el menú lateral o las etapas del panel para pasar de la recepción a la validación y a los datos abiertos. La barra superior muestra el estado de conexión, un buscador y un acceso a los casos por revisar.

| Vista | Qué hacer |
| --- | --- |
| **Panel en vivo** | Revisa los contadores, el mapa y los últimos reportes. Abre un caso desde un marcador, una tarjeta o el aviso de entrada. La leyenda distingue prioridad y estados finales. |
| **Reportes ciudadanos** | Usa el buscador de la barra superior para localizar términos en categoría, nota o código de grupo. Filtra por estado, prioridad, categoría y grupo. Selecciona una fila para abrir su ficha. |
| **Alertas prioritarias** | Recorre los casos de prioridad alta ordenados por puntaje de criticidad. Abre el detalle para entender qué factores explican el orden. |
| **Validación en campo** | Revisa los casos **Recibido** y **En revisión**. La acción de la fila abre la ficha en el bloque de decisión. |
| **Capas INVEMAR** | Explora la capa de manglar y consulta su fuente. La vista indica que la zonificación específica de la CRA está pendiente de carga. |
| **Colegios y grupos** | Consulta totales, validados y fecha del último reporte por código. Toca un grupo para abrir su listado. Los registros de demostración se identifican en esta vista. |
| **Datos abiertos** | Descarga los registros validados en GeoJSON o CSV, o copia el enlace para QGIS. |

El panel consulta hasta 30 días de reportes. Supabase Realtime activa las actualizaciones cuando llegan cambios. Si el canal se desconecta, el panel consulta los datos cada 15 segundos mientras se reconecta.

[Panel y navegación](../src/components/panel/PanelVista.tsx) · [Actualización en vivo](../src/lib/panel/datos.ts) · [Acceso de revisores](../src/lib/panel/sesion.ts)

## 5. Evaluar un reporte y registrar la decisión

1. Abre la **Ficha del reporte**. En el encabezado aparecen la categoría, el estado y la marca **DEMO** cuando corresponde.
2. Lee la **Acción sugerida**, el puntaje sobre 100 y el desglose de criticidad. Cada barra muestra cuánto aportó un criterio y la razón del aporte.
3. Revisa la **Confianza**, sus razones y los reportes cercanos de otros dispositivos. Consulta la zona de conservación y, si existen, los registros de biodiversidad cercanos derivados de GBIF. Las especies de la zona son contexto territorial.
4. Abre la foto si está disponible. **Verificar integridad** calcula el SHA-256 de la imagen almacenada y lo compara con el valor recibido con el reporte. La coincidencia acredita que los bytes del archivo coinciden con el registro.
5. Revisa la ubicación, la precisión, la hora de observación, la recepción y la nota de la persona. Usa **Ver imagen satelital antes/después** para explorar el entorno en dos fechas.
6. En **Decisión del técnico**, escribe una respuesta si corresponde y elige **Marcar en revisión**, **Validar** o **No confirmado**. El sistema conserva el cambio en el historial con la fecha y el revisor. Quien tiene el código puede consultar el estado y la respuesta.

### Cómo se calculan criticidad y confianza

La **criticidad** expresa la urgencia del caso. La configuración inicial pondera la severidad de la amenaza (30 %), la prioridad de conservación (25 %), la biodiversidad (15 %), la recurrencia (15 %) y la inmediatez (15 %). Los umbrales iniciales son 65 para prioridad alta y 40 para media. El cruce de conservación usa la zonificación de la CRA cuando hay datos y usa como respaldo la cercanía al manglar de INVEMAR.

La **confianza** expresa el respaldo disponible. El cálculo considera foto con huella, precisión y origen de la ubicación, tiempo hasta el envío, proximidad al manglar, corroboraciones y, cuando existe un observador vinculado, su historial.

| Criticidad | Confianza | Acción sugerida |
| --- | --- | --- |
| Alta | 60 o más | Operativo inmediato |
| Alta | Menor a 60 | Verificar en campo con prioridad |
| Media | Cualquier valor | Programar verificación |
| Baja | Cualquier valor | Registrar y monitorear |

El panel recalcula la criticidad y la cantidad de corroboraciones al consultar el caso. La confianza y sus razones se guardan al recibir el reporte. La decisión formal la registra un revisor.

[Ficha técnica de un caso](../src/components/panel/Ficha.tsx) · [Criterios y umbrales](../supabase/migrations/20261127000001_v2_reto.sql) · [Verificación de evidencia](../src/components/panel/Evidencia.tsx)

## 6. Usar el asistente del panel

1. Con una sesión de revisor, abre **Asistente**.
2. Usa una pregunta sugerida o escribe una consulta, por ejemplo «¿Cuáles son los tres reportes más urgentes?» o «¿Cómo se calcula la criticidad?».
3. Lee la respuesta y abre las fichas que el asistente cite para revisar los casos en contexto. Puedes iniciar una conversación nueva en el mismo panel.
4. Si el entorno carece de la configuración de NVIDIA o el servicio falla, continúa el trabajo desde el listado, los filtros y la ficha.

El asistente usa NVIDIA Nemotron mediante una función de Supabase y opera en modo de lectura con los permisos del revisor. Sus herramientas resumen reportes, buscan casos, consultan un detalle y explican el modelo. El proveedor recibe los mensajes y los datos acotados que devuelven esas herramientas, incluidas las notas recortadas cuando se consultan detalles. Las fotos y los correos quedan fuera de esa integración.

[Interfaz del asistente](../src/components/panel/Asistente.tsx) · [Configuración y tratamiento de datos](../supabase/functions/asistente/README.md)

## 7. Consultar cartografía y comparar fechas

1. En **Capas INVEMAR**, activa la capa de cobertura y cambia el mapa base según el contexto que necesitas.
2. En la ficha, abre **Ver imagen satelital antes/después** para centrar el análisis en el punto reportado. La ruta `/demo/comparador` abre un ejemplo centrado en la Ciénaga de Mallorquín.
3. Selecciona las dos fechas disponibles en Esri World Imagery Wayback. Desliza el separador para comparar ambas imágenes.
4. Usa la comparación como contexto territorial e histórico. La fecha de observación y la evidencia de campo se consultan en la ficha.

[Mapa base](../src/components/MapaBase.tsx) · [Comparador Wayback](../src/components/WaybackComparador.tsx)

## 8. Descargar observaciones validadas

1. En el panel, abre **Datos abiertos**.
2. Elige **Descargar GeoJSON** para trabajar con geometrías en un SIG o **Descargar CSV** para analizar la tabla de reportes y las columnas de longitud y latitud.
3. Para consultar la capa en QGIS, copia el enlace del panel. En QGIS, elige **Capa**, **Añadir capa vectorial** y **Protocolo HTTP**. Pega la URL.
4. Verifica el número de observaciones indicado al terminar la descarga.

La exportación incluye puntos de reportes validados y excluye los casos de demostración, aunque estén validados. Publica coordenadas y atributos del reporte, como categoría y fecha. Las notas, fotos, códigos de seguimiento e identificadores del dispositivo se mantienen fuera de la descarga.

[Pantalla de datos abiertos](../src/components/panel/DatosAbiertos.tsx) · [Consulta pública de exportación](../supabase/migrations/20261127000002_demo.sql)

## 9. Componentes técnicos

| Componente | Función |
| --- | --- |
| React, TypeScript y Vite | Interfaz del formulario, seguimiento y escritorio de revisión |
| Leaflet y React Leaflet | Mapas, marcadores, capas y radios de precisión |
| Three.js y Tripo AI | Visor interactivo y modelos de referencia para fauna y flora |
| IndexedDB y almacenamiento local | Cola de envío, códigos recientes del navegador e identidad técnica del dispositivo |
| Supabase, PostgreSQL y PostGIS | Reglas de acceso, recepción, cálculo espacial, criticidad, estados e historial |
| Supabase Storage y Realtime | Custodia privada de imágenes y actualización del panel |
| Supabase Edge Functions y NVIDIA Nemotron | Asistente de lectura con las credenciales de la sesión del revisor |
| INVEMAR, GBIF y Esri Wayback | Cobertura de manglar, contexto de biodiversidad e imágenes históricas |

Para ejecutar el frontend, sigue la configuración del proyecto. La base necesita las migraciones correspondientes. El panel exige una cuenta de revisor y el asistente necesita su función desplegada y el secreto de NVIDIA configurado en Supabase.

[Instalación local](../README.md#cómo-correr) · [Contrato de la aplicación](../src/lib/contrato.ts)
