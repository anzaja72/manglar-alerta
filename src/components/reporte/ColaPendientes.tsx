import { CATEGORIAS } from '../../lib/contrato'
import { agruparCodigo } from '../../lib/reportes/identidad'
import type { EstadoCola } from '../../lib/reportes/useCola'

const nombreCategoria = (codigo: string) => CATEGORIAS.find((c) => c.codigo === codigo)?.nombre ?? codigo

interface Props {
  cola: EstadoCola
  /** Con detalle muestra cada reporte; sin él, solo el contador. */
  detalle?: boolean
}

export default function ColaPendientes({ cola, detalle = false }: Props) {
  const { pendientes, rechazadas, enviando } = cola
  if (pendientes.length === 0 && rechazadas.length === 0) return null

  return (
    <section className="rep-cola" aria-label="Reportes guardados en tu celular">
      {pendientes.length > 0 && (
        <div className="rep-cola-fila" role="status" aria-live="polite">
          <p>
            <strong>
              {pendientes.length === 1 ? '1 reporte pendiente de envío' : `${pendientes.length} reportes pendientes de envío`}
            </strong>
            <br />
            Están guardados en tu celular y se enviarán solos cuando tengas señal.
          </p>
          <button type="button" className="rep-boton rep-boton-secundario" onClick={() => void cola.reintentarAhora()} disabled={enviando}>
            {enviando ? 'Enviando…' : 'Reintentar ahora'}
          </button>
        </div>
      )}

      {detalle && (
        <ul className="rep-lista">
          {cola.entradas.map((e) => (
            <li key={e.id} className="rep-lista-item">
              <span className="rep-codigo-chico">{agruparCodigo(e.args.p_codigo)}</span>
              <span>{nombreCategoria(e.args.p_categoria)}</span>
              {e.estado === 'pendiente' ? (
                <span className="rep-etiqueta rep-etiqueta-espera">Esperando señal{e.ultimoError ? `. ${e.ultimoError}` : ''}</span>
              ) : (
                <>
                  <span className="rep-etiqueta rep-etiqueta-error">No se pudo enviar: {e.ultimoError}</span>
                  <button type="button" className="rep-boton rep-boton-secundario" onClick={() => void cola.descartar(e.id)}>
                    Descartar
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      {!detalle && rechazadas.length > 0 && (
        <p role="alert" className="rep-error">
          {rechazadas.length === 1 ? 'Un reporte no fue aceptado por el servidor.' : `${rechazadas.length} reportes no fueron aceptados por el servidor.`}{' '}
          Míralos en «Mis reportes».
        </p>
      )}
    </section>
  )
}
