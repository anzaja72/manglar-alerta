import { MapPin } from '@phosphor-icons/react'
import { useSearchParams } from 'react-router-dom'
import { nombrePunto } from '../../lib/reportes/puntos'

/** "Estás en: …" cuando la URL trae un punto de acceso conocido; si no, no muestra nada. */
export default function AvisoPunto() {
  const [params] = useSearchParams()
  const nombre = nombrePunto(params.get('punto'))
  if (!nombre) return null
  return (
    <p className="rep-punto">
      <span className="rep-icono-circulo rep-tono-verde" aria-hidden="true">
        <MapPin size={24} weight="duotone" aria-hidden="true" />
      </span>
      <span>
        Estás en: <strong>{nombre}</strong>
      </span>
    </p>
  )
}
