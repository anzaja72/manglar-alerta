import { useId } from 'react'
import { NOTA_MAX, normalizarGrupo } from '../../lib/reportes/crear'

interface Props {
  nota: string
  grupo: string
  onNota: (v: string) => void
  onGrupo: (v: string) => void
}

export default function PasoNota({ nota, grupo, onNota, onGrupo }: Props) {
  const idNota = useId()
  const idGrupo = useId()
  const idAyuda = useId()
  const grupoInvalido = normalizarGrupo(grupo) === undefined

  return (
    <div className="rep-bloque">
      <div className="rep-campo">
        <label htmlFor={idNota}>Cuéntanos qué viste (opcional)</label>
        <textarea
          id={idNota}
          rows={4}
          maxLength={NOTA_MAX}
          value={nota}
          onChange={(e) => onNota(e.target.value)}
          placeholder="Por ejemplo: cortaron varios árboles cerca del caño."
        />
        <p className="rep-contador" aria-live="polite">
          {nota.length} de {NOTA_MAX} caracteres
        </p>
      </div>

      <div className="rep-campo">
        <label htmlFor={idGrupo}>Código de colegio o grupo (opcional)</label>
        <input
          id={idGrupo}
          type="text"
          value={grupo}
          onChange={(e) => onGrupo(e.target.value.toUpperCase())}
          autoCapitalize="characters"
          autoComplete="off"
          maxLength={20}
          aria-invalid={grupoInvalido}
          aria-describedby={idAyuda}
        />
        <p id={idAyuda} className={grupoInvalido ? 'rep-error' : 'rep-ayuda'} role={grupoInvalido ? 'alert' : undefined}>
          {grupoInvalido
            ? `Usa de 3 a 20 letras, números o guiones, sin espacios. Ejemplo: COLEGIO-7A.`
            : 'Si vienes con tu colegio o grupo, escribe el código que te dieron.'}
        </p>
      </div>
    </div>
  )
}
