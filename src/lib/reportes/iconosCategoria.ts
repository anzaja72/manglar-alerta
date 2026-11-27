import { Axe, Buildings, Crosshair, Drop, Fire, Pipe, Question, SprayBottle, Waves, type Icon } from '@phosphor-icons/react'

export type TonoIcono = 'azul' | 'cian' | 'verde' | 'amarillo'

interface Visual {
  icono: Icon
  tono: TonoIcono
}

const VISUALES: Record<string, Visual> = {
  agroquimicos: { icono: SprayBottle, tono: 'verde' },
  tala: { icono: Axe, tono: 'amarillo' },
  taponamiento: { icono: Waves, tono: 'cian' },
  contaminacion: { icono: Drop, tono: 'azul' },
  incendio: { icono: Fire, tono: 'amarillo' },
  caza: { icono: Crosshair, tono: 'cian' },
  construccion: { icono: Buildings, tono: 'azul' },
  aguas_servidas: { icono: Pipe, tono: 'verde' },
  otro: { icono: Question, tono: 'azul' },
}

/** Ícono y color de una categoría; null si el código es desconocido (se usa el emoji). */
export function visualDeCategoria(codigo: string): Visual | null {
  return Object.hasOwn(VISUALES, codigo) ? VISUALES[codigo] : null
}
