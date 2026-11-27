import '../lib/leafletIcons'
import 'leaflet/dist/leaflet.css'
import { useEffect, useState, type ReactNode } from 'react'
import { GeoJSON, LayerGroup, LayersControl, MapContainer, TileLayer, useMap } from 'react-leaflet'
import type { Feature, FeatureCollection, Geometry } from 'geojson'
import type { Layer, PathOptions } from 'leaflet'
import { BASEMAPS } from '../lib/basemaps'

interface PropiedadesManglar {
  AREA_HA: number
  FECHA_IMAG: string
  INCERTIDUM: string
}

const MANGLAR_URL = '/data/manglares_atlantico_invemar_2020.geojson'
const CENTRO: [number, number] = [10.85, -74.95]
const ESTILO_MANGLAR: PathOptions = { color: '#15803d', weight: 1, fillColor: '#22c55e', fillOpacity: 0.45 }

function crearPopup(propiedades: PropiedadesManglar): HTMLElement {
  const contenedor = document.createElement('div')
  const lineas = [
    ['Manglar', ''],
    ['Área', `${propiedades.AREA_HA.toFixed(2)} ha`],
    ['Fecha de imagen', propiedades.FECHA_IMAG],
    ['Incertidumbre', propiedades.INCERTIDUM],
    ['Fuente', 'INVEMAR – MinAmbiente'],
  ]
  for (const [etiqueta, valor] of lineas) {
    const linea = document.createElement('div')
    if (valor) {
      const negrita = document.createElement('strong')
      negrita.textContent = `${etiqueta}: `
      linea.append(negrita, valor)
    } else {
      linea.className = 'popup-titulo'
      linea.textContent = etiqueta
    }
    contenedor.append(linea)
  }
  return contenedor
}

function alCadaManglar(feature: Feature<Geometry, PropiedadesManglar>, capa: Layer) {
  capa.bindPopup(crearPopup(feature.properties))
}

type Manglar = FeatureCollection<Geometry, PropiedadesManglar>

function useManglar() {
  const [datos, setDatos] = useState<Manglar | null>(null)
  const [fallo, setFallo] = useState(false)

  useEffect(() => {
    const controlador = new AbortController()
    fetch(MANGLAR_URL, { signal: controlador.signal })
      .then((r) => (r.ok ? (r.json() as Promise<Manglar>) : Promise.reject(new Error(String(r.status)))))
      .then(setDatos)
      .catch(() => {
        if (!controlador.signal.aborted) setFallo(true)
      })
    return () => controlador.abort()
  }, [])

  return { datos, fallo }
}

/** Mantiene el tamaño de Leaflet sincronizado con su contenedor (si no, los clics se convierten mal). */
function AjustarTamano() {
  const map = useMap()
  useEffect(() => {
    const ajustar = () => map.invalidateSize()
    const frame = requestAnimationFrame(ajustar)
    const tardio = window.setTimeout(ajustar, 300)
    const observador = new ResizeObserver(ajustar)
    observador.observe(map.getContainer())
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(tardio)
      observador.disconnect()
    }
  }, [map])
  return null
}

interface Props {
  children?: ReactNode
  centro?: [number, number]
  zoom?: number
  /** Mapa fijo, sin arrastre ni zoom ni clics del usuario. */
  soloLectura?: boolean
}

export default function MapaBase({ children, centro = CENTRO, zoom = 10, soloLectura = false }: Props) {
  const { datos, fallo } = useManglar()

  return (
    <div className="mapa-contenedor">
      <MapContainer
        center={centro}
        zoom={zoom}
        className="mapa"
        {...(soloLectura && {
          dragging: false,
          touchZoom: false,
          scrollWheelZoom: false,
          doubleClickZoom: false,
          boxZoom: false,
          keyboard: false,
          zoomControl: false,
        })}
      >
        <AjustarTamano />
        <LayersControl position="topright">
          {BASEMAPS.map((b, i) => (
            <LayersControl.BaseLayer key={b.id} name={b.nombre} checked={i === 0}>
              <TileLayer
                url={b.url}
                attribution={b.attribution}
                subdomains={b.subdomains}
                maxZoom={b.maxZoom}
                maxNativeZoom={b.maxNativeZoom}
              />
            </LayersControl.BaseLayer>
          ))}
          <LayersControl.Overlay checked name="Manglar INVEMAR 2020">
            <LayerGroup attribution="Manglar: INVEMAR – MinAmbiente (2020)">
              {datos && <GeoJSON data={datos} style={ESTILO_MANGLAR} onEachFeature={alCadaManglar} />}
            </LayerGroup>
          </LayersControl.Overlay>
        </LayersControl>
        {children}
      </MapContainer>
      {fallo && (
        <p className="aviso-mapa" role="alert">
          No se pudo cargar la capa de manglar.
        </p>
      )}
    </div>
  )
}
