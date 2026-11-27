import { Link } from 'react-router-dom'
import { CATEGORIAS, type EstadoReporte } from '../../lib/contrato'
import { formatearFecha } from '../../lib/reportes/formato'
import { agruparCodigo, leerMisReportes } from '../../lib/reportes/identidad'

const ESTADOS: Record<EstadoReporte, string> = {
  recibido: 'Recibido',
  en_revision: 'En revisión',
  validado: 'Validado',
  no_confirmado: 'No se pudo confirmar',
}

interface Fila {
  id: string
  codigo: string | null
  categoria: string
  creado: string
  estado: EstadoReporte | null
}

const nombreCategoria = (c: string) => CATEGORIAS.find((x) => x.codigo === c)?.nombre ?? c

export default function ListaMisReportes({ version = 0 }: { version?: number }) {
  // `version` fuerza releer localStorage cuando cambia.
  void version
  const filas: Fila[] = leerMisReportes()
    .map((l) => ({ id: l.id, codigo: l.codigo, categoria: nombreCategoria(l.categoria), creado: l.creado, estado: null }))
    .sort((a, b) => b.creado.localeCompare(a.creado))

  if (filas.length === 0) return null

  return (
    <section className="rep-bloque" aria-labelledby="mis-reportes">
      <h2 id="mis-reportes" className="rep-subtitulo">
        Mis reportes
      </h2>
      {filas.length > 0 && (
        <ul className="rep-lista">
          {filas.map((r) => {
            const contenido = (
              <>
                {r.codigo ? <span className="rep-codigo-chico">{agruparCodigo(r.codigo)}</span> : null}
                <span>{r.categoria}</span>
                {r.estado && <span className="rep-etiqueta rep-etiqueta-espera">{ESTADOS[r.estado]}</span>}
                <span className="rep-ayuda">{formatearFecha(r.creado)}</span>
              </>
            )
            return (
              <li key={r.id} className="rep-lista-item">
                {r.codigo ? (
                  <Link to={`/seguimiento/${r.codigo}`} className="rep-enlace-fila">
                    {contenido}
                  </Link>
                ) : (
                  <div className="rep-enlace-fila">{contenido}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
