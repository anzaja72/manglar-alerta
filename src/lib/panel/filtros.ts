import type { EstadoReporte, Prioridad } from '../contrato'

export interface FiltrosPanel {
  estado: EstadoReporte | ''
  prioridad: Prioridad | ''
  categoria: string
  grupo: string
}

export const FILTROS_VACIOS: FiltrosPanel = { estado: '', prioridad: '', categoria: '', grupo: '' }

export function aplicarFiltros<T extends { estado: string; prioridad: string; categoria: string; grupo_codigo: string | null }>(
  lista: T[],
  f: FiltrosPanel,
): T[] {
  const grupo = f.grupo.trim().toLowerCase()
  return lista.filter(
    (r) =>
      (!f.estado || r.estado === f.estado) &&
      (!f.prioridad || r.prioridad === f.prioridad) &&
      (!f.categoria || r.categoria === f.categoria) &&
      (!grupo || (r.grupo_codigo ?? '').toLowerCase().includes(grupo)),
  )
}

/** Búsqueda libre del encabezado: categoría, nota, grupo o código de grupo. */
export function coincideBusqueda(r: { categoria_nombre: string; nota: string | null; grupo_codigo: string | null }, consulta: string): boolean {
  const q = consulta.trim().toLowerCase()
  if (!q) return true
  return [r.categoria_nombre, r.nota ?? '', r.grupo_codigo ?? ''].some((t) => t.toLowerCase().includes(q))
}
