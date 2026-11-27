import { useEffect, useMemo, useRef } from 'react'
import { Circle, Marker, useMap } from 'react-leaflet'
import L from 'leaflet'
import type { ReportePanel } from '../../lib/contrato'
import { COLOR_PRIORIDAD, TEXTO_PRIORIDAD } from '../../lib/panel/formato'

function crearIcono(r: ReportePanel, resaltado: boolean, activo: boolean): L.DivIcon {
  const color = COLOR_PRIORIDAD[r.prioridad]
  const texto = TEXTO_PRIORIDAD[r.prioridad]
  const marca = r.estado === 'validado' ? '✓' : r.estado === 'no_confirmado' ? '×' : String(Math.round(r.criticidad_puntaje ?? 0))
  const clases = ['pn-marcador', `pn-m-${r.estado}`, resaltado ? 'pn-m-pulso' : '', activo ? 'pn-m-activo' : '', r.es_demo ? 'pn-m-demo' : ''].join(' ')
  return L.divIcon({
    className: 'pn-marcador-raiz',
    html: `<span class="${clases}" style="--c:${color};--t:${texto}">${marca}</span>`,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
  })
}

function Vuelo({ reporte }: { reporte: ReportePanel | undefined }) {
  const map = useMap()
  const id = reporte?.id
  const lat = reporte?.lat
  const lon = reporte?.lon
  useEffect(() => {
    if (lat === undefined || lon === undefined) return
    map.flyTo([lat, lon], Math.max(map.getZoom(), 15), { duration: 0.8 })
  }, [map, id, lat, lon])
  return null
}

/** Encuadra el mapa sobre los reportes la primera vez que hay datos (sin pelear con el vuelo a la selección). */
export function AjusteInicial({ reportes }: { reportes: ReportePanel[] }) {
  const map = useMap()
  const hecho = useRef(false)
  useEffect(() => {
    if (hecho.current || reportes.length === 0) return
    hecho.current = true
    const puntos = reportes.map((r) => [r.lat, r.lon] as [number, number])
    map.fitBounds(L.latLngBounds(puntos), { padding: [60, 60], maxZoom: 13, animate: false })
  }, [map, reportes])
  return null
}

interface Props {
  reportes: ReportePanel[]
  resaltados: ReadonlySet<string>
  seleccionado: string | null
  onSeleccionar: (id: string) => void
}

export function MarcadoresMapa({ reportes, resaltados, seleccionado, onSeleccionar }: Props) {
  const iconos = useMemo(
    () => reportes.map((r) => ({ r, icono: crearIcono(r, resaltados.has(r.id), r.id === seleccionado) })),
    [reportes, resaltados, seleccionado],
  )
  const elegido = reportes.find((r) => r.id === seleccionado)

  return (
    <>
      {elegido && elegido.precision_m ? (
        <Circle
          center={[elegido.lat, elegido.lon]}
          radius={elegido.precision_m}
          pathOptions={{ color: '#005f96', weight: 2, fillColor: '#00b5d9', fillOpacity: 0.15, dashArray: '4' }}
        />
      ) : null}
      {iconos.map(({ r, icono }) => (
        <Marker
          key={r.id}
          position={[r.lat, r.lon]}
          icon={icono}
          zIndexOffset={resaltados.has(r.id) ? 2000 : r.id === seleccionado ? 1000 : r.prioridad === 'alta' ? 500 : 0}
          eventHandlers={{ click: () => onSeleccionar(r.id) }}
          title={`${r.categoria_nombre} · criticidad ${r.prioridad} ${Math.round(r.criticidad_puntaje ?? 0)}/100`}
        />
      ))}
      <Vuelo reporte={elegido} />
    </>
  )
}
