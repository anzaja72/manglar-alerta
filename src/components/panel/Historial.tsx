import { useEffect, useState } from 'react'
import { RPC, type EntradaHistorial } from '../../lib/contrato'
import { supabase } from '../../lib/supabase'
import { ETIQUETA_ESTADO, formatearFecha } from '../../lib/panel/formato'

export function Historial({ id, version }: { id: string; version: string }) {
  const [entradas, setEntradas] = useState<EntradaHistorial[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let vigente = true
    void supabase.rpc(RPC.historial, { p_id: id }).then(({ data, error: fallo }) => {
      if (!vigente) return
      if (fallo) setError(fallo.message)
      else {
        setError(null)
        setEntradas((data ?? []) as EntradaHistorial[])
      }
    })
    return () => {
      vigente = false
    }
  }, [id, version])

  return (
    <section className="pn-bloque">
      <h3>Historial</h3>
      {error && <p className="pn-error">No se pudo cargar el historial: {error}</p>}
      {!error && entradas === null && <p className="pn-suave">Cargando…</p>}
      {entradas && entradas.length === 0 && <p className="pn-suave">Sin movimientos todavía.</p>}
      {entradas && entradas.length > 0 && (
        <ol className="pn-historial">
          {entradas.map((h) => (
            <li key={`${h.creado_en}-${h.estado_nuevo}`}>
              <strong>
                {h.estado_anterior ? `${ETIQUETA_ESTADO[h.estado_anterior]} → ` : ''}
                {ETIQUETA_ESTADO[h.estado_nuevo]}
              </strong>
              <span className="pn-suave">
                {formatearFecha(h.creado_en)}
                {h.actor_email ? ` · ${h.actor_email}` : ''}
              </span>
              {h.nota && <em>{h.nota}</em>}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
