import { CATEGORIAS, type EstadoReporte, type Prioridad, type ReportePanel } from '../contrato'

/** Color por nivel de criticidad: el mismo en insignias, marcadores y leyenda (identidad CRA). */
export const COLOR_PRIORIDAD: Record<Prioridad, string> = {
  alta: '#b42318',
  media: '#edb512',
  baja: '#c9d3da',
}

/** Texto legible sobre cada color de criticidad. */
export const TEXTO_PRIORIDAD: Record<Prioridad, string> = {
  alta: '#ffffff',
  media: '#0b2a3c',
  baja: '#0b2a3c',
}

export const ETIQUETA_PRIORIDAD: Record<Prioridad, string> = {
  alta: 'Alta',
  media: 'Media',
  baja: 'Baja',
}

export const ETIQUETA_ESTADO: Record<EstadoReporte, string> = {
  recibido: 'Recibido',
  en_revision: 'En revisión',
  validado: 'Validado',
  no_confirmado: 'No confirmado',
}

const ORDEN_PRIORIDAD: Record<Prioridad, number> = { alta: 0, media: 1, baja: 2 }

/** Mayor puntaje de criticidad primero (nivel como desempate), luego los no resueltos, luego el más reciente. */
export function compararReportes(a: ReportePanel, b: ReportePanel): number {
  const porPuntaje = (b.criticidad_puntaje ?? 0) - (a.criticidad_puntaje ?? 0)
  if (porPuntaje !== 0) return porPuntaje
  const porPrioridad = ORDEN_PRIORIDAD[a.prioridad] - ORDEN_PRIORIDAD[b.prioridad]
  if (porPrioridad !== 0) return porPrioridad
  const pendiente = (r: ReportePanel) => (r.estado === 'recibido' || r.estado === 'en_revision' ? 0 : 1)
  const porEstado = pendiente(a) - pendiente(b)
  if (porEstado !== 0) return porEstado
  return b.creado_en.localeCompare(a.creado_en)
}

export function formatearFecha(iso: string): string {
  return new Date(iso).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })
}

/** "hace 5 min", "hace 2 h", "hace 3 d". */
export function haceCuanto(iso: string, ahora: number): string {
  const minutos = Math.max(0, (ahora - new Date(iso).getTime()) / 60000)
  if (minutos < 1) return 'hace un momento'
  if (minutos < 60) return `hace ${Math.floor(minutos)} min`
  if (minutos < 1440) return `hace ${Math.floor(minutos / 60)} h`
  return `hace ${Math.floor(minutos / 1440)} d`
}

export function formatearDuracion(minutos: number): string {
  if (minutos < 1) return 'menos de 1 min'
  if (minutos < 60) return `${Math.round(minutos)} min`
  const horas = minutos / 60
  if (horas < 24) return `${Math.round(horas * 10) / 10} h`
  return `${Math.round(horas / 24)} d`
}

/** "enviado 12 min después de observar" */
export function textoRetraso(r: Pick<ReportePanel, 'observado_en' | 'creado_en'>): string {
  const minutos = (new Date(r.creado_en).getTime() - new Date(r.observado_en).getTime()) / 60000
  if (minutos < 1) return 'enviado al instante'
  return `enviado ${formatearDuracion(minutos)} después de observar`
}

export function abreviarHuella(hash: string): string {
  return `${hash.slice(0, 8)}…${hash.slice(-8)}`
}

export function mensajeError(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const mensaje = String((error as { message: unknown }).message)
    if (mensaje) return mensaje
  }
  return 'Ocurrió un error inesperado.'
}

export function iconoCategoria(codigo: string): string {
  return CATEGORIAS.find((c) => c.codigo === codigo)?.icono ?? '❓'
}

/** "27/11/2026, 11:47 a. m." (se muestra en fuente monoespaciada). */
export function fechaHora(iso: string): string {
  return new Date(iso).toLocaleString('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

const NOMBRE_CORTO: Record<string, string> = {
  agroquimicos: 'agroquímicos',
  tala: 'tala',
  taponamiento: 'desvío',
  contaminacion: 'contaminación',
  incendio: 'incendio',
  caza: 'caza',
  construccion: 'construcción',
  aguas_servidas: 'aguas servidas',
  otro: 'otro',
}

/** "Incendio, tala, construcción" a partir de los códigos de categoría (sin repetir). */
export function listaCategoriasCortas(codigos: string[]): string {
  const unicos = [...new Set(codigos)].map((c) => NOMBRE_CORTO[c] ?? c)
  if (unicos.length === 0) return ''
  const texto = unicos.join(', ')
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}
