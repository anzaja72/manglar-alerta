import { useEffect } from 'react'
import { Circle, Marker, useMap } from 'react-leaflet'
import MapaBase from '../MapaBase'
import { dentroDelAtlantico, MENSAJE_FUERA_DEL_ATLANTICO, textoPrecision } from '../../lib/reportes/geo'
import type { EstadoGps, LecturaGps } from '../../lib/reportes/useGps'

interface Props {
  estado: EstadoGps
  lectura: LecturaGps | null
  onReintentar: () => void
}

function Recentrar({ centro }: { centro: [number, number] }) {
  const map = useMap()
  const [lat, lon] = centro
  useEffect(() => {
    map.setView([lat, lon], 16)
  }, [map, lat, lon])
  return null
}

function formatoCoord(n: number): string {
  return n.toLocaleString('es-CO', { minimumFractionDigits: 4, maximumFractionDigits: 4 }).replace('-', '−')
}

function formatoHora(ms: number): string {
  return new Date(ms).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })
}

function AvisoPermiso({ estado, onReintentar }: { estado: EstadoGps; onReintentar: () => void }) {
  const sinGps = estado === 'no_soportado'
  return (
    <div className="rep-gps" role="alert">
      <p>
        <strong>{sinGps ? 'Este dispositivo no permite usar el GPS.' : 'Necesitamos tu ubicación para enviar el reporte.'}</strong>
      </p>
      {sinGps ? (
        <p>Abre esta página desde un celular con GPS para poder reportar.</p>
      ) : (
        <>
          <p>
            <strong>Android (Chrome):</strong> toca el candado junto a la dirección, Permisos, Ubicación, Permitir.
          </p>
          <p>
            <strong>iPhone (Safari):</strong> Ajustes, Privacidad, Localización, Safari, Al usar la app. Activa también «Localización precisa».
          </p>
          <button type="button" className="rep-boton rep-boton-secundario" onClick={onReintentar}>
            Intentar de nuevo
          </button>
        </>
      )}
    </div>
  )
}

/** Recuadro de solo lectura con la ubicación y la hora tomadas automáticamente del dispositivo. */
export default function UbicacionAuto({ estado, lectura, onReintentar }: Props) {
  if (estado === 'denegado' || estado === 'no_disponible' || estado === 'no_soportado') {
    return <AvisoPermiso estado={estado} onReintentar={onReintentar} />
  }
  if (!lectura) {
    return (
      <div className="rep-gps" role="status" aria-live="polite">
        <p>Buscando tu ubicación… Puede tardar unos segundos.</p>
      </div>
    )
  }
  const centro: [number, number] = [lectura.lat, lectura.lon]
  const dentro = dentroDelAtlantico(lectura.lat, lectura.lon)
  return (
    <div className="rep-gps" data-testid="ubicacion-auto">
      <p>
        <strong>Ubicación automática</strong>
      </p>
      <p>Tomamos la ubicación y la hora de tu celular automáticamente.</p>
      <div className="rep-mapa" aria-hidden="true">
        <MapaBase centro={centro} zoom={16} soloLectura>
          <Recentrar centro={centro} />
          <Circle center={centro} radius={lectura.precision} />
          <Marker position={centro} interactive={false} />
        </MapaBase>
      </div>
      <p>
        Precisión: <strong>{textoPrecision(lectura.precision)}</strong>
      </p>
      <p data-testid="coordenadas">
        {formatoCoord(lectura.lat)}, {formatoCoord(lectura.lon)}
      </p>
      <p>{formatoHora(lectura.timestamp)}</p>
      {!dentro && (
        <p role="alert" className="rep-error">
          {MENSAJE_FUERA_DEL_ATLANTICO}
        </p>
      )}
    </div>
  )
}
