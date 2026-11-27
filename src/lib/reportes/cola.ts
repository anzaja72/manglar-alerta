import { createStore, del, set, values, type UseStore } from 'idb-keyval'
import { BUCKET_FOTOS, RPC, rutaFoto, type CrearReporteRespuesta } from '../contrato'
import { supabase } from '../supabase'
import type { EntradaCola, ResultadoEnvio } from './tipos'

const ESPERA_LIMITE_MS = 120_000
const CODIGOS_NO_REINTENTAR = ['22023', '23505']

let almacenIdb: UseStore | null = null
const memoria = new Map<string, EntradaCola>()
const respuestas = new Map<string, CrearReporteRespuesta>()
const enCurso = new Set<string>()
const oyentes = new Set<() => void>()
let procesando: Promise<void> | null = null

function almacen(): UseStore {
  almacenIdb ??= createStore('manglar-alerta', 'cola')
  return almacenIdb
}

function avisar(): void {
  for (const o of oyentes) o()
}

export function suscribirCola(oyente: () => void): () => void {
  oyentes.add(oyente)
  return () => {
    oyentes.delete(oyente)
  }
}

export function estaProcesando(): boolean {
  return procesando !== null
}

export function respuestaDe(id: string): CrearReporteRespuesta | undefined {
  return respuestas.get(id)
}

async function guardar(entrada: EntradaCola): Promise<void> {
  try {
    await set(entrada.id, entrada, almacen())
    memoria.delete(entrada.id)
  } catch {
    // IndexedDB no disponible (por ejemplo modo privado): se conserva en memoria mientras la pestaña siga abierta.
    memoria.set(entrada.id, entrada)
  }
}

async function quitar(id: string): Promise<void> {
  memoria.delete(id)
  try {
    await del(id, almacen())
  } catch {
    // Nada que borrar.
  }
}

export async function listarCola(): Promise<EntradaCola[]> {
  const guardadas = await (async () => {
    try {
      return await values<EntradaCola>(almacen())
    } catch {
      return [] as EntradaCola[]
    }
  })()
  const porId = new Map<string, EntradaCola>(guardadas.map((e) => [e.id, e]))
  for (const [id, e] of memoria) porId.set(id, e)
  return [...porId.values()].sort((a, b) => a.creadoLocal.localeCompare(b.creadoLocal))
}

export async function descartarEntrada(id: string): Promise<void> {
  await quitar(id)
  avisar()
}

function leerCampo(e: unknown, campo: string): unknown {
  return typeof e === 'object' && e !== null && campo in e ? (e as Record<string, unknown>)[campo] : undefined
}

function esFotoDuplicada(e: unknown): boolean {
  const estado = String(leerCampo(e, 'statusCode') ?? leerCampo(e, 'status') ?? '')
  const mensaje = String(leerCampo(e, 'message') ?? '')
  return estado === '409' || /already exists|duplicate/i.test(mensaje)
}

function comoRespuesta(datos: unknown): CrearReporteRespuesta | null {
  const d = Array.isArray(datos) ? datos[0] : datos
  if (typeof d !== 'object' || d === null) return null
  const r = d as Partial<CrearReporteRespuesta>
  return typeof r.id === 'string' && typeof r.estado === 'string' ? (r as CrearReporteRespuesta) : null
}

async function intentarEnvio(entrada: EntradaCola): Promise<ResultadoEnvio> {
  if (entrada.foto && !entrada.fotoSubida) {
    const { error } = await supabase.storage
      .from(BUCKET_FOTOS)
      .upload(rutaFoto(entrada.id), entrada.foto, { contentType: 'image/jpeg', upsert: false })
    if (error && !esFotoDuplicada(error)) {
      return { tipo: 'pendiente', mensaje: 'No se pudo subir la foto todavía. Se intentará de nuevo.' }
    }
    entrada.fotoSubida = true
    await guardar(entrada)
  }

  const { data, error } = await supabase.rpc(RPC.crear, { ...entrada.args })
  if (!error) {
    const respuesta = comoRespuesta(data)
    if (respuesta) respuestas.set(entrada.id, respuesta)
    return { tipo: 'enviado', respuesta }
  }
  if (CODIGOS_NO_REINTENTAR.includes(error.code)) {
    return { tipo: 'rechazado', mensaje: error.message || 'El servidor no aceptó el reporte.' }
  }
  if (error.code === '54000') {
    entrada.proximoIntento = Date.now() + ESPERA_LIMITE_MS
    return { tipo: 'pendiente', mensaje: 'Se alcanzó el límite de envíos por ahora. Se reintentará en unos minutos.' }
  }
  return { tipo: 'pendiente', mensaje: null }
}

/** Intenta enviar una entrada ya guardada. Solo la borra de la cola si el servidor la confirmó. */
export async function procesarEntrada(id: string, forzar = false): Promise<ResultadoEnvio> {
  const entrada = (await listarCola()).find((e) => e.id === id)
  if (!entrada) return { tipo: 'enviado', respuesta: respuestas.get(id) ?? null }
  if (entrada.estado === 'rechazado') return { tipo: 'rechazado', mensaje: entrada.ultimoError ?? 'Reporte rechazado.' }
  if (enCurso.has(id)) return { tipo: 'pendiente', mensaje: null }
  if (!forzar && (!navigator.onLine || entrada.proximoIntento > Date.now())) return { tipo: 'pendiente', mensaje: null }

  enCurso.add(id)
  avisar()
  let resultado: ResultadoEnvio
  try {
    entrada.intentos += 1
    resultado = await intentarEnvio(entrada)
  } catch {
    resultado = { tipo: 'pendiente', mensaje: null }
  } finally {
    enCurso.delete(id)
  }

  if (resultado.tipo === 'enviado') {
    await quitar(id)
  } else {
    if (resultado.tipo === 'rechazado') entrada.estado = 'rechazado'
    entrada.requiereSesion = false
    entrada.ultimoError = resultado.mensaje
    await guardar(entrada)
  }
  avisar()
  return resultado
}

/** Reintenta todo lo pendiente, una entrada a la vez. Varias llamadas a la vez comparten la misma ejecución. */
export function procesarCola(forzar = false): Promise<void> {
  if (procesando) return procesando
  procesando = (async () => {
    avisar()
    try {
      for (const e of await listarCola()) {
        if (e.estado === 'pendiente') await procesarEntrada(e.id, forzar)
      }
    } finally {
      procesando = null
      avisar()
    }
  })()
  return procesando
}

export async function encolar(entrada: EntradaCola): Promise<void> {
  await guardar(entrada)
  avisar()
}
