// Edge Function `asistente`: asistente con IA (NVIDIA Nemotron, API compatible con OpenAI) para los REVISORES del panel técnico.
// Solo lectura. Todo acceso a datos usa el cliente con la identidad (JWT) del revisor: RLS y
// las comprobaciones de las RPC siguen vigentes. No hay service role ni SQL libre.
// No se registran claves, mensajes ni datos de reportes: solo códigos de estado y duración.

import { createClient } from 'jsr:@supabase/supabase-js@2'
import {
  ayudaDelModelo,
  buscarReportes,
  detalleReporte,
  ESTADOS,
  GRUPO_REGEX,
  idCorto,
  MAX_HORAS,
  MAX_LIMITE,
  ORDENES,
  PRIORIDADES,
  recortarResultado,
  resolverReporte,
  resumenGeneral,
  TEMAS,
  validarAyuda,
  validarBuscar,
  validarDetalle,
} from './herramientas.ts'
import { promptSistema } from './prompt.ts'

// --------------------------------------------------------------------------------------------
// Constantes
// --------------------------------------------------------------------------------------------

const NVIDIA_URL = 'https://integrate.api.nvidia.com/v1/chat/completions'
const MODELO_POR_DEFECTO = 'nvidia/nemotron-3.5-super-vl-120b-a12b'
const MAX_LLAMADAS_POR_RONDA = 4
const MAX_MENSAJES = 12
const MAX_CARACTERES_MENSAJE = 1500
const MAX_CUERPO_BYTES = 20 * 1024
const MAX_RONDAS_HERRAMIENTAS = 5
const MAX_TOKENS = 1024
const TIMEOUT_MODELO_MS = 45_000
const PRESUPUESTO_TOTAL_MS = 110_000
const LIMITE_PETICIONES = 20
const VENTANA_LIMITE_MS = 10 * 60 * 1000
const MAX_RESPUESTA_CARACTERES = 6000

const ORIGENES_PERMITIDOS = new Set([
  'https://manglar-alerta.netlify.app',
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
  'http://localhost:5176',
  'http://localhost:5177',
  'http://localhost:5178',
])

const MENSAJES_ERROR: Record<string, string> = {
  no_autenticado: 'Debes iniciar sesión para usar el asistente.',
  sin_permiso: 'El asistente es solo para revisores del panel.',
  asistente_no_configurado: 'El asistente no está disponible por ahora.',
  limite: 'Hiciste muchas consultas seguidas. Espera unos minutos e inténtalo de nuevo.',
  entrada_invalida: 'La consulta no es válida.',
  error_modelo: 'El asistente no pudo responder ahora. Inténtalo de nuevo en un momento.',
}
const ESTADO_HTTP: Record<string, number> = {
  no_autenticado: 401,
  sin_permiso: 403,
  asistente_no_configurado: 503,
  limite: 429,
  entrada_invalida: 400,
  error_modelo: 502,
}

// Límite por usuario, best-effort: vive en la memoria de la instancia.
const peticionesPorUsuario = new Map<string, number[]>()

// --------------------------------------------------------------------------------------------
// Respuestas HTTP
// --------------------------------------------------------------------------------------------

function cabeceras(origen: string | null): Headers {
  const h = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
    'X-Content-Type-Options': 'nosniff',
  })
  if (origen && ORIGENES_PERMITIDOS.has(origen)) {
    h.set('Access-Control-Allow-Origin', origen)
    h.set('Access-Control-Allow-Headers', 'authorization, x-client-info, apikey, content-type')
    h.set('Access-Control-Allow-Methods', 'POST, OPTIONS')
    h.set('Access-Control-Max-Age', '600')
  }
  return h
}

function json(origen: string | null, estado: number, cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), { status: estado, headers: cabeceras(origen) })
}

function error(origen: string | null, codigo: keyof typeof MENSAJES_ERROR, estado?: number, mensaje?: string): Response {
  return json(origen, estado ?? ESTADO_HTTP[codigo], { error: codigo, mensaje: mensaje ?? MENSAJES_ERROR[codigo] })
}

// --------------------------------------------------------------------------------------------
// Entrada
// --------------------------------------------------------------------------------------------

/** Lee el cuerpo con tope de bytes (cancela el flujo si lo supera). Devuelve null si es demasiado grande. */
async function leerCuerpo(req: Request): Promise<string | null> {
  const declarado = Number(req.headers.get('content-length') ?? '0')
  if (Number.isFinite(declarado) && declarado > MAX_CUERPO_BYTES) return null
  if (!req.body) return ''
  const lector = req.body.getReader()
  const partes: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await lector.read()
    if (done) break
    total += value.length
    if (total > MAX_CUERPO_BYTES) {
      await lector.cancel().catch(() => {})
      return null
    }
    partes.push(value)
  }
  const todo = new Uint8Array(total)
  let pos = 0
  for (const p of partes) {
    todo.set(p, pos)
    pos += p.length
  }
  return new TextDecoder().decode(todo)
}

interface MensajeApi {
  role: 'user' | 'assistant'
  content: string
}

/** Valida `mensajes` y los convierte al formato OpenAI (el último debe ser de «user»). */
function validarMensajes(cuerpo: unknown): MensajeApi[] | null {
  if (!cuerpo || typeof cuerpo !== 'object') return null
  const mensajes = (cuerpo as { mensajes?: unknown }).mensajes
  if (!Array.isArray(mensajes) || mensajes.length < 1 || mensajes.length > MAX_MENSAJES) return null

  const lista: MensajeApi[] = []
  for (const m of mensajes) {
    if (!m || typeof m !== 'object') return null
    const { rol, texto } = m as { rol?: unknown; texto?: unknown }
    if (rol !== 'usuario' && rol !== 'asistente') return null
    if (typeof texto !== 'string') return null
    // Sin caracteres de control (salvo salto de línea y tabulación).
    const limpio = texto.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim()
    if (limpio.length < 1 || limpio.length > MAX_CARACTERES_MENSAJE) return null
    lista.push({ role: rol === 'usuario' ? 'user' : 'assistant', content: limpio })
  }
  if (lista[lista.length - 1].role !== 'user') return null
  return lista
}

function excedeLimite(userId: string, ahora: number): boolean {
  const desde = ahora - VENTANA_LIMITE_MS
  const marcas = (peticionesPorUsuario.get(userId) ?? []).filter((t) => t > desde)
  if (marcas.length >= LIMITE_PETICIONES) {
    peticionesPorUsuario.set(userId, marcas)
    return true
  }
  marcas.push(ahora)
  peticionesPorUsuario.set(userId, marcas)
  // Limpieza ocasional para que el mapa no crezca sin fin.
  if (peticionesPorUsuario.size > 500) {
    for (const [k, v] of peticionesPorUsuario) {
      if (!v.some((t) => t > desde)) peticionesPorUsuario.delete(k)
    }
  }
  return false
}

// --------------------------------------------------------------------------------------------
// Herramientas para el modelo
// --------------------------------------------------------------------------------------------

const HERRAMIENTAS = [
  {
    name: 'resumen_general',
    description:
      'Resumen de los reportes de los últimos 30 días: totales, conteos por estado, nivel de prioridad, categoría y acción sugerida, reportes de las últimas 24 h, los 3 mayores puntajes, cuántos son demo y cuántos validados no demo (los de datos abiertos).',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'buscar_reportes',
    description:
      'Busca reportes con filtros y devuelve campos resumidos (sin notas). Úsala para listar, contar o encontrar los más urgentes.',
    input_schema: {
      type: 'object',
      properties: {
        estado: { type: 'string', enum: [...ESTADOS] },
        prioridad: { type: 'string', enum: [...PRIORIDADES], description: 'Nivel de criticidad del reporte.' },
        categoria: { type: 'string', pattern: '^[a-z_]{2,30}$', description: 'Código de categoría, p. ej. tala o incendio.' },
        grupo: { type: 'string', pattern: GRUPO_REGEX.source, description: 'Código de grupo o colegio, en mayúsculas.' },
        desde_horas: { type: 'integer', minimum: 1, maximum: MAX_HORAS, description: 'Solo reportes recibidos en las últimas N horas.' },
        incluir_demo: { type: 'boolean', description: 'Incluir reportes de demostración (por defecto true).' },
        orden: { type: 'string', enum: [...ORDENES], description: 'puntaje (por defecto) o reciente.' },
        limite: { type: 'integer', minimum: 1, maximum: MAX_LIMITE, description: 'Máximo de reportes (por defecto 10).' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'detalle_reporte',
    description:
      'Ficha completa de un reporte: desglose de criticidad con razones, confianza y sus razones, corroboraciones, especies amenazadas de la zona, alias del observador y sus conteos, historial y notas (como texto no confiable).',
    input_schema: {
      type: 'object',
      properties: {
        id: { type: 'string', pattern: '^[0-9a-fA-F-]{8,36}$', description: 'Id corto (8 caracteres) o UUID del reporte.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
  },
  {
    name: 'ayuda_del_modelo',
    description:
      'Explica el modelo de análisis con los pesos y umbrales vigentes leídos de la base de datos.',
    input_schema: {
      type: 'object',
      properties: { tema: { type: 'string', enum: [...TEMAS] } },
      required: ['tema'],
      additionalProperties: false,
    },
  },
]

/** Mismas definiciones en formato OpenAI: { type: 'function', function: { name, description, parameters } }. */
const HERRAMIENTAS_OPENAI = HERRAMIENTAS.map((h) => ({
  type: 'function',
  function: { name: h.name, description: h.description, parameters: h.input_schema },
}))
const NOMBRES_HERRAMIENTAS = new Set(HERRAMIENTAS.map((h) => h.name))

// deno-lint-ignore no-explicit-any
type Cliente = any
type Fila = Record<string, unknown>

interface ContextoHerramientas {
  supabase: Cliente
  /** id corto → ids completos de reportes que el modelo llegó a ver. */
  vistos: Map<string, Set<string>>
  /** ids completos consultados con detalle_reporte. */
  consultados: Set<string>
  /** Caché por petición: horas de la ventana → filas (una sola llamada a la RPC por ventana). */
  cache: Map<number, Promise<Fila[]>>
}

function recordarVistos(ctx: ContextoHerramientas, ids: unknown[]) {
  for (const id of ids) {
    if (typeof id !== 'string' || id.length !== 36) continue
    const corto = idCorto(id)
    const set = ctx.vistos.get(corto) ?? new Set<string>()
    set.add(id)
    ctx.vistos.set(corto, set)
  }
}

async function obtenerReportes(ctx: ContextoHerramientas, horas: number): Promise<Fila[]> {
  // Si ya se pidió una ventana igual o mayor, se reutiliza (las funciones puras filtran por horas).
  for (const [h, p] of ctx.cache) if (h >= horas) return p
  const promesa = (async () => {
    const desde = new Date(Date.now() - horas * 3600 * 1000).toISOString()
    const { data, error: err } = await ctx.supabase.rpc('reportes_panel', { p_desde: desde })
    if (err) throw new Error('rpc_reportes_panel')
    return Array.isArray(data) ? (data as Fila[]) : []
  })()
  ctx.cache.set(horas, promesa)
  return promesa
}

/** Ejecuta una herramienta. Devuelve el texto JSON del resultado y si fue un error. */
async function ejecutarHerramienta(
  ctx: ContextoHerramientas,
  nombre: string,
  entrada: unknown,
): Promise<{ contenido: string; esError: boolean }> {
  const fallo = (mensaje: string) => ({ contenido: JSON.stringify({ error: mensaje }), esError: true })
  try {
    switch (nombre) {
      case 'resumen_general': {
        const filas = await obtenerReportes(ctx, MAX_HORAS)
        const res = resumenGeneral(filas)
        recordarVistos(ctx, res.mayores_puntajes.map((r) => r.id))
        return { contenido: recortarResultado(res), esError: false }
      }
      case 'buscar_reportes': {
        const v = validarBuscar(entrada)
        if (!v.ok) return fallo(v.error)
        const filas = await obtenerReportes(ctx, v.args.desde_horas ?? MAX_HORAS)
        const res = buscarReportes(filas, v.args)
        recordarVistos(ctx, res.reportes.map((r) => r.id))
        return { contenido: recortarResultado(res), esError: false }
      }
      case 'detalle_reporte': {
        const v = validarDetalle(entrada)
        if (!v.ok) return fallo(v.error)
        const filas = await obtenerReportes(ctx, MAX_HORAS)
        const r = resolverReporte(filas, v.args.id)
        if (!r.ok) return fallo(r.error)
        const { data, error: err } = await ctx.supabase.rpc('historial_reporte', { p_id: r.reporte.id })
        if (err) throw new Error('rpc_historial_reporte')
        const res = detalleReporte(r.reporte, Array.isArray(data) ? data : [])
        recordarVistos(ctx, [res.id])
        ctx.consultados.add(res.id)
        return { contenido: recortarResultado(res), esError: false }
      }
      case 'ayuda_del_modelo': {
        const v = validarAyuda(entrada)
        if (!v.ok) return fallo(v.error)
        const [crit, umb, cats] = await Promise.all([
          ctx.supabase.from('criticidad_criterios').select('codigo, nombre, peso, descripcion'),
          ctx.supabase.from('criticidad_umbrales').select('alta, media').limit(1),
          ctx.supabase.from('categorias').select('codigo, nombre, descripcion, severidad, activa').order('orden'),
        ])
        if (crit.error || umb.error || cats.error) throw new Error('select_modelo')
        const res = ayudaDelModelo(v.args.tema, crit.data ?? [], (umb.data ?? [])[0] ?? null, cats.data ?? [])
        return { contenido: recortarResultado(res), esError: false }
      }
      default:
        return fallo('Herramienta desconocida.')
    }
  } catch {
    // Mensaje genérico: sin trazas ni detalles internos.
    return fallo('No se pudo consultar ese dato en este momento.')
  }
}

// --------------------------------------------------------------------------------------------
// Llamada al modelo
// --------------------------------------------------------------------------------------------

interface LlamadaHerramienta {
  id?: unknown
  type?: unknown
  function?: { name?: unknown; arguments?: unknown }
}

interface EleccionModelo {
  finish_reason?: string | null
  message?: { content?: unknown; tool_calls?: unknown }
}

type ResultadoModelo = { ok: true; eleccion: EleccionModelo } | { ok: false; estado: number | null }

/** Primeros 200 caracteres del mensaje de error del proveedor (solo para depurar; sin claves ni datos del usuario). */
function detalleProveedor(texto: string): string {
  try {
    const o = JSON.parse(texto) as Record<string, unknown>
    const e = o.error as Record<string, unknown> | string | undefined
    const bruto = (typeof e === 'object' && e ? e.message : e) ?? o.detail ?? o.message
    return typeof bruto === 'string' ? bruto.replace(/[\u0000-\u001F\u007F]/g, ' ').slice(0, 200) : ''
  } catch {
    return ''
  }
}

async function llamarModelo(
  apiKey: string,
  modelo: string,
  system: string,
  conversacion: unknown[],
  sinHerramientas: boolean,
  msRestantes: number,
): Promise<ResultadoModelo> {
  const control = new AbortController()
  const temporizador = setTimeout(() => control.abort(), Math.max(1000, Math.min(TIMEOUT_MODELO_MS, msRestantes)))
  try {
    const resp = await fetch(NVIDIA_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        model: modelo,
        messages: [{ role: 'system', content: system }, ...conversacion],
        tools: HERRAMIENTAS_OPENAI,
        tool_choice: sinHerramientas ? 'none' : 'auto',
        temperature: 0.2,
        top_p: 0.9,
        max_tokens: MAX_TOKENS,
        stream: false,
        chat_template_kwargs: { enable_thinking: false },
      }),
      signal: control.signal,
    })
    if (!resp.ok) {
      const cuerpo = await resp.text().catch(() => '')
      console.error(JSON.stringify({ evento: 'nvidia', estado: resp.status, detalle: detalleProveedor(cuerpo.slice(0, 4000)) }))
      return { ok: false, estado: resp.status }
    }
    const data = (await resp.json()) as { choices?: EleccionModelo[] }
    const eleccion = Array.isArray(data.choices) ? data.choices[0] : undefined
    if (!eleccion || !eleccion.message) {
      console.error(JSON.stringify({ evento: 'nvidia', estado: 'respuesta_sin_choices' }))
      return { ok: false, estado: null }
    }
    return { ok: true, eleccion }
  } catch {
    console.error(JSON.stringify({ evento: 'nvidia', estado: 'fallo_red_o_timeout' }))
    return { ok: false, estado: null }
  } finally {
    clearTimeout(temporizador)
  }
}

/** Quita el razonamiento (<think>…</think>) que algunos modelos mezclan con la respuesta. */
function limpiarRazonamiento(texto: string): string {
  let t = texto.replace(/<think>[\s\S]*?<\/think>/gi, '')
  const cierre = t.toLowerCase().lastIndexOf('</think>')
  if (cierre >= 0) t = t.slice(cierre + '</think>'.length)
  const apertura = t.toLowerCase().indexOf('<think>')
  if (apertura >= 0) t = t.slice(0, apertura)
  return t.trim()
}

// --------------------------------------------------------------------------------------------
// Manejador
// --------------------------------------------------------------------------------------------

Deno.serve(async (req: Request): Promise<Response> => {
  const inicio = Date.now()
  const origen = req.headers.get('origin')
  let estadoFinal = 0
  const terminar = (resp: Response): Response => {
    estadoFinal = resp.status
    console.log(JSON.stringify({ evento: 'asistente', estado: estadoFinal, ms: Date.now() - inicio }))
    return resp
  }

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cabeceras(origen) })
  }
  if (req.method !== 'POST') return terminar(error(origen, 'entrada_invalida', 405))

  // 1. Autenticación: JWT del revisor ---------------------------------------------------------
  const autorizacion = req.headers.get('authorization') ?? ''
  const m = /^Bearer\s+([A-Za-z0-9._~+/=-]+)$/i.exec(autorizacion.trim())
  if (!m) return terminar(error(origen, 'no_autenticado'))
  const token = m[1]

  const url = Deno.env.get('SUPABASE_URL')
  const anon = Deno.env.get('SUPABASE_ANON_KEY')
  if (!url || !anon) return terminar(error(origen, 'asistente_no_configurado'))

  const supabase = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })

  const { data: dataUsuario, error: errUsuario } = await supabase.auth.getUser(token)
  const userId = dataUsuario?.user?.id
  if (errUsuario || !userId) return terminar(error(origen, 'no_autenticado'))

  const { data: esRevisor, error: errRevisor } = await supabase.rpc('es_revisor')
  if (errRevisor || esRevisor !== true) return terminar(error(origen, 'sin_permiso'))

  // 2. Configuración y límite por usuario -------------------------------------------------------
  const apiKey = Deno.env.get('NVIDIA_PUBLIC_KEY')
  if (!apiKey) return terminar(error(origen, 'asistente_no_configurado'))
  if (excedeLimite(userId, Date.now())) return terminar(error(origen, 'limite'))

  // 3. Entrada --------------------------------------------------------------------------------
  const crudo = await leerCuerpo(req).catch(() => null)
  if (crudo === null) return terminar(error(origen, 'entrada_invalida'))
  let cuerpo: unknown
  try {
    cuerpo = JSON.parse(crudo)
  } catch {
    return terminar(error(origen, 'entrada_invalida'))
  }
  const mensajes = validarMensajes(cuerpo)
  if (!mensajes) return terminar(error(origen, 'entrada_invalida'))

  // 4. Bucle con el modelo -----------------------------------------------------------------------
  const modelo = Deno.env.get('NVIDIA_MODEL')?.trim() || MODELO_POR_DEFECTO
  const system = promptSistema(new Date())
  const ctx: ContextoHerramientas = { supabase, vistos: new Map(), consultados: new Set(), cache: new Map() }
  const conversacion: unknown[] = [...mensajes]

  let texto = ''
  let ronda = 0
  for (;;) {
    const restante = PRESUPUESTO_TOTAL_MS - (Date.now() - inicio)
    if (restante < 3000) return terminar(error(origen, 'error_modelo'))

    const agotadas = ronda >= MAX_RONDAS_HERRAMIENTAS
    const resp = await llamarModelo(apiKey, modelo, system, conversacion, agotadas, restante)
    if (!resp.ok) {
      if (resp.estado === 429) {
        return terminar(error(origen, 'limite', 429, 'El servicio de IA está ocupado; inténtalo de nuevo en unos minutos.'))
      }
      // 401/403 del proveedor y cualquier otro fallo: mensaje genérico (no se revela que es un problema de clave).
      return terminar(error(origen, 'error_modelo'))
    }
    const { finish_reason: motivo, message: mensaje } = resp.eleccion
    const llamadas = Array.isArray(mensaje?.tool_calls) ? (mensaje!.tool_calls as LlamadaHerramienta[]) : []

    if (llamadas.length > 0 && !agotadas) {
      ronda++
      const usadas = llamadas.slice(0, MAX_LLAMADAS_POR_RONDA).map((c, i) => ({
        id: typeof c.id === 'string' && c.id ? c.id : `llamada_${ronda}_${i}`,
        type: 'function',
        function: {
          name: typeof c.function?.name === 'string' ? c.function.name : '',
          arguments: typeof c.function?.arguments === 'string' ? c.function.arguments : JSON.stringify(c.function?.arguments ?? {}),
        },
      }))
      const contenidoPrevio = typeof mensaje?.content === 'string' ? limpiarRazonamiento(mensaje.content) : ''
      // Se reenvía el mensaje del asistente con sus llamadas (sin reasoning_content).
      conversacion.push({ role: 'assistant', content: contenidoPrevio || null, tool_calls: usadas })
      for (const u of usadas) {
        let contenido: string
        if (!NOMBRES_HERRAMIENTAS.has(u.function.name)) {
          contenido = JSON.stringify({ error: 'Herramienta desconocida.' })
        } else {
          let entrada: unknown
          let validoJson = true
          try {
            entrada = u.function.arguments.trim() === '' ? {} : JSON.parse(u.function.arguments)
          } catch {
            validoJson = false
          }
          contenido = validoJson
            ? (await ejecutarHerramienta(ctx, u.function.name, entrada)).contenido
            : JSON.stringify({ error: 'Entrada inválida: los argumentos no son un JSON válido.' })
        }
        conversacion.push({ role: 'tool', tool_call_id: u.id, content: contenido })
      }
      continue
    }

    texto = typeof mensaje?.content === 'string' ? limpiarRazonamiento(mensaje.content) : ''
    if (!texto && motivo === 'length') {
      return terminar(
        error(origen, 'error_modelo', undefined, 'La respuesta se cortó por ser muy larga. Intenta con una pregunta más concreta.'),
      )
    }
    break
  }

  if (!texto) return terminar(error(origen, 'error_modelo'))
  if (texto.length > MAX_RESPUESTA_CARACTERES) texto = texto.slice(0, MAX_RESPUESTA_CARACTERES) + '…'

  // 5. Reportes citados: consultados en detalle + los que el texto menciona por id corto --------------
  const citados = new Set<string>(ctx.consultados)
  const enTexto = texto.toLowerCase().match(/(?<![0-9a-f])[0-9a-f]{8}(?![0-9a-f])/g) ?? []
  for (const corto of enTexto) {
    for (const id of ctx.vistos.get(corto) ?? []) citados.add(id)
  }

  return terminar(json(origen, 200, { respuesta: texto, reportes_citados: [...citados].slice(0, 30) }))
})
