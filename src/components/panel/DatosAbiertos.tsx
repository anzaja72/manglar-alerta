import { useState } from 'react'
import type { FeatureCollection } from 'geojson'
import { RPC } from '../../lib/contrato'
import { supabase } from '../../lib/supabase'
import { BOM, descargarArchivo, fechaHoy, geojsonACsv, urlQgis } from '../../lib/panel/exportar'
import { mensajeError } from '../../lib/panel/formato'
import { useCopiar } from '../../lib/panel/copiar'

/** Página «Datos abiertos»: descarga de observaciones validadas y URL para QGIS. */
export function DatosAbiertos() {
  const copiar = useCopiar()
  const [ocupado, setOcupado] = useState<'geojson' | 'csv' | null>(null)
  const [mensaje, setMensaje] = useState<{ texto: string; error: boolean } | null>(null)
  const [copiado, setCopiado] = useState(false)
  const url = urlQgis()

  async function descargar(tipo: 'geojson' | 'csv') {
    setOcupado(tipo)
    setMensaje(null)
    const { data, error } = await supabase.rpc(RPC.geojson)
    if (error) setMensaje({ texto: `No se pudo obtener los datos: ${mensajeError(error)}`, error: true })
    else {
      const coleccion = data as FeatureCollection
      const base = `observaciones_validadas_${fechaHoy()}`
      if (tipo === 'geojson') descargarArchivo(`${base}.geojson`, JSON.stringify(coleccion, null, 2), 'application/geo+json')
      else descargarArchivo(`${base}.csv`, BOM + geojsonACsv(coleccion), 'text/csv;charset=utf-8')
      setMensaje({ texto: `Descarga lista: ${coleccion.features.length} observaciones validadas.`, error: false })
    }
    setOcupado(null)
  }

  return (
    <section className="pn-card pn-pagina-datos">
      <h2 className="pn-card-titulo">Observaciones validadas</h2>
      <p className="pn-suave">Solo observaciones validadas. Sin notas, fotos ni datos del dispositivo.</p>
      <p className="pn-suave">Los reportes de demostración no se incluyen en la exportación.</p>
      <div className="pn-fila">
        <button type="button" className="pn-btn-primario" disabled={ocupado !== null} onClick={() => void descargar('geojson')}>
          {ocupado === 'geojson' ? 'Descargando…' : 'Descargar GeoJSON'}
        </button>
        <button type="button" className="pn-btn-primario" disabled={ocupado !== null} onClick={() => void descargar('csv')}>
          {ocupado === 'csv' ? 'Descargando…' : 'Descargar CSV'}
        </button>
      </div>
      {mensaje && (
        <p className={mensaje.error ? 'pn-error' : 'pn-verif-ok'} role={mensaje.error ? 'alert' : 'status'}>
          {mensaje.texto}
        </p>
      )}
      <h3 className="pn-subtitulo">URL para QGIS</h3>
      <div className="pn-fila">
        <input className="pn-url" readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-label="URL para QGIS" />
        <button
          type="button"
          className="pn-btn"
          onClick={() =>
            void copiar(url).then((ok) => {
              setCopiado(ok)
              window.setTimeout(() => setCopiado(false), 1500)
            })
          }
        >
          {copiado ? 'Copiada' : 'Copiar'}
        </button>
      </div>
      <p className="pn-suave">QGIS → Capa → Añadir capa vectorial → Protocolo HTTP</p>
    </section>
  )
}
