import type { CodigoCategoria, CrearReporteArgs, CrearReporteRespuesta, OrigenUbicacion } from '../contrato'

/** Reporte guardado en IndexedDB mientras no se haya confirmado el envío. */
export interface EntradaCola {
  id: string
  args: CrearReporteArgs
  foto: Blob | null
  creadoLocal: string
  fotoSubida: boolean
  intentos: number
  /** 'rechazado' = el servidor dijo que no es válido; no se reintenta. */
  estado: 'pendiente' | 'rechazado'
  ultimoError: string | null
  /** Marca de tiempo (ms) antes de la cual no se reintenta automáticamente. */
  proximoIntento: number
  /** true = el último intento falló por falta de sesión: se conserva y se reintenta al iniciar sesión. */
  requiereSesion?: boolean
}

export type ResultadoEnvio =
  | { tipo: 'enviado'; respuesta: CrearReporteRespuesta | null }
  | { tipo: 'pendiente'; mensaje: string | null }
  | { tipo: 'rechazado'; mensaje: string }
  | { tipo: 'sesion'; mensaje: string }

export interface MiReporte {
  codigo: string
  id: string
  categoria: CodigoCategoria
  creado: string
}

export interface FotoProcesada {
  blob: Blob
  sha256: string
  vistaPrevia: string
}

export interface Punto {
  lat: number
  lon: number
  precision: number | null
  origen: OrigenUbicacion
}
