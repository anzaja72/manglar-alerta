export const BBOX_ATLANTICO = { lonMin: -75.35, lonMax: -74.65, latMin: 10.25, latMax: 11.12 } as const

export function dentroDelAtlantico(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lon >= BBOX_ATLANTICO.lonMin &&
    lon <= BBOX_ATLANTICO.lonMax &&
    lat >= BBOX_ATLANTICO.latMin &&
    lat <= BBOX_ATLANTICO.latMax
  )
}

export const MENSAJE_FUERA_DEL_ATLANTICO =
  'Este punto queda fuera del departamento del Atlántico. Esta herramienta solo recibe reportes del manglar del Atlántico. Revisa tu ubicación o márcala en el mapa.'

export function textoPrecision(metros: number): string {
  return `±${Math.round(metros)} m`
}

export function calidadPrecision(metros: number): 'buena' | 'regular' | 'baja' {
  if (metros <= 30) return 'buena'
  if (metros <= 100) return 'regular'
  return 'baja'
}
