import type { FeatureCollection } from 'geojson'

export const COLUMNAS_CSV = [
  'id',
  'categoria',
  'categoria_nombre',
  'fecha',
  'estado',
  'prioridad',
  'confianza',
  'dentro_manglar',
  'distancia_borde_m',
  'lon',
  'lat',
] as const

function celda(valor: unknown): string {
  if (valor === null || valor === undefined) return ''
  const texto = String(valor)
  return /[",\n\r]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto
}

export function geojsonACsv(datos: FeatureCollection): string {
  const filas = datos.features.map((f) => {
    const p = (f.properties ?? {}) as Record<string, unknown>
    const [lon, lat] = f.geometry.type === 'Point' ? f.geometry.coordinates : [null, null]
    return COLUMNAS_CSV.map((c) => celda(c === 'lon' ? lon : c === 'lat' ? lat : p[c])).join(',')
  })
  return [COLUMNAS_CSV.join(','), ...filas].join('\r\n') + '\r\n'
}

export function fechaHoy(): string {
  const d = new Date()
  const dos = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`
}

export function descargarArchivo(nombre: string, contenido: BlobPart, tipo: string): void {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }))
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = nombre
  document.body.append(enlace)
  enlace.click()
  enlace.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** CSV con BOM para que Excel lo abra en UTF-8. */
export const BOM = '﻿'

export async function sha256Hex(datos: ArrayBuffer): Promise<string> {
  const resumen = await crypto.subtle.digest('SHA-256', datos)
  return Array.from(new Uint8Array(resumen), (b) => b.toString(16).padStart(2, '0')).join('')
}

export function urlQgis(): string {
  const base = import.meta.env.VITE_SUPABASE_URL
  const clave = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  return `${base}/rest/v1/rpc/observaciones_validadas_geojson?apikey=${clave}`
}
