// Origen: geovisor-luruaco (commit d9be3eb), autor Ángel Zambrano Jaraba. Código previo declarado en la ficha técnica.
// Catálogo de mapas base sin API key.
export interface BaseMap {
  id: string
  nombre: string
  url: string
  attribution: string
  maxZoom?: number
  maxNativeZoom?: number
  subdomains?: string
}

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services'

export const BASEMAPS: BaseMap[] = [
  { id: 'calles', nombre: 'Calles (OSM)', url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', subdomains: 'abc', attribution: '© OpenStreetMap', maxZoom: 19 },
  { id: 'esri', nombre: 'Satelital (Esri World Imagery)', url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, attribution: '© Esri, Maxar, Earthstar Geographics', maxZoom: 19 },
  { id: 's2', nombre: 'Satelital (Sentinel-2, libre)', url: 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg', attribution: '© EOX · Copernicus (ESA), CC-BY-4.0', maxNativeZoom: 16, maxZoom: 19 },
  { id: 'topo', nombre: 'Topográfico (OpenTopoMap)', url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', subdomains: 'abc', attribution: '© OpenTopoMap (CC-BY-SA)', maxZoom: 17 },
  { id: 'claro', nombre: 'Lona clara', url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png', subdomains: 'abcd', attribution: '© OpenStreetMap, © CARTO', maxZoom: 20 },
  { id: 'oscuro', nombre: 'Lona negra (oscuro)', url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png', subdomains: 'abcd', attribution: '© OpenStreetMap, © CARTO', maxZoom: 20 },
  { id: 'oceano', nombre: 'Océano (Esri)', url: `${ESRI}/Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}`, attribution: '© Esri, GEBCO, NOAA', maxZoom: 13 },
]
