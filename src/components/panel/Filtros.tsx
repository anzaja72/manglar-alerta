import { CATEGORIAS, type EstadoReporte, type Prioridad } from '../../lib/contrato'
import { ETIQUETA_ESTADO, ETIQUETA_PRIORIDAD } from '../../lib/panel/formato'
import type { FiltrosPanel } from '../../lib/panel/filtros'

export function Filtros({ valor, onChange }: { valor: FiltrosPanel; onChange: (f: FiltrosPanel) => void }) {
  return (
    <div className="pn-filtros" role="group" aria-label="Filtros">
      <select aria-label="Estado" value={valor.estado} onChange={(e) => onChange({ ...valor, estado: e.target.value as EstadoReporte | '' })}>
        <option value="">Estado: Todos</option>
        {(Object.keys(ETIQUETA_ESTADO) as EstadoReporte[]).map((e) => (
          <option key={e} value={e}>
            Estado: {ETIQUETA_ESTADO[e]}
          </option>
        ))}
      </select>
      <select aria-label="Prioridad" value={valor.prioridad} onChange={(e) => onChange({ ...valor, prioridad: e.target.value as Prioridad | '' })}>
        <option value="">Prioridad: Todas</option>
        {(Object.keys(ETIQUETA_PRIORIDAD) as Prioridad[]).map((p) => (
          <option key={p} value={p}>
            Prioridad: {ETIQUETA_PRIORIDAD[p]}
          </option>
        ))}
      </select>
      <select aria-label="Categoría" value={valor.categoria} onChange={(e) => onChange({ ...valor, categoria: e.target.value })}>
        <option value="">Categoría: Todas</option>
        {CATEGORIAS.map((c) => (
          <option key={c.codigo} value={c.codigo}>
            {c.nombre}
          </option>
        ))}
      </select>
      <input type="search" aria-label="Código de grupo" placeholder="Código de grupo" value={valor.grupo} onChange={(e) => onChange({ ...valor, grupo: e.target.value })} />
    </div>
  )
}
