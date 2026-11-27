import 'leaflet/dist/leaflet.css'
import { useEffect, useState } from 'react'
import { MapContainer, Pane, TileLayer, useMap } from 'react-leaflet'
import { WAYBACK_TILE_URL, useWaybackVersiones, type WaybackVersion } from '../lib/wayback'

export interface Punto {
  lat: number
  lon: number
}

interface Props {
  punto: Punto
  zoom?: number
}

const PANE_DESPUES = 'wayback-despues'
const ATRIBUCION = 'Esri World Imagery Wayback'

function urlTiles(release: string) {
  return WAYBACK_TILE_URL.replace('{release}', release)
}

function Cortina({ porcentaje }: { porcentaje: number }) {
  const map = useMap()

  useEffect(() => {
    const recortar = () => {
      const pane = map.getPane(PANE_DESPUES)
      if (!pane) return
      const { x: ancho, y: alto } = map.getSize()
      const corte = (ancho * porcentaje) / 100
      const arriba = map.containerPointToLayerPoint([corte, 0])
      const abajo = map.containerPointToLayerPoint([ancho, alto])
      pane.style.clipPath = `polygon(${arriba.x}px ${arriba.y}px, ${abajo.x}px ${arriba.y}px, ${abajo.x}px ${abajo.y}px, ${arriba.x}px ${abajo.y}px)`
    }
    recortar()
    map.on('move zoom resize', recortar)
    return () => {
      map.off('move zoom resize', recortar)
    }
  }, [map, porcentaje])

  return null
}

function SelectorFecha({
  id,
  etiqueta,
  valor,
  versiones,
  onChange,
}: {
  id: string
  etiqueta: string
  valor: string
  versiones: WaybackVersion[]
  onChange: (release: string) => void
}) {
  return (
    <label htmlFor={id} className="selector-fecha">
      {etiqueta}
      <select id={id} value={valor} onChange={(e) => onChange(e.target.value)}>
        {versiones.map((v) => (
          <option key={v.release} value={v.release}>
            {v.fecha}
          </option>
        ))}
      </select>
    </label>
  )
}

export default function WaybackComparador({ punto, zoom = 15 }: Props) {
  const versiones = useWaybackVersiones()
  const [antesElegido, setAntesElegido] = useState<string | null>(null)
  const [despuesElegido, setDespuesElegido] = useState<string | null>(null)
  const [porcentaje, setPorcentaje] = useState(50)

  const antes = versiones.find((v) => v.release === antesElegido) ?? versiones[0]
  const despues = versiones.find((v) => v.release === despuesElegido) ?? versiones[versiones.length - 1]

  return (
    <section className="comparador">
      <div className="comparador-controles">
        <SelectorFecha id="wb-antes" etiqueta="Antes" valor={antes.release} versiones={versiones} onChange={setAntesElegido} />
        <SelectorFecha id="wb-despues" etiqueta="Después" valor={despues.release} versiones={versiones} onChange={setDespuesElegido} />
      </div>
      <div className="mapa-contenedor">
        <MapContainer center={[punto.lat, punto.lon]} zoom={zoom} minZoom={8} maxZoom={18} className="mapa">
          <TileLayer url={urlTiles(antes.release)} attribution={ATRIBUCION} maxZoom={18} />
          <Pane name={PANE_DESPUES} style={{ zIndex: 250 }}>
            <TileLayer url={urlTiles(despues.release)} attribution={ATRIBUCION} maxZoom={18} />
          </Pane>
          <Cortina porcentaje={porcentaje} />
        </MapContainer>
        <span className="etiqueta-lado etiqueta-antes">Antes {antes.fecha}</span>
        <span className="etiqueta-lado etiqueta-despues">Después {despues.fecha}</span>
        <div className="cortina-linea" style={{ left: `${porcentaje}%` }} aria-hidden="true" />
        <input
          type="range"
          min={0}
          max={100}
          value={porcentaje}
          onChange={(e) => setPorcentaje(Number(e.target.value))}
          className="cortina-deslizador"
          aria-label="Deslizador de comparación antes y después"
        />
      </div>
    </section>
  )
}
