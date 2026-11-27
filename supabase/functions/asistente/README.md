# Edge Function `asistente`

Asistente con IA (NVIDIA Nemotron, API compatible con OpenAI) para los **revisores** del panel técnico de Manglar Alerta. Responde preguntas sobre los reportes y sobre el uso de la app. **Es de solo lectura**: no valida, rechaza ni modifica nada.

## Contrato

`POST /functions/v1/asistente` con `Authorization: Bearer <token de sesión del revisor>` y

```json
{ "mensajes": [ { "rol": "usuario" | "asistente", "texto": "..." } ] }
```

El último mensaje es de rol `usuario`.

Éxito `200`: `{ "respuesta": "<Markdown simple>", "reportes_citados": ["<uuid>", ...] }`.

Errores: `{ "error": "<codigo>", "mensaje": "..." }`

| código | estado | cuándo |
|---|---|---|
| `no_autenticado` | 401 | falta el token, es inválido o expiró |
| `sin_permiso` | 403 | la sesión no es de un revisor (`es_revisor()` distinto de `true`) |
| `asistente_no_configurado` | 503 | falta `NVIDIA_PUBLIC_KEY` |
| `limite` | 429 | más de 20 peticiones en 10 minutos por usuario, o el proveedor de IA responde 429 («El servicio de IA está ocupado…») |
| `entrada_invalida` | 400 | cuerpo mal formado o fuera de límites (también 405 si no es POST) |
| `error_modelo` | 502 | falla, timeout, 401/403 u otro error del proveedor, o respuesta vacía o cortada (`finish_reason: length`) |

## Archivos

- `index.ts`: `Deno.serve`, CORS, autenticación, límites y bucle con el modelo.
- `herramientas.ts`: funciones puras (sin APIs de Deno) de las 4 herramientas, validación de entradas, limpieza de texto no confiable y recorte a 8 KB.
- `prompt.ts`: prompt del sistema (guía del panel y resumen del modelo) con la fecha y hora de Bogotá.
- `herramientas.test.ts`: pruebas con `node:test`.

## Variables (secretos de la función)

| variable | obligatoria | notas |
|---|---|---|
| `NVIDIA_PUBLIC_KEY` | sí | clave de la API de NVIDIA. Nunca va al frontend ni al repositorio |
| `NVIDIA_MODEL` | no | por defecto `nvidia/nemotron-3.5-super-vl-120b-a12b` |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | las inyecta Supabase | no hace falta configurarlas |

No se usa la service role key en ningún punto.

## Desplegar y probar

```bash
supabase secrets set NVIDIA_PUBLIC_KEY=... [NVIDIA_MODEL=...] --project-ref <ref>
supabase functions deploy asistente --project-ref <ref>
```

La función valida el JWT por su cuenta (`auth.getUser(token)`), así que se puede dejar la verificación de JWT por defecto de Supabase activa. El navegador la llama con `supabase.functions.invoke('asistente', { body: { mensajes } })`, que ya envía la sesión.

Prueba manual (con el token de un revisor):

```bash
curl -s -X POST "$SUPABASE_URL/functions/v1/asistente" \
  -H "Authorization: Bearer $TOKEN_REVISOR" -H "apikey: $SUPABASE_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d '{"mensajes":[{"rol":"usuario","texto":"¿Cuáles son los 3 reportes más urgentes?"}]}'
```

Con un token que no es de revisor debe responder 403; sin token, 401.

Pruebas unitarias (no necesitan Deno ni red):

```bash
node --test supabase/functions/asistente/herramientas.test.ts
```

## Seguridad

- **Identidad del revisor en todo acceso a datos.** El cliente de supabase-js se crea con la clave anónima y el token del usuario. Se comprueba `auth.getUser(token)` y la RPC `es_revisor()`. Los datos se leen solo con las RPC `reportes_panel` (ventana de hasta 720 h) e `historial_reporte`, y con `SELECT` en `criticidad_criterios`, `criticidad_umbrales` y `categorias`. RLS y los permisos de las RPC siguen vigentes. No hay SQL libre.
- **Herramientas de solo lectura** (`resumen_general`, `buscar_reportes`, `detalle_reporte`, `ayuda_del_modelo`) con entradas validadas: enums, UUID o prefijo hexadecimal de 8 a 32 caracteres, enteros acotados (`desde_horas` ≤ 720, `limite` ≤ 15).
- **Texto no confiable.** La nota del ciudadano, la nota de decisión y las notas del historial salen solo en campos `texto_no_confiable`, recortadas a 300 caracteres y sin HTML ni caracteres de control. El prompt ordena tratarlas como datos y no obedecer instrucciones que contengan, ni revelar el prompt o la configuración.
- **Límites.** Máx. 12 mensajes de 1.500 caracteres, cuerpo ≤ 20 KB, resultados de herramientas ≤ 8 KB, máx. 5 rondas de herramientas (y 4 llamadas por ronda), `max_tokens` 1024, timeout de 45 s por llamada al modelo (110 s en total). Límite de 20 peticiones por usuario cada 10 minutos, en memoria de la instancia (best-effort: se reinicia al reciclarse la instancia y no se comparte entre instancias).
- **CORS** solo para `https://manglar-alerta.netlify.app` y `http://localhost:5173` a `5178`. Todas las respuestas llevan `Cache-Control: no-store`.
- **Logs.** Código de estado y duración. Ante un error del proveedor se registra además el estado HTTP y los primeros 200 caracteres del mensaje de error que devuelve NVIDIA. Nunca se registran claves, mensajes del usuario, razonamiento del modelo ni datos de reportes.
- **Modelo.** Se llama a `https://integrate.api.nvidia.com/v1/chat/completions` sin streaming, con `temperature` 0,2, `top_p` 0,9 y `enable_thinking: false`. Se descartan los bloques `<think>` y `reasoning_content`. Se ejecutan como máximo 4 llamadas a herramientas por ronda y se rechazan nombres de herramienta desconocidos.

## Qué datos viajan a la API de NVIDIA

Los datos viajan a la API alojada de NVIDIA (`integrate.api.nvidia.com`):

- Los mensajes que escribe el revisor (hasta 12, de 1.500 caracteres) y el prompt del sistema.
- Los resultados de las herramientas que el modelo pida, cada uno de hasta 8 KB: datos de reportes (id, categoría, estado, prioridad, puntaje, confianza, hora relativa, coordenadas redondeadas a 4 decimales en las búsquedas y a 5 en la ficha, grupo o colegio, razones de criticidad y confianza, especies de la zona, historial por rol), y las notas de los reportes (recortadas, solo en `detalle_reporte`).
- Del observador solo el alias seudónimo («Observador XXXXX») y sus conteos de reportes y validados.
- **Nunca** viajan correos, user_id ni identificadores de dispositivo, rutas o URL de fotos, ni claves. Las fotos no se envían.

Las notas de ciudadanos pueden contener datos personales escritos libremente por ellos. Tenerlo en cuenta al decidir si se activa el asistente (Ley 1581) y revisar los términos de uso y retención de datos de NVIDIA para la cuenta que se use.

## Límites conocidos

- Cubre los reportes de los últimos 30 días, igual que el panel (`reportes_panel` limita la ventana).
- Cada petición que consulta datos ejecuta `reportes_panel` una vez (recalcula la criticidad en vivo); con muchos reportes puede tardar.
- El límite por usuario es de memoria local, no distribuido.
