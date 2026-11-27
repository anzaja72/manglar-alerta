import { useState } from 'react'
import { RPC, type EstadoDecision, type ReportePanel } from '../../lib/contrato'
import { supabase } from '../../lib/supabase'
import { mensajeError } from '../../lib/panel/formato'

const ACCIONES: { estado: EstadoDecision; etiqueta: string; clase: string }[] = [
  { estado: 'en_revision', etiqueta: 'Marcar en revisión', clase: '' },
  { estado: 'validado', etiqueta: 'Validar', clase: 'pn-ok' },
  { estado: 'no_confirmado', etiqueta: 'No confirmado', clase: 'pn-peligro' },
]

export function Decision({ reporte, onDecidido }: { reporte: ReportePanel; onDecidido: () => Promise<void> }) {
  const [nota, setNota] = useState('')
  const [enviando, setEnviando] = useState<EstadoDecision | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function decidir(estado: EstadoDecision) {
    setEnviando(estado)
    setError(null)
    const { error: fallo } = await supabase.rpc(RPC.decidir, {
      p_id: reporte.id,
      p_estado: estado,
      p_nota: nota.trim() || null,
    })
    if (fallo) setError(`No se pudo guardar la decisión: ${mensajeError(fallo)}`)
    else {
      setNota('')
      await onDecidido()
    }
    setEnviando(null)
  }

  return (
    <section className="pn-bloque">
      <h3>Decisión del técnico</h3>
      <label>
        Respuesta para el ciudadano (la verá con su código; máx. 500 caracteres)
        <textarea maxLength={500} rows={3} value={nota} onChange={(e) => setNota(e.target.value)} />
      </label>
      <div className="pn-fila">
        {ACCIONES.map((a) => (
          <button
            key={a.estado}
            type="button"
            className={`pn-boton ${a.clase}`}
            disabled={enviando !== null || reporte.estado === a.estado}
            onClick={() => void decidir(a.estado)}
          >
            {enviando === a.estado ? 'Guardando…' : a.etiqueta}
          </button>
        ))}
      </div>
      {error && (
        <p className="pn-error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
