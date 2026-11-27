import { useEffect, useState } from 'react'
import { BUCKET_FOTOS, type ReportePanel } from '../../lib/contrato'
import { supabase } from '../../lib/supabase'
import { sha256Hex } from '../../lib/panel/exportar'
import { abreviarHuella, mensajeError } from '../../lib/panel/formato'
import { useCopiar } from '../../lib/panel/copiar'

export function Foto({ path }: { path: string | null }) {
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!path) return
    let vigente = true
    void supabase.storage
      .from(BUCKET_FOTOS)
      .createSignedUrl(path, 300)
      .then(({ data, error: fallo }) => {
        if (!vigente) return
        if (fallo || !data) setError(true)
        else setUrl(data.signedUrl)
      })
    return () => {
      vigente = false
    }
  }, [path])

  if (!path) return <p className="pn-vacio">Este reporte no tiene foto.</p>
  if (error) return <p className="pn-error">No se pudo cargar la foto.</p>
  if (!url) return <div className="pn-foto pn-foto-carga">Cargando foto…</div>
  return <img className="pn-foto" src={url} alt="Foto enviada por la persona" />
}

type Integridad = { tipo: 'idle' } | { tipo: 'verificando' } | { tipo: 'ok' } | { tipo: 'mal'; calculado: string } | { tipo: 'error'; mensaje: string }

export function Huella({ reporte }: { reporte: ReportePanel }) {
  const copiar = useCopiar()
  const [copiado, setCopiado] = useState(false)
  const [integridad, setIntegridad] = useState<Integridad>({ tipo: 'idle' })
  const hash = reporte.foto_sha256

  async function verificar() {
    if (!reporte.foto_path || !hash) return
    setIntegridad({ tipo: 'verificando' })
    try {
      const { data, error } = await supabase.storage.from(BUCKET_FOTOS).createSignedUrl(reporte.foto_path, 300)
      if (error || !data) throw error ?? new Error('Sin URL firmada')
      const respuesta = await fetch(data.signedUrl)
      if (!respuesta.ok) throw new Error(`Descarga fallida (${respuesta.status})`)
      const calculado = await sha256Hex(await respuesta.arrayBuffer())
      setIntegridad(calculado === hash.toLowerCase() ? { tipo: 'ok' } : { tipo: 'mal', calculado })
    } catch (e) {
      setIntegridad({ tipo: 'error', mensaje: mensajeError(e) })
    }
  }

  if (!hash) return <p className="pn-suave">Sin huella SHA-256 registrada.</p>
  return (
    <div className="pn-huella">
      <div className="pn-fila">
        <code title={hash}>{abreviarHuella(hash)}</code>
        <button
          type="button"
          className="pn-boton pn-chico"
          onClick={() =>
            void copiar(hash).then((ok) => {
              setCopiado(ok)
              window.setTimeout(() => setCopiado(false), 1500)
            })
          }
        >
          {copiado ? 'Copiada' : 'Copiar'}
        </button>
        {reporte.foto_path && (
          <button type="button" className="pn-boton pn-chico" disabled={integridad.tipo === 'verificando'} onClick={() => void verificar()}>
            {integridad.tipo === 'verificando' ? 'Verificando…' : 'Verificar integridad'}
          </button>
        )}
      </div>
      {integridad.tipo === 'ok' && <p className="pn-verif-ok">✓ La foto coincide con la huella registrada</p>}
      {integridad.tipo === 'mal' && <p className="pn-error">✗ No coincide: la foto fue alterada o la huella es otra</p>}
      {integridad.tipo === 'error' && <p className="pn-error">No se pudo verificar: {integridad.mensaje}</p>}
    </div>
  )
}
