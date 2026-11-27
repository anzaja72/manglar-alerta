import { useEffect, useRef } from 'react'
import type { ReportePanel } from '../../lib/contrato'
import { ACCIONES_SUGERIDAS } from '../../lib/contrato'
import { fechaHora } from '../../lib/panel/formato'
import { IconoCategoria, InsigniaDemo, PildoraEstado, PildoraPrioridad } from './Insignias'

interface Comun {
  reportes: ReportePanel[]
  total: number
  cargando: boolean
  resaltados: ReadonlySet<string>
  seleccionado: string | null
  onSeleccionar: (id: string) => void
}

function Vacio({ cargando, total }: { cargando: boolean; total: number }) {
  if (cargando) return <p className="pn-vacio">Cargando reportes…</p>
  return <p className="pn-vacio">{total === 0 ? 'Aún no hay reportes.' : 'Ningún reporte coincide con los filtros.'}</p>
}

/** Sube a la vista el primer reporte nuevo de la lista. */
function useScrollANuevo(reportes: ReportePanel[], resaltados: ReadonlySet<string>) {
  const primero = reportes.find((r) => resaltados.has(r.id))?.id
  const refs = useRef(new Map<string, HTMLElement>())
  useEffect(() => {
    if (primero) refs.current.get(primero)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [primero])
  return (id: string) => (el: HTMLElement | null) => {
    if (el) refs.current.set(id, el)
    else refs.current.delete(id)
  }
}

/** Cuadrícula de tarjetas («Reportes recientes», «Alertas prioritarias»). */
export function TarjetasReportes({ reportes, total, cargando, resaltados, seleccionado, onSeleccionar, detalle }: Comun & { detalle?: boolean }) {
  const registrar = useScrollANuevo(reportes, resaltados)
  if (reportes.length === 0) return <Vacio cargando={cargando} total={total} />
  return (
    <ul className="pn-tarjetas">
      {reportes.map((r) => (
        <li key={r.id} ref={registrar(r.id)}>
          <button
            type="button"
            className={`pn-tarjeta-rep${r.prioridad === 'alta' && r.estado === 'recibido' ? ' pn-tarjeta-urgente' : ''}${r.id === seleccionado ? ' pn-tarjeta-activa' : ''}${resaltados.has(r.id) ? ' pn-nuevo' : ''}`}
            onClick={() => onSeleccionar(r.id)}
            aria-current={r.id === seleccionado}
          >
            <IconoCategoria codigo={r.categoria} />
            <span className="pn-tarjeta-texto">
              <strong>{r.categoria_nombre}</strong>
              <span className="pn-fecha">
                {fechaHora(r.creado_en)}
                {r.grupo_codigo && <> · {r.grupo_codigo}</>}
              </span>
              <span className="pn-pildoras">
                <PildoraPrioridad nivel={r.prioridad} />
                <PildoraEstado estado={r.estado} />
                {r.es_demo && <InsigniaDemo />}
              </span>
              {detalle && (
                <span className="pn-tarjeta-accion">
                  {Math.round(r.criticidad_puntaje)}/100 · {ACCIONES_SUGERIDAS[r.accion_sugerida] ?? r.accion_sugerida}
                </span>
              )}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/** Tabla completa («Reportes ciudadanos», «Validación en campo»). */
export function TablaReportes({ reportes, total, cargando, resaltados, seleccionado, onSeleccionar, conDecision, onDecidir }: Comun & { conDecision?: boolean; onDecidir?: (id: string) => void }) {
  const registrar = useScrollANuevo(reportes, resaltados)
  if (reportes.length === 0) return <Vacio cargando={cargando} total={total} />
  return (
    <div className="pn-tabla-caja">
      <table className="pn-tabla">
        <thead>
          <tr>
            <th>Reporte</th>
            <th>Fecha y hora</th>
            <th>Grupo</th>
            <th>Prioridad</th>
            <th>Estado</th>
            <th>Acción sugerida</th>
            {conDecision && <th />}
          </tr>
        </thead>
        <tbody>
          {reportes.map((r) => (
            <tr
              key={r.id}
              ref={registrar(r.id)}
              className={`${r.id === seleccionado ? 'pn-fila-activa' : ''}${resaltados.has(r.id) ? ' pn-nuevo' : ''}`}
              onClick={() => onSeleccionar(r.id)}
            >
              <td>
                <button type="button" className="pn-celda-rep" onClick={() => onSeleccionar(r.id)}>
                  <IconoCategoria codigo={r.categoria} />
                  <strong>{r.categoria_nombre}</strong>
                  {r.es_demo && <InsigniaDemo />}
                </button>
              </td>
              <td className="pn-fecha">{fechaHora(r.creado_en)}</td>
              <td>{r.grupo_codigo ?? '—'}</td>
              <td>
                <span className="pn-pildoras">
                  <PildoraPrioridad nivel={r.prioridad} />
                  <span className="pn-puntaje">{Math.round(r.criticidad_puntaje)}/100</span>
                </span>
              </td>
              <td>
                <PildoraEstado estado={r.estado} />
              </td>
              <td>{ACCIONES_SUGERIDAS[r.accion_sugerida] ?? r.accion_sugerida}</td>
              {conDecision && (
                <td>
                  <button
                    type="button"
                    className="pn-btn-primario pn-btn-chico"
                    onClick={(e) => {
                      e.stopPropagation()
                      onDecidir?.(r.id)
                    }}
                  >
                    Decidir
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
