/** Catálogo de especies que el ciudadano puede señalar en un reporte. No importa three: el 3D se carga aparte. */

export type CategoriaConEspecie = 'caza' | 'tala'
export type GrupoEspecie = 'fauna' | 'flora'

/** Ficha informativa breve de la especie. */
export interface FichaEspecie {
  familia: string
  descripcion: string
  habitat: string
  distribucion: string
  importancia: string
  adaptacion: string
}

export interface Especie {
  id: string
  nombre: string
  cientifico: string
  grupo: GrupoEspecie
  /** Estado de conservación (UICN) en español; null si no aplica. */
  uicn: string | null
  categoria: CategoriaConEspecie
  /** Cómo reconocerla a simple vista. */
  rasgo: string
  /** Ruta pública de un modelo GLB real; mientras carga (o si falla) se usa el modelo procedural. */
  glb?: string
  /** Giro inicial (rad) de la miniatura del GLB; por defecto 0,7. Sirve para mostrar el modelo de perfil. */
  giroInicial?: number
  ficha?: FichaEspecie
}

export const ESPECIES: Especie[] = [
  { id: 'colibri-cienaguero', nombre: 'Colibrí cienaguero', cientifico: 'Chrysuronia lilliae', grupo: 'fauna', uicn: 'En Peligro', categoria: 'caza', rasgo: 'Azul zafiro en garganta y pecho, espalda verde, cola oscura.' },
  { id: 'lisa', nombre: 'Lisa', cientifico: 'Mugil incilis', grupo: 'fauna', uicn: 'Preocupación menor', categoria: 'caza', rasgo: 'Cuerpo plateado alargado, escamas grandes, dos aletas dorsales.', glb: '/modelos/lisa.glb' },
  { id: 'cangrejo-azul', nombre: 'Cangrejo azul', cientifico: 'Cardisoma guanhumi', grupo: 'fauna', uicn: 'No evaluado', categoria: 'caza', rasgo: 'Caparazón azul o lila, pinzas desiguales.', glb: '/modelos/cangrejo-azul.glb' },
  { id: 'iguana-verde', nombre: 'Iguana verde', cientifico: 'Iguana iguana', grupo: 'fauna', uicn: 'Preocupación menor', categoria: 'caza', rasgo: 'Verde, cresta de espinas en el lomo, cola con anillos.', glb: '/modelos/iguana-verde.glb', giroInicial: 1.5 },
  { id: 'mapache-cangrejero', nombre: 'Mapache cangrejero', cientifico: 'Procyon cancrivorus', grupo: 'fauna', uicn: 'Preocupación menor', categoria: 'caza', rasgo: 'También llamado zorra manglera. Gris con antifaz negro y cola con anillos.', glb: '/modelos/mapache-cangrejero.glb' },
  { id: 'tilapia', nombre: 'Tilapia', cientifico: 'Cichlidae', grupo: 'fauna', uicn: null, categoria: 'caza', rasgo: 'Cuerpo alto y aplanado a los lados, con una aleta dorsal larga.' },

  { id: 'mangle-rojo', nombre: 'Mangle rojo', cientifico: 'Rhizophora mangle', grupo: 'flora', uicn: null, categoria: 'tala', rasgo: 'Tronco café, raíces zancudas que salen del tronco, hojas verdes brillantes.', glb: '/modelos/mangle-rojo.glb' },
  { id: 'mangle-negro', nombre: 'Mangle negro o salado', cientifico: 'Avicennia germinans', grupo: 'flora', uicn: null, categoria: 'tala', rasgo: 'Hojas ovaladas y raíces respiratorias que sobresalen verticalmente del lodo.',
    ficha: {
      familia: 'Acanthaceae',
      descripcion: 'Árbol de manglar con hojas verdes, ovaladas y raíces que sobresalen del suelo.',
      habitat: 'Zonas costeras, estuarios y suelos fangosos con agua salobre.',
      distribucion: 'Presente en el Caribe colombiano, incluido el departamento del Atlántico.',
      importancia: 'Protege las costas de la erosión, captura carbono y sirve de refugio y alimento para numerosas especies.',
      adaptacion: 'Tolera altas concentraciones de sal y posee raíces respiratorias llamadas neumatóforos.',
    },
  },
  { id: 'mangle-blanco', nombre: 'Mangle blanco', cientifico: 'Laguncularia racemosa', grupo: 'flora', uicn: null, categoria: 'tala', rasgo: 'Hojas redondeadas con dos glándulas, flores blancas en racimo.' },
  { id: 'salicornia', nombre: 'Salicornia', cientifico: 'Salicornia sp.', grupo: 'flora', uicn: null, categoria: 'tala', rasgo: 'Tallos verdes segmentados, sin hojas visibles.' },
  { id: 'batis', nombre: 'Batis', cientifico: 'Batis maritima', grupo: 'flora', uicn: null, categoria: 'tala', rasgo: 'Tallos carnosos rojizos, rastrero.' },
  { id: 'verdolaga-de-mar', nombre: 'Verdolaga de playa', cientifico: 'Sesuvium portulacastrum', grupo: 'flora', uicn: null, categoria: 'tala', rasgo: 'Planta rastrera de tallos rojizos y hojas verdes, carnosas y alargadas.',
    ficha: {
      familia: 'Aizoaceae',
      descripcion: 'Planta rastrera de tallos rojizos y hojas verdes, carnosas y alargadas.',
      habitat: 'Playas y suelos arenosos con alta salinidad.',
      distribucion: 'Presente en el Caribe colombiano, incluido el Atlántico.',
      importancia: 'Ayuda a estabilizar la arena, contribuye a la protección del suelo costero y favorece la restauración de playas y dunas.',
      adaptacion: 'Tolera la salinidad y la exposición solar.',
    },
  },
  { id: 'buchon-de-agua', nombre: 'Buchón de agua', cientifico: 'Eichhornia crassipes', grupo: 'flora', uicn: null, categoria: 'tala', rasgo: 'Roseta flotante, flores lila con mancha amarilla.' },
  { id: 'lenteja-de-agua', nombre: 'Lenteja de agua', cientifico: 'Lemna sp.', grupo: 'flora', uicn: null, categoria: 'tala', rasgo: 'Hojas diminutas verdes flotando en grupo.' },
  { id: 'lechuga-de-agua', nombre: 'Lechuga de agua', cientifico: 'Pistia stratiotes', grupo: 'flora', uicn: null, categoria: 'tala', rasgo: 'Roseta verde claro con hojas aterciopeladas.' },
  { id: 'uva-de-playa', nombre: 'Uva de playa', cientifico: 'Coccoloba uvifera', grupo: 'flora', uicn: null, categoria: 'tala', rasgo: 'Arbusto con racimos de frutos morados.' },
  { id: 'icaco', nombre: 'Icaco', cientifico: 'Chrysobalanus icaco', grupo: 'flora', uicn: null, categoria: 'tala', rasgo: 'Arbusto con frutos redondos rojos a morados.' },
  { id: 'mangle-zaragoza', nombre: 'Mangle zaragoza', cientifico: 'Conocarpus erectus', grupo: 'flora', uicn: null, categoria: 'tala', rasgo: 'Arbusto con frutos secos en espiral, hojas angostas.' },
]

export function esCategoriaConEspecie(c: string | null): c is CategoriaConEspecie {
  return c === 'caza' || c === 'tala'
}

export function especiesDeCategoria(c: CategoriaConEspecie): Especie[] {
  return ESPECIES.filter((e) => e.categoria === c)
}

export function especiePorId(id: string | null): Especie | null {
  return ESPECIES.find((e) => e.id === id) ?? null
}

export const NOTA_MAX_ENVIO = 500

/** Nota que se envía: «[Especie: nombre (científico)] nota». El total nunca pasa de 500 caracteres. */
export function notaConEspecie(especie: Especie | null, nota: string): string {
  const limpia = nota.trim()
  if (!especie) return limpia.slice(0, NOTA_MAX_ENVIO)
  const prefijo = `[Especie: ${especie.nombre} (${especie.cientifico})]`
  if (limpia === '') return prefijo
  return `${prefijo} ${limpia.slice(0, NOTA_MAX_ENVIO - prefijo.length - 1).trimEnd()}`
}
