# MCP del panel de Manglar Alerta

Los revisores pueden iniciar sesión con su cuenta de Manglar Alerta desde un conector remoto y preparar informes sobre reportes ciudadanos. El conector tiene acceso de lectura a datos operativos. El detalle incluye el desglose de criticidad y las transiciones de estado, sin notas, coordenadas, identidades ni archivos de evidencia.

| Herramienta | Resultado |
| --- | --- |
| `buscar_reportes` | Páginas de reportes filtrados por fecha de recepción, estado, categoría y prioridad. Incluye UUID, puntaje de criticidad, confianza y existencia de foto. |
| `consultar_reporte` | Detalle por UUID con criticidad, hitos de revisión y hasta 20 transiciones recientes. |
| `generar_informe` | Conteos por estado, prioridad y categoría, casos sin primera respuesta, pendientes prioritarios y tiempos de atención con promedio, mediana, P90 y tamaño de muestra. |

Las consultas por fecha usan días inclusivos en `America/Bogota`. La ventana por defecto son los últimos 30 días calendario hasta hoy y el máximo es de 366. Los registros de demostración se excluyen por defecto. El informe calcula horas corridas desde la recepción. La primera respuesta corresponde a la primera entrada en revisión o decisión, la primera validación al primer estado `validado` y la primera decisión al primer estado `validado` o `no_confirmado`. Cada indicador usa los casos con un hito disponible al momento de consultar. Si falta el hito histórico de un reporte finalizado, se usa su fecha de revisión cuando corresponde.

## Activación en Supabase y Netlify

1. Aplica la migración `20261127205409_mcp_panel.sql` al proyecto Supabase del panel. Despliega el frontend del repositorio en el sitio del panel para publicar `/oauth/consent`.
2. En Supabase, confirma que Authentication usa una clave JWT asimétrica ES256 o RS256. En **URL Configuration**, fija **Site URL** al origen del frontend. En **OAuth Server**, habilita OAuth 2.1, establece `/oauth/consent` como ruta de autorización y usa registro manual de clientes. En **Auth Hooks**, activa **Custom Access Token** con la función Postgres `public.mcp_token_hook`. Si el proyecto ya usa un hook de token, integra la lógica de este hook en el existente.
3. Define `MCP_PANEL_URL` con la URL pública canónica y publica la función. Usa el dominio del proyecto Supabase y conserva la misma URL en los conectores y en el SQL del paso siguiente.

   ```bash
   supabase secrets set 'MCP_PANEL_URL=https://<project-ref>.supabase.co/functions/v1/mcp-panel'
   supabase functions deploy mcp-panel --no-verify-jwt
   ```

   La función responde a solicitudes de descubrimiento sin sesión. Verifica por su cuenta la firma, el emisor, la audiencia, el vencimiento y el alcance de los tokens antes de consultar Supabase. La llamada de datos usa la llave pública del proyecto y el token del revisor.

4. En **Authentication → OAuth Apps**, crea un cliente por conector con su URI exacta de retorno y registra los identificadores en el SQL Editor. Guarda los secretos de los clientes confidenciales en la configuración del conector correspondiente.

   ```sql
   insert into mcp_privado.clientes (client_id, recurso) values
     ('<uuid-cliente-chatgpt>', 'https://<project-ref>.supabase.co/functions/v1/mcp-panel'),
     ('<uuid-cliente-claude>',  'https://<project-ref>.supabase.co/functions/v1/mcp-panel');
   ```

   - **ChatGPT**. Añade un servidor MCP personalizado y elige OAuth con cliente previamente registrado. Usa la URL del servidor y registra en Supabase el URI de retorno exacto que muestra ChatGPT. Para el cliente público con PKCE, configura el ID y el método `none` si aparece la opción, y deja el secreto en blanco. [Documentación de autenticación de OpenAI](https://developers.openai.com/plugins/build/auth)
   - **Claude**. Añade un conector remoto personalizado y elige **Use your own OAuth client**. Indica la URL del MCP y el ID del cliente. Si usas un cliente público con PKCE, deja el secreto en blanco. El URI de retorno para Claude web es `https://claude.ai/api/mcp/auth_callback`. [Documentación de conectores de Claude](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)

5. Conecta desde el chat, inicia sesión con una cuenta que exista en `public.revisores` y autoriza la lectura. El rol de los tokens OAuth solo tiene acceso a las funciones de consulta del MCP. Cada consulta comprueba la membresía de revisor y el registro del conector. Eliminar la membresía o la fila del cliente revoca el acceso a los datos incluso si el token sigue vigente.

## Verificación y ejemplos

El endpoint `${MCP_PANEL_URL}/oauth-protected-resource` debe anunciar la URL canónica y el emisor del proyecto. Una llamada `initialize` sin sesión debe responder `401` con `WWW-Authenticate`. Prueba también un inicio de sesión con cuenta de revisor y otro con una cuenta sin ese permiso desde cada conector.

Las pruebas de transporte, firma y filtrado de fechas se ejecutan desde la raíz del repo con `deno test --config supabase/functions/mcp-panel/deno.json supabase/functions/mcp-panel/servidor.test.ts`. Ejecuta [`supabase/tests/mcp_panel.sql`](../../tests/mcp_panel.sql) después de las migraciones en una base de prueba.

- «Genera un informe de los últimos 30 días con casos por criticidad, mediana y P90 del tiempo hasta validación.»
- «Lista los reportes en revisión de criticidad alta y consulta el desglose de los tres con mayor puntaje.»
- «Prepara un resumen de pendientes para la reunión de validación. Incluye antigüedad, categoría, puntaje y casos sin primera respuesta.»
