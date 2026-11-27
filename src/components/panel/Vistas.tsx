import { useMemo } from 'react'
import { Stack } from '@phosphor-icons/react'
import MapaBase from '../MapaBase'
import type { ReportePanel } from '../../lib/contrato'
import { fechaHora } from '../../lib/panel/formato'
import { InsigniaDemo } from './Insignias'

interface FilaGrupo {
  grupo: string
  reportes: number
  validados: number
  ultimo: string
  demo: boolean
  soloDemo: boolean
}

/** Agrega los reportes del panel por código de grupo (incluye los de demostración, marcados). */
function agruparPorGrupo(reportes: ReportePanel[]): FilaGrupo[] {
  const mapa = new Map<string, FilaGrupo>()
  for (const r of reportes) {
    if (!r.grupo_codigo) continue
    const fila = mapa.get(r.grupo_codigo) ?? { grupo: r.grupo_codigo, reportes: 0, validados: 0, ultimo: r.creado_en, demo: false, soloDemo: true }
    fila.reportes += 1
    if (r.estado === 'validado') fila.validados += 1
    if (r.creado_en > fila.ultimo) fila.ultimo = r.creado_en
    if (r.es_demo) fila.demo = true
    else fila.soloDemo = false
    mapa.set(r.grupo_codigo, fila)
  }
  return [...mapa.values()].sort((a, b) => b.reportes - a.reportes || b.ultimo.localeCompare(a.ultimo))
}

/** «Colegios y grupos»: tabla agregada por código de grupo. */
export function VistaGrupos({ reportes, onGrupo }: { reportes: ReportePanel[]; onGrupo: (codigo: string) => void }) {
  const filas = useMemo(() => agruparPorGrupo(reportes), [reportes])
  const sinGrupo = reportes.filter((r) => !r.grupo_codigo).length
  return (
    <section className="pn-card">
      <h2 className="pn-card-titulo">Participación por grupo</h2>
      {filas.length === 0 ? (
        <p className="pn-vacio">Aún no hay reportes con código de grupo.</p>
      ) : (
        <div className="pn-tabla-caja">
          <table className="pn-tabla">
            <thead>
              <tr>
                <th>Grupo</th>
                <th className="pn-num">Reportes</th>
                <th className="pn-num">Validados</th>
                <th>Último reporte</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.grupo} onClick={() => onGrupo(f.grupo)} className="pn-fila-click">
                  <td>
                    <button type="button" className="pn-celda-rep" onClick={() => onGrupo(f.grupo)}>
                      <strong>{f.grupo}</strong>
                    </button>
                  </td>
                  <td className="pn-num">{f.reportes}</td>
                  <td className="pn-num">{f.validados}</td>
                  <td className="pn-fecha">{fechaHora(f.ultimo)}</td>
                  <td>{f.demo && (f.soloDemo ? <InsigniaDemo /> : <span className="pn-suave">Incluye reportes DEMO</span>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="pn-suave pn-nota-pie">
        Se cuentan todos los reportes del panel, incluidos los de demostración (marcados). {sinGrupo > 0 && `${sinGrupo} reportes no tienen código de grupo.`}
      </p>
    </section>
  )
}

/** «Capas INVEMAR»: mapa grande con la capa de manglar y su fuente. */
export function VistaCapas() {
  return (
    <div className="pn-capas">
      <section className="pn-card pn-card-mapa pn-card-mapa-grande" aria-label="Mapa de la capa de manglar">
        <div className="pn-mapa-caja">
          <MapaBase />
        </div>
      </section>
      <aside className="pn-card pn-capas-nota">
        <h2 className="pn-card-titulo">
          <Stack size={18} weight="duotone" aria-hidden="true" /> Capas de referencia
        </h2>
        <h3 className="pn-subtitulo">Manglar INVEMAR 2020</h3>
        <p>Fuente: INVEMAR – MinAmbiente 2020. 145 polígonos, 536,5 ha.</p>
        <p className="pn-suave">Cada reporte se cruza con esta capa para saber si cae dentro del manglar o a qué distancia del borde está.</p>
        <h3 className="pn-subtitulo">Zonificación de conservación</h3>
        <p className="pn-pendiente">Pendiente de carga por la CRA</p>
        <p className="pn-suave">Mientras tanto, la prioridad se calcula con el respaldo de INVEMAR.</p>
      </aside>
    </div>
  )
}
