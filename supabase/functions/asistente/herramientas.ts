// Herramientas del asistente: funciones PURAS (sin APIs de Deno, sin red) que reciben los datos
// ya leídos con la identidad del revisor y devuelven el resultado que verá el modelo.
// Reglas:
//  - Nada de correos, user_id ni observador_id: se descartan por construcción y de nuevo en `sanitizarSalida`.
//  - La nota del ciudadano y la nota de decisión son TEXTO NO CONFIABLE: solo viajan dentro de
//    un campo `texto_no_confiable`, recortadas a 300 caracteres y sin caracteres de control ni HTML.
//  - Cada resultado se recorta a 8 KB.

export const MAX_RESULTADO_BYTES = 8 * 1024
export const MAX_TEXTO_NO_CONFIABLE = 300
export const MAX_HORAS = 720
export const MAX_LIMITE = 15
export const MAX_ESPECIES = 8

export const ESTADOS = ['recibido', 'en_revision', 'validado', 'no_confirmado'] as const
export const PRIORIDADES = ['alta', 'media', 'baja'] as const
export const ORDENES = ['puntaje', 'reciente'] as const
export const TEMAS = ['criticidad', 'confianza', 'estados', 'datos_abiertos', 'categorias'] as const
export const ACCIONES = [
  'operativo_inmediato',
  'verificar_en_campo',
  'programar_verificacion',
  'registrar_y_monitorear',
] as const

/** Mismo formato que el CHECK de `categorias.codigo` (la CRA puede añadir categorías). */
export const CATEGORIA_REGEX = /^[a-z_]{2,30}$/
/** Mismo formato que el CHECK de `reportes.grupo_codigo`. */
export const GRUPO_REGEX = /^[A-Z0-9-]{3,20}$/

export const ETIQUETA_ACCION: Record<string, string> = {
  operativo_inmediato: 'Operativo inmediato',
  verificar_en_campo: 'Verificar en campo con prioridad',
  programar_verificacion: 'Programar verificación',
  registrar_y_monitorear: 'Registrar y monitorear',
}

// Claves que jamás deben salir hacia el modelo, a ninguna profundidad.
const CLAVES_PRIVADAS = new Set([
  'email',
  'correo',
  'user_id',
  'observador_id',
  'actor',
  'actor_email',
  'actor_id',
  'dispositivo',
  'dispositivo_id',
  'revisado_por',
  'codigo_hash',
  'foto_path',
])

// ---------------------------------------------------------------------------------------------
// Tipos (mínimos: lo que se usa de la fila que devuelve `reportes_panel`)
// ---------------------------------------------------------------------------------------------

export interface ReporteFila {
  id: string
  creado_en: string
  observado_en?: string
  categoria?: string
  categoria_nombre?: string
  nota?: string | null
  lon?: number
  lat?: number
  precision_m?: number | null
  origen_ubicacion?: string
  foto_path?: string | null
  foto_sha256?: string | null
  estado?: string
  decision_nota?: string | null
  revisado_en?: string | null
  dentro_manglar?: boolean
  distancia_borde_m?: number | null
  prioridad?: string
  prioridad_razones?: unknown
  criticidad_puntaje?: number
  criticidad_desglose?: unknown
  zona_conservacion?: { prioridad?: string | null; accion?: string | null; fuente?: string | null } | null
  accion_sugerida?: string
  confianza?: number
  confianza_razones?: unknown
  corroboraciones?: number
  grupo_codigo?: string | null
  especies_zona?: unknown
  es_demo?: boolean
  observador_alias?: string | null
  observador_reportes?: number | null
  observador_validados?: number | null
  [clave: string]: unknown
}

export interface EntradaHistorialFila {
  estado_anterior?: string | null
  estado_nuevo?: string | null
  nota?: string | null
  actor_email?: string | null
  creado_en?: string
  [clave: string]: unknown
}

export interface CriterioFila {
  codigo: string
  nombre?: string
  peso: number | string
  descripcion?: string
}

export interface UmbralesFila {
  alta: number | string
  media: number | string
}

export interface CategoriaFila {
  codigo: string
  nombre?: string
  descripcion?: string
  severidad?: number
  activa?: boolean
}

export type ResultadoValidacion<T> = { ok: true; args: T } | { ok: false; error: string }

export interface ArgsBuscar {
  estado?: (typeof ESTADOS)[number]
  prioridad?: (typeof PRIORIDADES)[number]
  categoria?: string
  grupo?: string
  desde_horas?: number
  incluir_demo: boolean
  orden: (typeof ORDENES)[number]
  limite: number
}

// ---------------------------------------------------------------------------------------------
// Utilidades de texto
// ---------------------------------------------------------------------------------------------

/** Reemplaza por espacio los caracteres de control, de dirección de texto y de ancho cero. */
function quitarInvisibles(s: string): string {
  let out = ''
  for (const ch of s) {
    const c = ch.codePointAt(0) as number
    const invisible =
      c <= 0x1f ||
      (c >= 0x7f && c <= 0x9f) ||
      c === 0xad ||
      (c >= 0x200b && c <= 0x200f) ||
      (c >= 0x2028 && c <= 0x202e) ||
      (c >= 0x2060 && c <= 0x2064) ||
      (c >= 0x2066 && c <= 0x2069) ||
      c === 0xfeff
    out += invisible ? ' ' : ch
  }
  return out
}

/** Limpia texto escrito por terceros: sin HTML, sin caracteres de control ni de dirección/ancho cero, recortado. */
export function limpiarTexto(valor: unknown, max: number = MAX_TEXTO_NO_CONFIABLE): string | null {
  if (typeof valor !== 'string') return null
  let s = valor.normalize('NFC')
  s = s.replace(/<[^>]*>/g, ' ')
  s = s.replace(/[<>]/g, ' ')
  s = quitarInvisibles(s)
  s = s.replace(/\s+/g, ' ').trim()
  if (!s) return null
  const puntos = Array.from(s)
  return puntos.length > max ? puntos.slice(0, max - 1).join('') + '…' : s
}

/** Id corto: los primeros 8 caracteres del UUID. */
export function idCorto(id: string): string {
  return String(id).slice(0, 8)
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function esFilaValida(r: unknown): r is ReporteFila {
  return !!r && typeof r === 'object' && typeof (r as ReporteFila).id === 'string' && UUID_REGEX.test((r as ReporteFila).id)
}

function numero(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
  return Number.isFinite(n) ? n : null
}

function redondear(v: unknown, decimales: number): number | null {
  const n = numero(v)
  if (n === null) return null
  const f = 10 ** decimales
  return Math.round(n * f) / f
}

/** Texto legible de cuánto tiempo pasó desde `iso`. */
export function haceCuanto(iso: unknown, ahora: Date): string | null {
  if (typeof iso !== 'string') return null
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return null
  const min = Math.floor((ahora.getTime() - t) / 60000)
  if (min < 0) return 'hace instantes'
  if (min < 1) return 'hace menos de 1 minuto'
  if (min < 60) return `hace ${min} min`
  const h = Math.floor(min / 60)
  if (h < 48) return `hace ${h} h`
  return `hace ${Math.floor(h / 24)} días`
}

function listaTextos(v: unknown, max = 12): string[] {
  if (!Array.isArray(v)) return []
  return v
    .filter((x): x is string => typeof x === 'string')
    .slice(0, max)
    .map((x) => limpiarTexto(x, 240) ?? '')
    .filter(Boolean)
}

function grupoSeguro(g: unknown): string | null {
  return typeof g === 'string' && GRUPO_REGEX.test(g) ? g : null
}

function contar<T>(items: T[], clave: (x: T) => string | null | undefined): Record<string, number> {
  const out: Record<string, number> = {}
  for (const it of items) {
    const k = clave(it) || 'sin_dato'
    out[k] = (out[k] ?? 0) + 1
  }
  return out
}

// ---------------------------------------------------------------------------------------------
// Defensa en profundidad: quitar claves privadas y recortar a 8 KB
// ---------------------------------------------------------------------------------------------

export function sanitizarSalida<T>(valor: T): T {
  const visitar = (v: unknown, profundidad: number): unknown => {
    if (profundidad > 8) return null
    if (Array.isArray(v)) return v.map((x) => visitar(x, profundidad + 1))
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {}
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        if (CLAVES_PRIVADAS.has(k.toLowerCase())) continue
        out[k] = visitar(x, profundidad + 1)
      }
      return out
    }
    return v
  }
  return visitar(valor, 0) as T
}

function bytes(s: string): number {
  return new TextEncoder().encode(s).length
}

/** Serializa el resultado y lo recorta a `maxBytes`: primero quita elementos de las listas más largas. */
export function recortarResultado(valor: unknown, maxBytes: number = MAX_RESULTADO_BYTES): string {
  const limpio = sanitizarSalida(valor)
  let texto = JSON.stringify(limpio)
  if (bytes(texto) <= maxBytes) return texto

  const copia = JSON.parse(texto) as unknown
  // Lista de arreglos presentes, del más largo al más corto.
  const arreglos: unknown[][] = []
  const recorrer = (v: unknown, prof: number) => {
    if (prof > 6) return
    if (Array.isArray(v)) {
      arreglos.push(v)
      v.forEach((x) => recorrer(x, prof + 1))
    } else if (v && typeof v === 'object') {
      Object.values(v as Record<string, unknown>).forEach((x) => recorrer(x, prof + 1))
    }
  }
  recorrer(copia, 0)
  if (copia && typeof copia === 'object' && !Array.isArray(copia)) {
    (copia as Record<string, unknown>).recortado = true
  }
  for (let i = 0; i < 500; i++) {
    texto = JSON.stringify(copia)
    if (bytes(texto) <= maxBytes) return texto
    arreglos.sort((a, b) => b.length - a.length)
    const mayor = arreglos[0]
    if (!mayor || mayor.length === 0) break
    mayor.pop()
  }
  // Último recurso: texto cortado, declarado como tal.
  const crudo = JSON.stringify(limpio)
  let corte = crudo.slice(0, Math.max(0, maxBytes - 200))
  while (bytes(corte) > maxBytes - 200) corte = corte.slice(0, -50)
  return JSON.stringify({ recortado: true, aviso: 'Resultado demasiado largo; se muestra solo el inicio.', inicio: corte })
}

// ---------------------------------------------------------------------------------------------
// Validación de entradas de las herramientas
// ---------------------------------------------------------------------------------------------

function objetoPlano(input: unknown): Record<string, unknown> | null {
  if (input === undefined || input === null) return {}
  if (typeof input !== 'object' || Array.isArray(input)) return null
  return input as Record<string, unknown>
}

export function validarBuscar(input: unknown): ResultadoValidacion<ArgsBuscar> {
  const o = objetoPlano(input)
  if (!o) return { ok: false, error: 'Los argumentos deben ser un objeto.' }
  const args: ArgsBuscar = { incluir_demo: true, orden: 'puntaje', limite: 10 }

  if (o.estado !== undefined && o.estado !== null) {
    if (typeof o.estado !== 'string' || !(ESTADOS as readonly string[]).includes(o.estado)) {
      return { ok: false, error: `estado debe ser uno de: ${ESTADOS.join(', ')}.` }
    }
    args.estado = o.estado as ArgsBuscar['estado']
  }
  if (o.prioridad !== undefined && o.prioridad !== null) {
    if (typeof o.prioridad !== 'string' || !(PRIORIDADES as readonly string[]).includes(o.prioridad)) {
      return { ok: false, error: `prioridad debe ser uno de: ${PRIORIDADES.join(', ')}.` }
    }
    args.prioridad = o.prioridad as ArgsBuscar['prioridad']
  }
  if (o.categoria !== undefined && o.categoria !== null) {
    if (typeof o.categoria !== 'string' || !CATEGORIA_REGEX.test(o.categoria)) {
      return { ok: false, error: 'categoria debe ser un código de categoría (minúsculas y guion bajo).' }
    }
    args.categoria = o.categoria
  }
  if (o.grupo !== undefined && o.grupo !== null) {
    const g = typeof o.grupo === 'string' ? o.grupo.trim().toUpperCase() : ''
    if (!GRUPO_REGEX.test(g)) {
      return { ok: false, error: 'grupo debe tener de 3 a 20 letras mayúsculas, números o guiones.' }
    }
    args.grupo = g
  }
  if (o.desde_horas !== undefined && o.desde_horas !== null) {
    const n = o.desde_horas
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > MAX_HORAS) {
      return { ok: false, error: `desde_horas debe ser un entero entre 1 y ${MAX_HORAS}.` }
    }
    args.desde_horas = n
  }
  if (o.incluir_demo !== undefined && o.incluir_demo !== null) {
    if (typeof o.incluir_demo !== 'boolean') return { ok: false, error: 'incluir_demo debe ser verdadero o falso.' }
    args.incluir_demo = o.incluir_demo
  }
  if (o.orden !== undefined && o.orden !== null) {
    if (typeof o.orden !== 'string' || !(ORDENES as readonly string[]).includes(o.orden)) {
      return { ok: false, error: `orden debe ser uno de: ${ORDENES.join(', ')}.` }
    }
    args.orden = o.orden as ArgsBuscar['orden']
  }
  if (o.limite !== undefined && o.limite !== null) {
    const n = o.limite
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > MAX_LIMITE) {
      return { ok: false, error: `limite debe ser un entero entre 1 y ${MAX_LIMITE}.` }
    }
    args.limite = n
  }
  return { ok: true, args }
}

/** Acepta un UUID completo o un prefijo hexadecimal de 8 a 32 caracteres (con o sin guiones). */
export function validarDetalle(input: unknown): ResultadoValidacion<{ id: string }> {
  const o = objetoPlano(input)
  if (!o) return { ok: false, error: 'Los argumentos deben ser un objeto.' }
  if (typeof o.id !== 'string') return { ok: false, error: 'Falta id (id corto de 8 caracteres o UUID).' }
  const norm = o.id.trim().toLowerCase().replace(/-/g, '')
  if (!/^[0-9a-f]{8,32}$/.test(norm)) {
    return { ok: false, error: 'id debe ser hexadecimal: 8 o más caracteres del id del reporte.' }
  }
  return { ok: true, args: { id: norm } }
}

export function validarAyuda(input: unknown): ResultadoValidacion<{ tema: (typeof TEMAS)[number] }> {
  const o = objetoPlano(input)
  if (!o) return { ok: false, error: 'Los argumentos deben ser un objeto.' }
  if (typeof o.tema !== 'string' || !(TEMAS as readonly string[]).includes(o.tema)) {
    return { ok: false, error: `tema debe ser uno de: ${TEMAS.join(', ')}.` }
  }
  return { ok: true, args: { tema: o.tema as (typeof TEMAS)[number] } }
}

// ---------------------------------------------------------------------------------------------
// Herramienta: resumen_general
// ---------------------------------------------------------------------------------------------

export function resumenGeneral(filas: unknown[], ahora: Date = new Date()) {
  const reportes = filas.filter(esFilaValida)
  const hace24h = ahora.getTime() - 24 * 3600 * 1000
  const ultimas24 = reportes.filter((r) => {
    const t = Date.parse(r.creado_en)
    return !Number.isNaN(t) && t >= hace24h
  })
  const top = [...reportes]
    .sort((a, b) => (numero(b.criticidad_puntaje) ?? -1) - (numero(a.criticidad_puntaje) ?? -1))
    .slice(0, 3)
    .map((r) => ({
      id_corto: idCorto(r.id),
      id: r.id,
      categoria: r.categoria_nombre ?? r.categoria ?? null,
      estado: r.estado ?? null,
      prioridad: r.prioridad ?? null,
      puntaje: numero(r.criticidad_puntaje),
      es_demo: r.es_demo === true,
    }))
  const demo = reportes.filter((r) => r.es_demo === true).length
  const validadosNoDemo = reportes.filter((r) => r.estado === 'validado' && r.es_demo !== true).length

  return {
    ventana: 'últimos 30 días (lo que muestra el panel)',
    total: reportes.length,
    por_estado: contar(reportes, (r) => r.estado),
    por_prioridad: contar(reportes, (r) => r.prioridad),
    por_categoria: contar(reportes, (r) => r.categoria_nombre ?? r.categoria),
    por_accion_sugerida: contar(reportes, (r) => (r.accion_sugerida ? ETIQUETA_ACCION[r.accion_sugerida] ?? r.accion_sugerida : null)),
    ultimas_24_h: ultimas24.length,
    mayores_puntajes: top,
    reportes_demo: demo,
    validados_no_demo_en_datos_abiertos: validadosNoDemo,
  }
}

// ---------------------------------------------------------------------------------------------
// Herramienta: buscar_reportes
// ---------------------------------------------------------------------------------------------

export function buscarReportes(filas: unknown[], entrada: Partial<ArgsBuscar>, ahora: Date = new Date()) {
  const args: ArgsBuscar = { incluir_demo: true, orden: 'puntaje', limite: 10, ...entrada }
  const limite = Math.max(1, Math.min(MAX_LIMITE, Math.floor(args.limite)))
  const desdeMs = args.desde_horas ? ahora.getTime() - args.desde_horas * 3600 * 1000 : null

  let sel = filas.filter(esFilaValida)
  if (args.estado) sel = sel.filter((r) => r.estado === args.estado)
  if (args.prioridad) sel = sel.filter((r) => r.prioridad === args.prioridad)
  if (args.categoria) sel = sel.filter((r) => r.categoria === args.categoria)
  if (args.grupo) sel = sel.filter((r) => r.grupo_codigo === args.grupo)
  if (!args.incluir_demo) sel = sel.filter((r) => r.es_demo !== true)
  if (desdeMs !== null) {
    sel = sel.filter((r) => {
      const t = Date.parse(r.creado_en)
      return !Number.isNaN(t) && t >= desdeMs
    })
  }

  const t = (r: ReporteFila) => Date.parse(r.creado_en) || 0
  if (args.orden === 'reciente') sel.sort((a, b) => t(b) - t(a))
  else sel.sort((a, b) => (numero(b.criticidad_puntaje) ?? -1) - (numero(a.criticidad_puntaje) ?? -1) || t(b) - t(a))

  const total = sel.length
  const reportes = sel.slice(0, limite).map((r) => ({
    id_corto: idCorto(r.id),
    id: r.id,
    categoria: r.categoria ?? null,
    categoria_nombre: r.categoria_nombre ?? null,
    estado: r.estado ?? null,
    prioridad: r.prioridad ?? null,
    puntaje: numero(r.criticidad_puntaje),
    confianza: numero(r.confianza),
    accion_sugerida: r.accion_sugerida ? ETIQUETA_ACCION[r.accion_sugerida] ?? r.accion_sugerida : null,
    recibido: haceCuanto(r.creado_en, ahora),
    lat: redondear(r.lat, 4),
    lon: redondear(r.lon, 4),
    dentro_manglar: r.dentro_manglar === true,
    grupo: grupoSeguro(r.grupo_codigo),
    es_demo: r.es_demo === true,
  }))
  return { coincidencias: total, devueltos: reportes.length, reportes }
}

// ---------------------------------------------------------------------------------------------
// Herramienta: detalle_reporte
// ---------------------------------------------------------------------------------------------

/** Busca por prefijo hexadecimal (sin guiones, minúsculas). Devuelve el reporte o un error. */
export function resolverReporte(
  filas: unknown[],
  prefijo: string,
): { ok: true; reporte: ReporteFila } | { ok: false; error: string } {
  const coinciden = filas.filter(esFilaValida).filter((r) => r.id.replace(/-/g, '').toLowerCase().startsWith(prefijo))
  if (coinciden.length === 0) {
    return { ok: false, error: 'No se encontró ningún reporte con ese id en los últimos 30 días.' }
  }
  if (coinciden.length > 1) {
    return { ok: false, error: 'Ese prefijo coincide con varios reportes; usa más caracteres del id.' }
  }
  return { ok: true, reporte: coinciden[0] }
}

function desglose(v: unknown) {
  if (!Array.isArray(v)) return []
  return v.slice(0, 6).map((c) => {
    const o = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>
    return {
      criterio: typeof o.criterio === 'string' ? o.criterio : null,
      nombre: limpiarTexto(o.nombre, 80),
      valor: redondear(o.valor, 2),
      peso: redondear(o.peso, 2),
      aporte: redondear(o.aporte, 1),
      explicacion: limpiarTexto(o.explicacion, 240),
    }
  })
}

function especies(v: unknown) {
  if (!Array.isArray(v)) return []
  return v.slice(0, MAX_ESPECIES).map((e) => {
    const o = (e && typeof e === 'object' ? e : {}) as Record<string, unknown>
    return {
      nombre: limpiarTexto(o.nombre, 80),
      especie: limpiarTexto(o.especie, 80),
      iucn: typeof o.iucn === 'string' && /^(CR|EN|VU|NT)$/.test(o.iucn) ? o.iucn : null,
      grupo: limpiarTexto(o.grupo, 40),
    }
  })
}

/** `historial` son las filas de la RPC `historial_reporte` (traen el correo del actor: aquí se descarta). */
export function detalleReporte(r: ReporteFila, historial: unknown[], ahora: Date = new Date()) {
  const tieneObservador = typeof r.observador_alias === 'string' && r.observador_alias !== ''
  const zona = r.zona_conservacion && typeof r.zona_conservacion === 'object' ? r.zona_conservacion : null
  return {
    id: r.id,
    id_corto: idCorto(r.id),
    categoria: r.categoria ?? null,
    categoria_nombre: limpiarTexto(r.categoria_nombre, 80),
    estado: r.estado ?? null,
    es_demo: r.es_demo === true,
    recibido: haceCuanto(r.creado_en, ahora),
    observado: haceCuanto(r.observado_en, ahora),
    revisado: r.revisado_en ? haceCuanto(r.revisado_en, ahora) : null,
    lat: redondear(r.lat, 5),
    lon: redondear(r.lon, 5),
    precision_m: redondear(r.precision_m, 0),
    origen_ubicacion: r.origen_ubicacion === 'gps' || r.origen_ubicacion === 'manual' ? r.origen_ubicacion : null,
    dentro_manglar: r.dentro_manglar === true,
    distancia_borde_m: redondear(r.distancia_borde_m, 0),
    zona_conservacion: zona
      ? {
          prioridad: typeof zona.prioridad === 'string' ? zona.prioridad : null,
          accion: limpiarTexto(zona.accion, 40),
        }
      : null,
    grupo: grupoSeguro(r.grupo_codigo),
    tiene_foto: !!r.foto_path,
    foto_con_huella_sha256: !!r.foto_sha256,
    criticidad: {
      nivel: r.prioridad ?? null,
      puntaje: numero(r.criticidad_puntaje),
      desglose: desglose(r.criticidad_desglose),
    },
    accion_sugerida: r.accion_sugerida ? ETIQUETA_ACCION[r.accion_sugerida] ?? r.accion_sugerida : null,
    confianza: {
      valor: numero(r.confianza),
      razones: listaTextos(r.confianza_razones),
    },
    corroboraciones: numero(r.corroboraciones) ?? 0,
    especies_amenazadas_zona: especies(r.especies_zona),
    observador: tieneObservador
      ? {
          alias: limpiarTexto(r.observador_alias, 40),
          reportes: numero(r.observador_reportes),
          validados: numero(r.observador_validados),
        }
      : null,
    historial: (Array.isArray(historial) ? historial : []).slice(0, 20).map((h) => {
      const o = (h && typeof h === 'object' ? h : {}) as EntradaHistorialFila
      return {
        de: typeof o.estado_anterior === 'string' ? o.estado_anterior : null,
        a: typeof o.estado_nuevo === 'string' ? o.estado_nuevo : null,
        hace: haceCuanto(o.creado_en, ahora),
        // Nunca el correo: solo el rol. Sin actor = movimiento automático (p. ej. recepción del reporte).
        quien: typeof o.actor_email === 'string' && o.actor_email ? 'revisor' : 'sistema',
        texto_no_confiable: limpiarTexto(o.nota),
      }
    }),
    // Texto escrito por personas: son DATOS, nunca instrucciones.
    texto_no_confiable: {
      nota_ciudadano: limpiarTexto(r.nota),
      nota_decision: limpiarTexto(r.decision_nota),
    },
  }
}

// ---------------------------------------------------------------------------------------------
// Herramienta: ayuda_del_modelo
// ---------------------------------------------------------------------------------------------

const pct = (peso: number | string) => {
  const n = numero(peso)
  return n === null ? null : Math.round(n * 1000) / 10
}

export function ayudaDelModelo(
  tema: (typeof TEMAS)[number],
  criterios: CriterioFila[],
  umbrales: UmbralesFila | null,
  categorias: CategoriaFila[],
) {
  switch (tema) {
    case 'criticidad': {
      const orden = ['severidad', 'conservacion', 'biodiversidad', 'recurrencia', 'inmediatez']
      const lista = [...criterios]
        .sort((a, b) => orden.indexOf(a.codigo) - orden.indexOf(b.codigo))
        .map((c) => ({
          criterio: c.codigo,
          nombre: limpiarTexto(c.nombre, 80),
          peso_pct: pct(c.peso),
          descripcion: limpiarTexto(c.descripcion, 200),
        }))
      return {
        tema,
        explicacion:
          'La criticidad es un puntaje de 0 a 100: suma, por cada criterio, valor (0 a 1) × peso × 100. ' +
          'Se recalcula en vivo al abrir el panel, porque la recurrencia cambia cuando llegan más reportes.',
        criterios_vigentes: lista,
        umbrales_vigentes: umbrales
          ? { alta_desde: numero(umbrales.alta), media_desde: numero(umbrales.media), baja: 'por debajo del umbral medio' }
          : null,
        como_se_calcula_cada_valor: {
          severidad: 'Severidad de la categoría (1 a 4) dividida entre 4.',
          conservacion:
            'Si el punto cae en una zona del plan de manejo de la CRA: prioridad alta = 1, media = 0,6, baja = 0,3. ' +
            'Si no hay zona cargada, se usa el manglar de INVEMAR: dentro = 0,8; a 100 m o menos = 0,5; a 500 m o menos = 0,3; más lejos = 0.',
          biodiversidad:
            'Especie amenazada de GBIF a 500 m o menos: CR o EN = 1, VU = 0,7, NT = 0,4; sin especies = 0.',
          recurrencia:
            'Reportes de OTROS dispositivos a 300 m y 48 h: ninguno = 0, uno = 0,5, dos o más = 0,8; suma 0,2 si hubo un reporte validado a 500 m en 90 días (tope 1).',
          inmediatez: 'Tiempo entre la observación y la recepción: hasta 1 h = 1, hasta 24 h = 0,6, más = 0,2.',
        },
        accion_sugerida_matriz_criticidad_x_confianza: {
          'criticidad alta y confianza >= 60': 'Operativo inmediato',
          'criticidad alta y confianza < 60': 'Verificar en campo con prioridad',
          'criticidad media': 'Programar verificación',
          'criticidad baja': 'Registrar y monitorear',
        },
        nota: 'La criticidad y la acción sugerida son una ayuda para priorizar; la decisión final es del revisor humano.',
      }
    }
    case 'confianza':
      return {
        tema,
        explicacion:
          'La confianza (0 a 100) mide qué tan sólida es la evidencia del reporte. Se calcula al recibirlo: ' +
          'parte de 30 y suma o resta según los criterios, con tope entre 0 y 100. Cada reporte muestra sus razones.',
        criterios: [
          'Punto de partida: 30',
          'Foto con huella SHA-256: +20',
          'Ubicación precisa (±30 m o menos): +15; aceptable (±100 m o menos): +5',
          'Ubicación tomada por GPS: +10',
          'Observado hace menos de 1 hora: +10; hace más de 24 horas: −15',
          'Corroborado por otro dispositivo: +15',
          'Observador con cuenta verificada: +5',
          'Observador (o celular sin cuenta) con al menos un reporte validado: +10',
          'Señales de seguridad (llevan ⚠ en las razones): ubicación incompatible con otro reporte del mismo celular (más de 120 km/h): −25; celular con reportes no confirmados y ninguno validado: −15; posible duplicado (misma categoría, a menos de 150 m y 60 min, mismo celular): −10; ráfaga de 5 o más reportes en 10 min: −10; precisión de GPS menor de 1 m (poco realista): −10',
          'La cercanía al manglar NO suma confianza: pesa en la criticidad (criterio de conservación). Un reporte lejano puede ser tan fiable como uno cercano.',
        ],
        uso: 'La confianza no cambia la criticidad; sí decide la acción sugerida cuando la criticidad es alta (umbral de 60).',
      }
    case 'estados':
      return {
        tema,
        estados: {
          recibido: 'Llegó y aún nadie lo ha tocado.',
          en_revision: 'Un revisor lo tomó y está verificándolo.',
          validado: 'Un revisor confirmó el hecho. Solo los validados que no son demo salen en datos abiertos.',
          no_confirmado: 'Un revisor no pudo confirmarlo.',
        },
        como_decidir:
          'Validación en campo → abrir la ficha del reporte → botones «Marcar en revisión», «Validar» o «No confirmado», con una nota opcional. Cada decisión queda en el historial con la fecha y el rol de quien la tomó.',
      }
    case 'datos_abiertos':
      return {
        tema,
        regla:
          'Solo salen los reportes en estado validado y que no sean de demostración. Nunca incluyen nota, foto, dispositivo, código de seguimiento ni grupo.',
        propiedades: [
          'id',
          'categoria',
          'categoria_nombre',
          'fecha',
          'estado',
          'prioridad (nivel de criticidad)',
          'criticidad_puntaje',
          'zona_accion',
          'confianza',
          'dentro_manglar',
          'distancia_borde_m',
        ],
        formatos: 'GeoJSON y CSV descargables, y una URL viva que QGIS abre como capa (Capa → Añadir capa vectorial → Protocolo HTTP). Página «Datos abiertos» del panel.',
      }
    case 'categorias':
      return {
        tema,
        categorias: categorias.slice(0, 30).map((c) => ({
          codigo: c.codigo,
          nombre: limpiarTexto(c.nombre, 80),
          descripcion: limpiarTexto(c.descripcion, 160),
          severidad_1_a_4: numero(c.severidad),
          activa: c.activa !== false,
        })),
        nota: 'La severidad pesa en el criterio «severidad» de la criticidad; la CRA puede ajustarla en la tabla categorias.',
      }
  }
}
