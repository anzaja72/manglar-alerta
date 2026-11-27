import { useId, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { CODIGO_REGEX } from '../../lib/contrato'
import { normalizarCodigo } from '../../lib/reportes/identidad'

export default function BuscadorCodigo({ inicial = '' }: { inicial?: string }) {
  const id = useId()
  const navegar = useNavigate()
  const [texto, setTexto] = useState(inicial)
  const [error, setError] = useState<string | null>(null)

  function enviar(e: FormEvent) {
    e.preventDefault()
    const codigo = normalizarCodigo(texto)
    if (!CODIGO_REGEX.test(codigo)) {
      setError('El código tiene 10 letras y números, por ejemplo K7M2P-9XQ4R. No lleva O, I, 0 ni 1.')
      return
    }
    setError(null)
    navegar(`/seguimiento/${codigo}`)
  }

  return (
    <form onSubmit={enviar} className="rep-campo" noValidate>
      <label htmlFor={id}>Escribe tu código de seguimiento</label>
      <div className="rep-fila-form">
        <input
          id={id}
          type="text"
          value={texto}
          onChange={(e) => setTexto(e.target.value.toUpperCase())}
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={error !== null}
        />
        <button type="submit" className="rep-boton rep-boton-primario">
          Ver estado
        </button>
      </div>
      {error && (
        <p role="alert" className="rep-error">
          {error}
        </p>
      )}
    </form>
  )
}
