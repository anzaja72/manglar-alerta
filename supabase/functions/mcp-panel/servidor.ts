// @ts-types="npm:@modelcontextprotocol/sdk@1.32.2/server/mcp"
import { McpServer } from 'npm:@modelcontextprotocol/sdk@1.32.2/server/mcp.js'
// @ts-types="npm:@modelcontextprotocol/sdk@1.32.2/server/webStandardStreamableHttp"
import { WebStandardStreamableHTTPServerTransport } from 'npm:@modelcontextprotocol/sdk@1.32.2/server/webStandardStreamableHttp.js'
import type { CallToolResult } from 'npm:@modelcontextprotocol/sdk@1.32.2/types'
import { createRemoteJWKSet, customFetch, jwtVerify } from 'npm:jose@6.2.3'
import { z } from 'npm:zod@4.3.6'
import { CATEGORIA_REGEX, ESTADOS, PRIORIDADES } from '../asistente/herramientas.ts'

const SCOPE = 'openid'
const MAX_BYTES = 64 * 1024
const DIA_MS = 86_400_000
const ZONA = 'America/Bogota'
const diaBogota = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, dateStyle: 'short' })
const origenes = new Set(['https://chatgpt.com', 'https://claude.ai'])
const cabeceras = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
const metadatos = {
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  _meta: { securitySchemes: [{ type: 'oauth2', scopes: [SCOPE] }] },
}

const filtros = {
  desde: z.iso.date().optional().describe('Primera fecha de recepción, inclusive (AAAA-MM-DD, Colombia).'),
  hasta: z.iso.date().optional().describe('Última fecha de recepción, inclusive (AAAA-MM-DD, Colombia).'),
  categoria: z.string().regex(CATEGORIA_REGEX).optional().describe('Código de categoría del panel.'),
  prioridad: z.enum(PRIORIDADES).optional(),
  incluir_demo: z.boolean().default(false).describe('Incluir reportes de demostración junto con los reales.'),
}
const esquemaFiltros = z.strictObject(filtros)

function periodo(args: z.infer<typeof esquemaFiltros>, ahora: Date) {
  const hoy = diaBogota.format(ahora)
  const hasta = args.hasta ?? hoy
  const fin = Date.parse(`${hasta}T00:00:00-05:00`) + DIA_MS
  const desde = args.desde ?? diaBogota.format(new Date(fin - 30 * DIA_MS))
  const inicio = Date.parse(`${desde}T00:00:00-05:00`)
  if (desde > hasta || hasta > hoy || fin - inicio > 366 * DIA_MS) {
    throw new Error('Selecciona hasta 366 días consecutivos, hasta la fecha actual en Colombia.')
  }
  return {
    datos: { desde, hasta, zona_horaria: ZONA },
    rpc: {
      p_desde: new Date(inicio).toISOString(),
      p_hasta: new Date(fin).toISOString(),
      p_categoria: args.categoria ?? null,
      p_prioridad: args.prioridad ?? null,
      p_incluir_demo: args.incluir_demo,
    },
  }
}

const metodologia = {
  cohorte: 'Reportes recibidos en las fechas indicadas, con estado e hitos disponibles al momento de la consulta.',
  primera_respuesta: 'Horas desde recepción hasta la primera entrada a revisión o decisión registrada.',
  primera_validacion: 'Horas desde recepción hasta la primera validación registrada, solo entre casos con validación.',
  primera_decision: 'Horas desde recepción hasta la primera decisión de validado o no confirmado.',
  pendientes: 'Horas desde recepción hasta el corte para los casos cuyo estado actual es recibido o en revisión.',
  datos_anteriores: 'En reportes finalizados sin el hito histórico correspondiente se usa la fecha de revisión disponible.',
  criticidad: 'Puntaje recalculado con las reglas vigentes del panel. La prioridad ayuda a ordenar la revisión.',
  muestras: 'Cada métrica indica cuántos casos aportan al cálculo. Las horas son corridas y los valores nulos indican que no hay casos medibles.',
}

function fallo(text: string, challenge?: string): CallToolResult {
  return {
    isError: true,
    content: [{ type: 'text', text }],
    ...(challenge && { _meta: { 'mcp/www_authenticate': [challenge] } }),
  }
}

function salida(data: Record<string, unknown>): CallToolResult {
  return { structuredContent: data, content: [{ type: 'text', text: JSON.stringify(data) }] }
}

interface Config {
  recurso: string
  supabaseUrl: string
  publicKey: string
  fetch?: typeof globalThis.fetch
}

export function crearServidor({ recurso, supabaseUrl, publicKey, fetch: solicitar = fetch }: Config) {
  const url = new URL(recurso)
  const issuer = `${url.origin}/auth/v1`
  const rutaMetadata = `${url.pathname}/oauth-protected-resource`
  const metadata = `${url.origin}${rutaMetadata}`
  const challenge = `Bearer resource_metadata="${metadata}", scope="${SCOPE}"`
  const siguiente = `${challenge}, error="invalid_token", error_description="Inicia sesion con tu cuenta del panel"`
  const jwks = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`), { [customFetch]: solicitar })

  return async (req: Request): Promise<Response> => {
    const ruta = new URL(req.url).pathname.replace(/\/$/, '')
    const origin = req.headers.get('origin')
    if (origin && !origenes.has(origin) && origin !== url.origin) {
      return new Response(null, { status: 403, headers: cabeceras })
    }
    const headers = new Headers({ ...cabeceras, Vary: 'Origin' })
    if (origin) {
      headers.set('Access-Control-Allow-Origin', origin)
      headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, MCP-Protocol-Version')
      headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
      headers.set('Access-Control-Expose-Headers', 'WWW-Authenticate, MCP-Protocol-Version')
    }
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    if (req.method === 'GET' && (ruta === rutaMetadata || ruta === '/mcp-panel/oauth-protected-resource'
        || ruta === `/.well-known/oauth-protected-resource${url.pathname}`)) {
      return Response.json({
        resource: recurso,
        resource_name: 'Manglar Alerta – Panel de revisores',
        authorization_servers: [issuer],
        bearer_methods_supported: ['header'],
        scopes_supported: [SCOPE],
      }, { headers })
    }
    if (![url.pathname, '/mcp-panel'].includes(ruta)) return new Response(null, { status: 404, headers })

    const token = req.headers.get('authorization')?.match(/^Bearer ([^\s,]+)$/i)?.[1]
    const identidad = token && await jwtVerify(token, jwks, {
      issuer, audience: recurso, algorithms: ['ES256', 'RS256'],
      requiredClaims: ['exp', 'sub', 'client_id', 'scope', 'role'],
    }).then(({ payload }) => (
      payload.role === 'manglar_mcp' && typeof payload.scope === 'string' && payload.scope.split(' ').includes(SCOPE)
    ), () => false)

    let mensaje: unknown
    if (req.method === 'POST' && req.body) {
      let bytes = 0
      try {
        const limitado = req.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, ctrl) {
            bytes += chunk.byteLength
            if (bytes > MAX_BYTES) throw new RangeError()
            ctrl.enqueue(chunk)
          },
        }))
        mensaje = await new Response(limitado).json()
      } catch {
        return new Response(null, { status: bytes > MAX_BYTES ? 413 : 400, headers })
      }
    }

    // Los conectores descubren OAuth con HTTP 401. ChatGPT también acepta el reto de una herramienta.
    if (!identidad && (!mensaje || typeof mensaje !== 'object' || !('method' in mensaje) || mensaje.method !== 'tools/call')) {
      headers.set('WWW-Authenticate', token ? siguiente : challenge)
      return new Response(null, { status: 401, headers })
    }
    if (req.method !== 'POST') return new Response(null, { status: 405, headers })

    async function rpc(nombre: string, args: Record<string, unknown>): Promise<CallToolResult> {
      if (!identidad) return fallo('Inicia sesión con tu cuenta del panel para consultar los reportes.', siguiente)
      try {
        const respuesta = await solicitar(`${supabaseUrl}/rest/v1/rpc/${nombre}`, {
          method: 'POST',
          headers: { apikey: publicKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(args),
          signal: AbortSignal.timeout(15_000),
        })
        if (respuesta.status === 401) return fallo('La sesión del conector venció. Vuelve a vincularla.', siguiente)
        if (respuesta.status === 403) return fallo('El acceso está reservado a revisores autorizados del panel.')
        if (!respuesta.ok) return fallo('No se pudo consultar el panel. Inténtalo nuevamente.')
        const datos = await respuesta.json()
        return datos === null ? fallo('No se encontró el reporte con ese identificador.') : salida(datos)
      } catch {
        return fallo('No se pudo conectar con el panel. Inténtalo nuevamente.')
      }
    }

    const server = new McpServer({ name: 'manglar-alerta-panel', version: '1.0.0' }, {
      instructions: 'Consulta el panel técnico de Manglar Alerta. Usa generar_informe para preparar informes de reportes ciudadanos. Cita los filtros, la fecha de corte y el número de casos de cada indicador. Usa consultar_reporte para examinar casos individuales antes de sugerir una prioridad de revisión.',
    })

    server.registerTool('buscar_reportes', {
      ...metadatos,
      title: 'Buscar reportes ciudadanos',
      description: 'Busca reportes recibidos por fecha, estado, categoría y criticidad. Por defecto consulta 30 días hasta hoy y excluye datos de demostración. Incluye ID, estado, prioridad, puntaje, confianza y existencia de foto.',
      inputSchema: z.strictObject({
        ...filtros, estado: z.enum(ESTADOS).optional(),
        orden: z.enum(['criticidad', 'recientes', 'antiguos']).default('criticidad'),
        limite: z.number().int().min(1).max(25).default(15),
        pagina: z.number().int().min(1).max(1000).default(1),
      }),
    }, async (args) => {
      const ventana = periodo(args, new Date())
      const res = await rpc('mcp_consultar_reportes', {
        ...ventana.rpc, p_estado: args.estado ?? null, p_orden: args.orden, p_limite: args.limite, p_pagina: args.pagina,
      })
      return res.isError ? res : salida({ periodo: ventana.datos, ...res.structuredContent })
    })

    server.registerTool('consultar_reporte', {
      ...metadatos,
      title: 'Consultar un reporte',
      description: 'Usa el UUID obtenido con buscar_reportes para consultar criticidad y su desglose, confianza, hitos de respuesta y validación y hasta 20 transiciones recientes del historial.',
      inputSchema: z.strictObject({ id: z.uuid() }),
    }, ({ id }) => rpc('mcp_detalle_reporte', { p_id: id }))

    server.registerTool('generar_informe', {
      ...metadatos,
      title: 'Generar informe de reportes y validación',
      description: 'Calcula conteos por estado, prioridad y categoría, casos sin respuesta, hasta 10 pendientes prioritarios y promedio, mediana y percentil 90 de tiempos de respuesta, validación, decisión y espera. Por defecto usa los últimos 30 días y excluye reportes de demostración.',
      inputSchema: esquemaFiltros,
    }, async (args) => {
      const ventana = periodo(args, new Date())
      const res = await rpc('mcp_informe_reportes', ventana.rpc)
      return res.isError ? res : salida({ periodo: ventana.datos, filtros: args, metodologia, ...res.structuredContent })
    })

    const transporte = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true })
    await server.connect(transporte)
    try {
      const respuesta = await transporte.handleRequest(req, { parsedBody: mensaje })
      respuesta.headers.forEach((valor, nombre) => headers.set(nombre, valor))
      return new Response(respuesta.body, { status: respuesta.status, headers })
    } finally {
      await server.close()
    }
  }
}
