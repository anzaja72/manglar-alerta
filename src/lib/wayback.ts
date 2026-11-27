import { useEffect, useState } from 'react'

export interface WaybackVersion {
  release: string
  fecha: string
}

const CONFIG_URL = 'https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com/waybackconfig.json'

export const WAYBACK_TILE_URL =
  'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/{release}/{z}/{y}/{x}'

const RESPALDO: WaybackVersion[] = [
  { release: '10', fecha: '2014-02-20' },
  { release: '3692', fecha: '2026-11-18' },
]

type WaybackConfig = Record<string, { itemTitle?: string }>

function parseVersiones(config: WaybackConfig): WaybackVersion[] {
  return Object.entries(config)
    .flatMap(([release, item]) => {
      const fecha = item.itemTitle?.match(/\d{4}-\d{2}-\d{2}/)?.[0]
      return fecha && /^\d+$/.test(release) ? [{ release, fecha }] : []
    })
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
}

export function useWaybackVersiones(): WaybackVersion[] {
  const [versiones, setVersiones] = useState(RESPALDO)

  useEffect(() => {
    const controlador = new AbortController()
    fetch(CONFIG_URL, { signal: controlador.signal })
      .then((r) => (r.ok ? (r.json() as Promise<WaybackConfig>) : Promise.reject(new Error(String(r.status)))))
      .then((config) => {
        const lista = parseVersiones(config)
        if (lista.length >= 2) setVersiones(lista)
      })
      .catch(() => {})
    return () => controlador.abort()
  }, [])

  return versiones
}
