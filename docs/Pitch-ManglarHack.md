# Pitch de Manglar Alerta

**ManglarHack Atlántico 2026 · Guion oral de siete minutos**

## 00:00–00:55 · El problema

*En pantalla, la imagen del acceso al manglar o el inicio de la grabación del celular.*

Imaginen que están caminando junto al manglar y ven un tubo descargando agua. Toman una foto. ¿A quién se la envían? ¿Cómo indican exactamente dónde la tomaron?

Para quien revisa el caso, recibir una foto aislada deja preguntas abiertas. ¿Cuándo ocurrió? ¿Qué tan precisa es la ubicación? ¿Hay otros reportes cerca? ¿Quedó el aviso cerca de una zona de manglar?

Construimos **Manglar Alerta** para que esa observación llegue a la CRA con información suficiente para decidir qué revisar y para que la persona que reportó pueda saber cómo avanza su caso. Vamos a mostrarlo con un reporte de vertimiento.

## 00:55–02:20 · Así reporta la comunidad

*Reproduce los fragmentos del celular que muestran el QR, la foto y la confirmación. Narra sobre la grabación.*

Aquí, una persona escanea un QR y abre el formulario en el navegador del celular. Puede empezar directamente. Primero elige qué vio. En este caso, un vertimiento de aguas servidas.

Después puede tomar una foto. La aplicación prepara la imagen, elimina los metadatos originales y calcula una huella digital del archivo. En el último paso, muestra dónde estaba el dispositivo, la hora y el margen de precisión del GPS. La nota y el código de colegio o grupo son opcionales.

Miren el aviso amarillo que aparece antes de la confirmación. Dice que hay un reporte pendiente. El formulario guarda el reporte en el navegador y lo vuelve a intentar cuando hay conexión. Eso permite usar el formulario en zonas de señal intermitente, una vez que la página está abierta y el dispositivo tiene una lectura GPS.

Al confirmarse la recepción, la persona recibe un código y un QR. Ese mismo código le permitirá volver para consultar el estado y leer la respuesta de la CRA.

## 02:20–03:40 · Así llega al panel de la CRA

*Cambia a la grabación del panel. Muestra el mapa y detén la imagen en la ficha del vertimiento.*

Del otro lado está el panel técnico. Aquí el revisor ve los reportes en el mapa y puede abrirlos desde un marcador o desde el listado. Cuando llega un caso nuevo, aparece un aviso en el panel.

Abrimos el vertimiento de la grabación. Tiene 68 puntos de criticidad sobre 100. Debajo del puntaje podemos ver cuánto aporta la gravedad del evento, su relación con el manglar, la biodiversidad registrada cerca, la recurrencia y el tiempo transcurrido desde la observación.

El indicador de confianza, que aquí marca 90 sobre 100, resume qué evidencia acompaña el reporte. El revisor puede ver la precisión del GPS, comprobar si hay reportes cercanos y abrir la foto. Si la ficha tiene huella, puede verificar que el archivo almacenado coincide con el que se registró al enviar.

## 03:40–04:40 · La revisión y la respuesta

*Muestra el bloque Decisión del técnico en el segundo 57 del video. Para demostrar el cambio de estado, usa un caso DEMO y un código de ensayo.*

La verificación de la foto comprueba el archivo. La evaluación de lo ocurrido la hace el revisor con la evidencia disponible y, si hace falta, con una visita al sitio.

Desde esta ficha puede dejar el caso en revisión, validarlo o marcarlo como no confirmado. Puede escribir una respuesta y dejar registro de quién tomó la decisión y cuándo. En el celular, quien hizo el reporte consulta ese cambio con su código.

Así respondemos dos preguntas del reto. La ubicación, la hora y el mapa ayudan a saber dónde hay que mirar. La evidencia, el historial y la decisión humana permiten revisar qué pasó con el reporte y por qué.

## 04:40–05:35 · Datos que se pueden reutilizar

*Abre Datos abiertos. Muestra los botones de descarga y la URL de QGIS.*

El paso siguiente es poder usar la información fuera de Manglar Alerta. Las observaciones validadas se pueden descargar como GeoJSON o CSV, y el panel ofrece un enlace para abrir la capa en QGIS.

La descarga incluye el punto y datos como la categoría y la fecha. Las fotografías y notas se mantienen en la ficha del revisor. Los registros marcados como demostración se excluyen de la exportación.

Con esos archivos, la CRA puede llevar las observaciones verificadas a las herramientas que ya usa para analizar el territorio.

## 05:35–06:20 · Para qué usamos IA

*Si el entorno está listo, muestra el mangle rojo en el selector y una respuesta del asistente ya cargada.*

Usamos IA en dos tareas concretas. Con Tripo generamos modelos de fauna y flora que se pueden girar en el celular. Por ejemplo, una persona que reporta tala puede mirar la forma de las raíces del mangle rojo y decidir si se parece a lo que vio.

En el panel, NVIDIA Nemotron permite preguntar qué casos requieren atención y abrir los reportes citados. El asistente consulta la información disponible para el revisor. Los puntajes se calculan con reglas que se pueden leer en la ficha y la decisión queda a cargo del equipo técnico.

## 06:20–07:00 · Participación y piloto

*Cierra con Colegios y grupos o con el aviso comunitario del QR.*

Un colegio puede usar un código de grupo y la CRA puede consultar cuántos reportes envió y cuántos se validaron. Para los visitantes, un QR en el acceso al manglar abre el formulario.

Proponemos probarlo con un colegio y un punto de acceso. Mediríamos cuántos reportes aportan evidencia suficiente y cuánto tarda la primera respuesta.

Eso es Manglar Alerta. Quien conoce el territorio puede avisar, la CRA puede decidir dónde verificar y la comunidad puede consultar qué pasó con su reporte. Gracias.

## Pauta para usar las grabaciones

Los tiempos de esta tabla se refieren al archivo fuente. Escoge los fragmentos indicados y narra en vivo sobre ellos.

| Grabación | Tiempo en el archivo | Qué mostrar |
| --- | --- | --- |
| Celular · WhatsApp 3.25.28 PM | 00:05–00:29 | QR de entrada, permiso de ubicación, captura y vista previa de la evidencia. |
| Celular · WhatsApp 3.25.28 PM | 00:51–01:13 | Ubicación, envío, aviso de pendiente y confirmación con código y QR. |
| Panel · WhatsApp 3.20.45 PM | 00:11–00:33 | Mapa, ficha de un vertimiento, criticidad, foto, huella y ubicación. |
| Panel · WhatsApp 3.20.45 PM | 00:53–00:58 | Alerta marcada **DEMO** y bloque de decisión. El clip muestra los controles. |
| Panel · WhatsApp 3.20.45 PM | 01:11–01:30 | Capas INVEMAR y vista de colegios y grupos, como cierre alternativo. |

Para completar la demo, prepara en pestañas la decisión, el seguimiento de ensayo y los datos abiertos. Si el entorno solo contiene casos **DEMO**, la exportación puede salir vacía. Deja el modelo 3D y una respuesta del asistente abiertos para su bloque. Antes de proyectar, oculta el correo del revisor y los códigos de seguimiento de casos que quieras mantener reservados.
