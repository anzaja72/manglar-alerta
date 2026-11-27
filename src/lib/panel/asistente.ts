import { FunctionsFetchError, FunctionsHttpError, FunctionsRelayError } from '@supabase/supabase-js'
import { supabase } from '../supabase'

/** Contrato con la Edge Function `asistente` (solo revisores). */
export type RolMensaje = 'usuario' | 'asistente'

export interface MensajeAsistente {
  rol: RolMensaje
  texto: string
}

export const MAX_MENSAJES = 10
export const MAX_CARACTERES = 1500

export type CodigoErrorAsistente =
  | 'no_autenticado'
  | 'sin_permiso'
  | 'asistente_no_configurado'
  | 'limite'
  | 'entrada_invalida'
  | 'error_modelo'
  | 'red'
  | 'desconocido'

export type ResultadoAsistente =
  | { ok: true; respuesta: string; reportesCitados: string[] }
  | { ok: false; codigo: CodigoErrorAsistente; mensaje: string }

const MENSAJES_ERROR: Record<CodigoErrorAsistente, string> = {
  no_autenticado: 'Tu sesión venció. Vuelve a iniciar sesión para usar el asistente.',
  sin_permiso: 'Tu cuenta no tiene permiso para usar el asistente.',
  asistente_no_configurado: 'El asistente todavía no está disponible. Avisa al administrador.',
  limite: 'Hiciste muchas preguntas seguidas; espera unos minutos.',
  entrada_invalida: 'No se pudo procesar tu pregunta. Revisa que no esté vacía ni supere los 1.500 caracteres.',
  error_modelo: 'El asistente no pudo responder en este momento. Inténtalo de nuevo en un momento.',
  red: 'No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.',
  desconocido: 'No se pudo obtener respuesta del asistente. Inténtalo de nuevo.',
}

const CODIGOS_CONOCIDOS = new Set<string>(['no_autenticado', 'sin_permiso', 'asistente_no_configurado', 'limite', 'entrada_invalida', 'error_modelo'])

function fallo(codigo: CodigoErrorAsistente): ResultadoAsistente {
  return { ok: false, codigo, mensaje: MENSAJES_ERROR[codigo] }
}

function codigoPorEstado(estado: number): CodigoErrorAsistente {
  switch (estado) {
    case 400:
      return 'entrada_invalida'
    case 401:
      return 'no_autenticado'
    case 403:
      return 'sin_permiso'
    case 404: // función aún no desplegada
    case 503:
      return 'asistente_no_configurado'
    case 429:
      return 'limite'
    case 502:
      return 'error_modelo'
    default:
      return 'desconocido'
  }
}

async function normalizarErrorHttp(contexto: unknown): Promise<ResultadoAsistente> {
  const respuesta = contexto instanceof Response ? contexto : null
  if (!respuesta) return fallo('desconocido')
  let codigoCuerpo: string | null = null
  try {
    const cuerpo: unknown = await respuesta.json()
    if (cuerpo && typeof cuerpo === 'object' && 'error' in cuerpo && typeof cuerpo.error === 'string') codigoCuerpo = cuerpo.error
  } catch {
    // Cuerpo vacío o que no es JSON: se decide solo por el estado HTTP.
  }
  if (codigoCuerpo && CODIGOS_CONOCIDOS.has(codigoCuerpo)) return fallo(codigoCuerpo as CodigoErrorAsistente)
  return fallo(codigoPorEstado(respuesta.status))
}

/** Envía la conversación (máx. 10 mensajes de 1.500 caracteres) y normaliza éxito y errores. */
export async function preguntarAlAsistente(mensajes: MensajeAsistente[]): Promise<ResultadoAsistente> {
  const cuerpo = {
    mensajes: mensajes.slice(-MAX_MENSAJES).map((m) => ({ rol: m.rol, texto: m.texto.slice(0, MAX_CARACTERES) })),
  }
  try {
    const { data, error } = await supabase.functions.invoke('asistente', { body: cuerpo })
    if (error) {
      if (error instanceof FunctionsHttpError) return await normalizarErrorHttp(error.context)
      if (error instanceof FunctionsFetchError || error instanceof FunctionsRelayError) return fallo('red')
      return fallo('desconocido')
    }
    if (data && typeof data === 'object' && typeof (data as { respuesta?: unknown }).respuesta === 'string') {
      const { respuesta, reportes_citados } = data as { respuesta: string; reportes_citados?: unknown }
      const citados = Array.isArray(reportes_citados) ? reportes_citados.filter((x): x is string => typeof x === 'string') : []
      return { ok: true, respuesta, reportesCitados: [...new Set(citados)] }
    }
    return fallo('desconocido')
  } catch {
    return fallo('red')
  }
}

/** Primeros 8 caracteres del UUID: así se citan los reportes en el texto. */
export const idCorto = (id: string) => id.slice(0, 8)

/* ---------- Markdown simple → estructura segura (se renderiza con elementos React) ---------- */

export interface TramoTexto {
  texto: string
  negrita: boolean
}

export type BloqueMarkdown =
  | { tipo: 'parrafo'; lineas: TramoTexto[][] }
  | { tipo: 'lista'; ordenada: boolean; items: TramoTexto[][] }

/** Convierte **negrita** en tramos; cualquier otro símbolo se deja como texto plano (nunca HTML). */
export function tramosEnLinea(linea: string): TramoTexto[] {
  const tramos: TramoTexto[] = []
  const partes = linea.split('**')
  partes.forEach((parte, i) => {
    if (parte === '') return
    // Si los ** no cierran (cantidad impar de separadores), el último trozo queda como texto normal.
    const cerrado = i % 2 === 1 && i < partes.length - 1
    tramos.push({ texto: parte, negrita: cerrado })
  })
  return tramos
}

const RE_VINETA = /^\s*[-*•]\s+(.*)$/
const RE_NUMERADA = /^\s*\d{1,2}[.)]\s+(.*)$/
const RE_TITULO = /^\s*#{1,6}\s+(.*)$/

export function analizarMarkdown(texto: string): BloqueMarkdown[] {
  const bloques: BloqueMarkdown[] = []
  let parrafo: string[] = []
  let lista: { ordenada: boolean; items: string[] } | null = null

  const cerrarParrafo = () => {
    if (parrafo.length) bloques.push({ tipo: 'parrafo', lineas: parrafo.map(tramosEnLinea) })
    parrafo = []
  }
  const cerrarLista = () => {
    if (lista) bloques.push({ tipo: 'lista', ordenada: lista.ordenada, items: lista.items.map(tramosEnLinea) })
    lista = null
  }

  for (const cruda of texto.replace(/\r\n?/g, '\n').split('\n')) {
    const linea = cruda.trimEnd()
    if (linea.trim() === '') {
      cerrarParrafo()
      cerrarLista()
      continue
    }
    const vineta = RE_VINETA.exec(linea)
    const numerada = vineta ? null : RE_NUMERADA.exec(linea)
    const item = vineta ?? numerada
    if (item) {
      cerrarParrafo()
      const ordenada = numerada !== null
      if (lista && lista.ordenada !== ordenada) cerrarLista()
      if (!lista) lista = { ordenada, items: [] }
      lista.items.push(item[1])
      continue
    }
    if (lista && /^\s{2,}\S/.test(cruda)) {
      // Continuación indentada del ítem anterior.
      lista.items[lista.items.length - 1] += ' ' + linea.trim()
      continue
    }
    cerrarLista()
    const titulo = RE_TITULO.exec(linea)
    parrafo.push(titulo ? `**${titulo[1].replaceAll('**', '')}**` : linea.trim())
  }
  cerrarParrafo()
  cerrarLista()
  return bloques
}
