import type { Vista } from '../../lib/panel/vistas'
import { ETAPA_DE_VISTA } from '../../lib/panel/vistas'

const ETAPAS: { n: 1 | 2 | 3; titulo: string; sub: string; vista: Vista }[] = [
  { n: 1, titulo: '1. Monitoreo en vivo', sub: 'Reportes ciudadanos en tiempo real', vista: 'panel' },
  { n: 2, titulo: '2. Validación técnica', sub: 'Revisión y verificación en campo', vista: 'validacion' },
  { n: 3, titulo: '3. Datos abiertos', sub: 'Histórico territorial y descarga', vista: 'datos' },
]

export function Etapas({ vista, onVista }: { vista: Vista; onVista: (v: Vista) => void }) {
  const activa = ETAPA_DE_VISTA[vista]
  return (
    <ol className="pn-etapas" aria-label="Etapas del proceso">
      {ETAPAS.map((e) => (
        <li key={e.n}>
          <button type="button" className={`pn-etapa${e.n === activa ? ' pn-etapa-activa' : ''}`} aria-current={e.n === activa ? 'step' : undefined} onClick={() => onVista(e.vista)}>
            <strong>{e.titulo}</strong>
            <span>{e.sub}</span>
          </button>
        </li>
      ))}
    </ol>
  )
}
