import type { ReportePanel } from '../../lib/contrato'
import type { Conexion } from '../../lib/panel/datos'
import { listaCategoriasCortas } from '../../lib/panel/formato'

interface Props {
  reportes: ReportePanel[]
  conexion: Conexion
  onTotal: () => void
  onNuevos: () => void
  onAlta: () => void
  onValidados: () => void
}

/** Las cuatro cifras de la cabecera del panel. */
export function Contadores({ reportes, conexion, onTotal, onNuevos, onAlta, onValidados }: Props) {
  const nuevos = reportes.filter((r) => r.estado === 'recibido').length
  const alta = reportes.filter((r) => r.prioridad === 'alta')
  const validados = reportes.filter((r) => r.estado === 'validado').length
  const vivo = conexion === 'vivo'

  return (
    <ul className="pn-cifras" aria-label="Resumen de reportes">
      <li className="pn-cifra">
        <p className="pn-cifra-rotulo">
          <i className="pn-punto pn-punto-azul" />
          Total de reportes
        </p>
        <strong className="pn-cifra-valor">{reportes.length}</strong>
        <p className="pn-cifra-sub">100% registrados en el Atlántico</p>
        <button type="button" className="pn-enlace" onClick={onTotal}>
          Ver ficha →
        </button>
      </li>
      <li className="pn-cifra">
        <p className="pn-cifra-rotulo">
          <i className="pn-punto pn-punto-amarillo" />
          Nuevos sin revisar
        </p>
        <strong className="pn-cifra-valor">{nuevos}</strong>
        <p className="pn-cifra-sub">Pendientes de atención inicial</p>
        <button type="button" className="pn-enlace" onClick={onNuevos}>
          Ver ficha →
        </button>
      </li>
      <li className="pn-cifra pn-cifra-alta">
        <p className="pn-cifra-rotulo">
          <i className="pn-punto pn-punto-rojo" />
          Alta prioridad
        </p>
        <strong className="pn-cifra-valor">{alta.length}</strong>
        <p className="pn-cifra-sub">{alta.length > 0 ? listaCategoriasCortas(alta.map((r) => r.categoria)) : 'Sin alertas de prioridad alta'}</p>
        <button type="button" className="pn-enlace" onClick={onAlta}>
          Ver ficha →
        </button>
      </li>
      <li className="pn-cifra pn-cifra-ok">
        <p className="pn-cifra-rotulo">
          <i className="pn-check" aria-hidden="true">✓</i>
          Validados
        </p>
        <strong className="pn-cifra-valor">{validados}</strong>
        <p className="pn-cifra-sub">Confirmados sobre polígonos INVEMAR</p>
        <button type="button" className="pn-enlace" onClick={onValidados}>
          Ver ficha →
        </button>
        <p className="pn-cifra-vivo">● {vivo ? 'En vivo' : 'Reconectando'}</p>
      </li>
    </ul>
  )
}
