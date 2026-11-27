import { Warning } from '@phosphor-icons/react'
import MapaBase from '../MapaBase'
import type { ReportePanel } from '../../lib/contrato'
import { COLOR_PRIORIDAD, ETIQUETA_PRIORIDAD } from '../../lib/panel/formato'
import { AjusteInicial, MarcadoresMapa } from './MarcadoresMapa'

export function Leyenda() {
  return (
    <ul className="pn-leyenda" aria-label="Leyenda del mapa">
      {(['alta', 'media', 'baja'] as const).map((n) => (
        <li key={n}>
          <i style={{ background: COLOR_PRIORIDAD[n] }} />
          {ETIQUETA_PRIORIDAD[n]}
        </li>
      ))}
      <li>
        <i className="pn-ley-ok" />
        Validado
      </li>
      <li>
        <i className="pn-ley-no" />
        No confirmado
      </li>
    </ul>
  )
}

interface Props {
  reportes: ReportePanel[]
  resaltados: ReadonlySet<string>
  seleccionado: string | null
  onSeleccionar: (id: string) => void
  ultimo: ReportePanel | null
  nuevoAhora: boolean
}

/** «Alertas georreferenciadas en el manglar»: mapa con marcadores por criticidad y último aviso. */
export function TarjetaMapa({ reportes, resaltados, seleccionado, onSeleccionar, ultimo, nuevoAhora }: Props) {
  return (
    <section className="pn-card pn-card-mapa" aria-label="Alertas georreferenciadas en el manglar">
      <header className="pn-card-cab">
        <h2 className="pn-card-titulo">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z" />
            <path d="M9 3v15M15 6v15" />
          </svg>
          Alertas georreferenciadas en el manglar
        </h2>
        {ultimo && (
          <button type="button" key={nuevoAhora ? ultimo.id : 'fijo'} className={`pn-aviso${nuevoAhora ? ' pn-aviso-nuevo' : ''}`} role={nuevoAhora ? 'alert' : undefined} onClick={() => onSeleccionar(ultimo.id)}>
            <Warning size={16} weight="bold" aria-hidden="true" />
            Nuevo reporte: {ultimo.categoria_nombre} — prioridad {ETIQUETA_PRIORIDAD[ultimo.prioridad].toLowerCase()}
          </button>
        )}
      </header>
      <div className="pn-mapa-caja">
        <MapaBase>
          <AjusteInicial reportes={reportes} />
          <MarcadoresMapa reportes={reportes} resaltados={resaltados} seleccionado={seleccionado} onSeleccionar={onSeleccionar} />
        </MapaBase>
        <Leyenda />
      </div>
    </section>
  )
}
