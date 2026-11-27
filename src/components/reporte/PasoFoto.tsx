import { useId, useState, type ChangeEvent } from 'react'
import { procesarFoto } from '../../lib/reportes/imagen'
import type { FotoProcesada } from '../../lib/reportes/tipos'

interface Props {
  foto: FotoProcesada | null
  onFoto: (f: FotoProcesada | null) => void
}

export default function PasoFoto({ foto, onFoto }: Props) {
  const idInput = useId()
  const [procesando, setProcesando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function alElegir(e: ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0]
    e.target.value = ''
    if (!archivo) return
    setError(null)
    setProcesando(true)
    try {
      onFoto(await procesarFoto(archivo))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo preparar la foto.')
    } finally {
      setProcesando(false)
    }
  }

  return (
    <div className="rep-bloque">
      <p>La foto ayuda mucho a la CRA a confirmar lo que viste. Es opcional, pero te la recomendamos.</p>
      <input
        id={idInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="rep-oculto"
        onChange={(e) => void alElegir(e)}
        disabled={procesando}
      />
      <label htmlFor={idInput} className="rep-boton rep-boton-primario" aria-disabled={procesando}>
        {procesando ? 'Preparando la foto…' : foto ? 'Tomar otra foto' : 'Tomar foto'}
      </label>
      {error && (
        <p role="alert" className="rep-error">
          {error}
        </p>
      )}
      {foto && (
        <figure className="rep-miniatura">
          <img src={foto.vistaPrevia} alt="Foto que vas a enviar" />
          <figcaption>
            Foto lista. Quitamos los datos ocultos de la imagen para cuidar tu privacidad.
          </figcaption>
          <button type="button" className="rep-boton rep-boton-secundario" onClick={() => onFoto(null)}>
            Quitar foto
          </button>
        </figure>
      )}
    </div>
  )
}
