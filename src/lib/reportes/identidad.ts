import { CODIGO_ALFABETO, type CodigoCategoria } from '../contrato'
import type { MiReporte } from './tipos'

const CLAVE_DISPOSITIVO = 'manglar.dispositivo'
const CLAVE_MIS_REPORTES = 'manglar.misReportes'
const MAX_GUARDADOS = 50

let dispositivoEnMemoria: string | null = null

/** UUID aleatorio y anónimo, persistido en este navegador. */
export function obtenerDispositivoId(): string {
  try {
    const guardado = localStorage.getItem(CLAVE_DISPOSITIVO)
    if (guardado) return guardado
    const nuevo = crypto.randomUUID().toLowerCase()
    localStorage.setItem(CLAVE_DISPOSITIVO, nuevo)
    return nuevo
  } catch {
    dispositivoEnMemoria ??= crypto.randomUUID().toLowerCase()
    return dispositivoEnMemoria
  }
}

export function nuevoIdReporte(): string {
  return crypto.randomUUID().toLowerCase()
}

/** 10 caracteres de CODIGO_ALFABETO, con muestreo por rechazo para no sesgar. */
export function generarCodigo(largo = 10): string {
  const n = CODIGO_ALFABETO.length
  const limite = 256 - (256 % n)
  let codigo = ''
  while (codigo.length < largo) {
    const bytes = crypto.getRandomValues(new Uint8Array(largo * 2))
    for (const b of bytes) {
      if (b < limite && codigo.length < largo) codigo += CODIGO_ALFABETO[b % n]
    }
  }
  return codigo
}

export function leerMisReportes(): MiReporte[] {
  try {
    const crudo = localStorage.getItem(CLAVE_MIS_REPORTES)
    if (!crudo) return []
    const datos: unknown = JSON.parse(crudo)
    if (!Array.isArray(datos)) return []
    return datos.filter(
      (d): d is MiReporte =>
        typeof d === 'object' && d !== null && typeof (d as MiReporte).codigo === 'string' && typeof (d as MiReporte).id === 'string',
    )
  } catch {
    return []
  }
}

export function guardarMiReporte(codigo: string, id: string, categoria: CodigoCategoria): void {
  try {
    const lista = leerMisReportes().filter((r) => r.id !== id)
    lista.unshift({ codigo, id, categoria, creado: new Date().toISOString() })
    localStorage.setItem(CLAVE_MIS_REPORTES, JSON.stringify(lista.slice(0, MAX_GUARDADOS)))
  } catch {
    // Sin almacenamiento local: el código igual se muestra en pantalla.
  }
}

export function quitarMiReporte(id: string): void {
  try {
    localStorage.setItem(CLAVE_MIS_REPORTES, JSON.stringify(leerMisReportes().filter((r) => r.id !== id)))
  } catch {
    // Nada que hacer.
  }
}

/** Mayúsculas y sin espacios ni guiones, para escribir o pegar el código cómodamente. */
export function normalizarCodigo(texto: string): string {
  return texto.toUpperCase().replace(/[\s-]/g, '')
}

export function agruparCodigo(codigo: string): string {
  return codigo.replace(/(.{5})(?=.)/g, '$1 ')
}
