// Contrato entre el frontend y Supabase (migración v2).
// Lo define el líder del proyecto. Cambiarlo exige acordarlo con quien escribe la migración.

export type CodigoCategoria =
  | 'agroquimicos'
  | 'tala'
  | 'taponamiento'
  | 'contaminacion'
  | 'incendio'
  | 'caza'
  | 'construccion'
  | 'aguas_servidas'
  | 'otro'

export interface Categoria {
  codigo: CodigoCategoria
  nombre: string
  descripcion: string
  /** 1 = baja, 4 = máxima. La CRA puede ajustarla en la tabla `categorias`. */
  severidad: 1 | 2 | 3 | 4
  icono: string
  orden: number
}

/** Copia local para funcionar sin conexión. La fuente de verdad es la tabla `categorias`. */
export const CATEGORIAS: Categoria[] = [
  { codigo: 'agroquimicos', nombre: 'Aplicación de agroquímicos', descripcion: 'Fumigación con pesticidas, herbicidas o fertilizantes cerca del manglar', severidad: 3, icono: '🧪', orden: 1 },
  { codigo: 'tala', nombre: 'Tala de mangle o vegetación', descripcion: 'Árboles cortados, troncos o ramas removidas', severidad: 4, icono: '🪓', orden: 2 },
  { codigo: 'taponamiento', nombre: 'Desvío o taponamiento de aguas', descripcion: 'Caños tapados o desviados; el agua no entra ni sale', severidad: 3, icono: '🚧', orden: 3 },
  { codigo: 'contaminacion', nombre: 'Contaminación', descripcion: 'Aguas domésticas, sustancias contaminantes, basura o escombros', severidad: 3, icono: '🛢️', orden: 4 },
  { codigo: 'incendio', nombre: 'Incendio o quema', descripcion: 'Fuego, humo o vegetación quemada', severidad: 4, icono: '🔥', orden: 5 },
  { codigo: 'caza', nombre: 'Caza de fauna', descripcion: 'Trampas, redes o animales cazados o capturados', severidad: 3, icono: '🪤', orden: 6 },
  { codigo: 'construccion', nombre: 'Construcción ilegal', descripcion: 'Obras, rellenos o cercas sobre el manglar', severidad: 4, icono: '🏗️', orden: 7 },
  { codigo: 'aguas_servidas', nombre: 'Vertimiento de aguas servidas', descripcion: 'Tubos o descargas de aguas negras al manglar', severidad: 4, icono: '🚱', orden: 8 },
  { codigo: 'otro', nombre: 'Otro cambio', descripcion: 'Algo distinto que te preocupa', severidad: 1, icono: '❓', orden: 9 },
]

export type EstadoReporte = 'recibido' | 'en_revision' | 'validado' | 'no_confirmado'
export type OrigenUbicacion = 'gps' | 'manual'
export type Prioridad = 'alta' | 'media' | 'baja'

/** Formato del código de seguimiento: 10 caracteres sin O, I, 0 ni 1. */
export const CODIGO_ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const CODIGO_REGEX = /^[A-HJ-NP-Z2-9]{10}$/
export const GRUPO_REGEX = /^[A-Z0-9-]{3,20}$/
export const BUCKET_FOTOS = 'fotos-reportes'
/** Ruta de la foto en el bucket privado: `pendientes/<id>.jpg` (id en minúsculas). */
export const rutaFoto = (id: string) => `pendientes/${id}.jpg`

/** RPC `crear_reporte` (solo `authenticated`: exige sesión y haber llamado `registrar_observador`; sin eso responde 42501).
 *  Idempotente por `p_id` + `p_dispositivo` + el mismo observador. Límite: 10 envíos en 10 min por observador (54000). */
export interface CrearReporteArgs {
  p_id: string
  p_codigo: string
  p_categoria: CodigoCategoria
  p_nota: string | null
  p_lon: number
  p_lat: number
  p_precision_m: number | null
  p_origen: OrigenUbicacion
  p_foto_path: string | null
  p_dispositivo: string
  p_observado_en: string // ISO 8601
  p_foto_sha256: string | null // hex de 64 caracteres
  p_grupo_codigo: string | null
}

export interface CrearReporteRespuesta {
  id: string
  estado: EstadoReporte
  dentro_manglar: boolean
  distancia_borde_m: number | null
  prioridad: Prioridad
  confianza: number
}

/** RPC `consultar_reporte(p_codigo)` (anon). Devuelve null si el código no existe. */
export interface ConsultaReporte {
  categoria: CodigoCategoria
  categoria_nombre: string
  estado: EstadoReporte
  creado_en: string
  revisado_en: string | null
  decision_nota: string | null
  historial: { estado: EstadoReporte; fecha: string }[]
}

export interface EspecieZona {
  especie: string
  nombre: string
  iucn: 'CR' | 'EN' | 'VU' | 'NT'
  grupo: string
}

/** Un criterio del modelo de criticidad, con su aporte al puntaje (explicable). */
export interface CriterioCriticidad {
  criterio: 'severidad' | 'conservacion' | 'biodiversidad' | 'recurrencia' | 'inmediatez'
  nombre: string
  valor: number // 0..1
  peso: number // 0..1; los pesos suman 1 y la CRA los edita en `criticidad_criterios`
  aporte: number // valor × peso × 100
  explicacion: string
}

/** Acción sugerida por la matriz criticidad × confianza. */
export type AccionSugerida =
  | 'operativo_inmediato'
  | 'verificar_en_campo'
  | 'programar_verificacion'
  | 'registrar_y_monitorear'

export const ACCIONES_SUGERIDAS: Record<AccionSugerida, string> = {
  operativo_inmediato: 'Operativo inmediato',
  verificar_en_campo: 'Verificar en campo con prioridad',
  programar_verificacion: 'Programar verificación',
  registrar_y_monitorear: 'Registrar y monitorear',
}

/** Zona del plan de manejo (capa «Prioridades de conservación» de la CRA) donde cae el reporte. */
export interface ZonaConservacion {
  prioridad: Prioridad | null
  accion: 'Preservación' | 'Restauración' | 'Recuperación' | 'Rehabilitación' | null
  fuente: string | null
}

/** RPC `reportes_panel(p_desde)` (solo revisores).
 *  `prioridad` es el NIVEL DE CRITICIDAD del reporte (alta/media/baja) calculado por el modelo. */
export interface ReportePanel {
  criticidad_puntaje: number // 0..100
  criticidad_desglose: CriterioCriticidad[]
  accion_sugerida: AccionSugerida
  zona_conservacion: ZonaConservacion
  id: string
  creado_en: string
  observado_en: string
  categoria: CodigoCategoria
  categoria_nombre: string
  nota: string | null
  lon: number
  lat: number
  precision_m: number | null
  origen_ubicacion: OrigenUbicacion
  foto_path: string | null
  foto_sha256: string | null
  estado: EstadoReporte
  decision_nota: string | null
  revisado_en: string | null
  dentro_manglar: boolean
  distancia_borde_m: number | null
  prioridad: Prioridad
  prioridad_razones: string[]
  confianza: number
  confianza_razones: string[]
  corroboraciones: number
  grupo_codigo: string | null
  especies_zona: EspecieZona[]
  /** Reporte de demostración: nunca se exporta como dato abierto. */
  es_demo: boolean
  /** Seudónimo del observador («Observador XXXXX»); null en reportes demo o anteriores al inicio de sesión.
   *  La CRA nunca ve el correo ni el identificador de la persona. */
  observador_alias?: string | null
  /** Reportes del mismo observador (sin demo); null si no tiene observador. */
  observador_reportes?: number | null
  /** Reportes validados del mismo observador (sin demo); null si no tiene observador. */
  observador_validados?: number | null
}

/** RPC `registrar_observador(p_acepto)` y `mi_perfil()` (authenticated).
 *  `registrar_observador` exige `p_acepto = true` (autorización de tratamiento de datos, Ley 1581; 22023) y es idempotente.
 *  `mi_perfil` devuelve null si la sesión aún no está registrada como observador. */
export interface PerfilObservador {
  alias: string // «Observador XXXXX», XXXXX de ABCDEFGHJKLMNPQRSTUVWXYZ23456789
  creado_en: string
  reportes: number
  validados: number
}

/** RPC `mis_reportes()` (authenticated): un elemento por reporte propio, el más reciente primero.
 *  No incluye criticidad ni confianza (solo para revisores). */
export interface MiReporte {
  id: string
  categoria: CodigoCategoria
  categoria_nombre: string
  estado: EstadoReporte
  creado_en: string
  revisado_en: string | null
  decision_nota: string | null
}

/** RPC `historial_reporte(p_id)` (solo revisores). */
export interface EntradaHistorial {
  estado_anterior: EstadoReporte | null
  estado_nuevo: EstadoReporte
  nota: string | null
  actor_email: string | null
  creado_en: string
}

/** RPC `decidir_reporte(p_id, p_estado, p_nota)` (solo revisores). */
export type EstadoDecision = Exclude<EstadoReporte, 'recibido'>

/** RPC `resumen_grupo(p_codigo)` (anon). */
export interface ResumenGrupo {
  grupo: string
  reportes: number
  validados: number
  ultimo: string | null
}

/** RPC `observaciones_validadas_geojson()` (anon): FeatureCollection WGS 84, lon/lat.
 *  Propiedades: id, categoria, categoria_nombre, fecha (observado_en, hora de Bogotá), estado,
 *  prioridad (nivel de criticidad), criticidad_puntaje, zona_accion, confianza, dentro_manglar,
 *  distancia_borde_m. Nunca nota, foto, dispositivo, código ni grupo. */
export const RPC = {
  crear: 'crear_reporte',
  consultar: 'consultar_reporte',
  panel: 'reportes_panel',
  historial: 'historial_reporte',
  decidir: 'decidir_reporte',
  esRevisor: 'es_revisor',
  resumenGrupo: 'resumen_grupo',
  geojson: 'observaciones_validadas_geojson',
  registrar: 'registrar_observador',
  miPerfil: 'mi_perfil',
  misReportes: 'mis_reportes',
} as const
