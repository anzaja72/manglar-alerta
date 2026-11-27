import { useCallback, useEffect, useRef, useState } from 'react'

export type EstadoGps = 'buscando' | 'listo' | 'denegado' | 'no_disponible' | 'no_soportado'

export interface LecturaGps {
  lat: number
  lon: number
  /** Precisión en metros (radio). */
  precision: number
  /** Hora de la lectura (ms desde epoch), la que informa el dispositivo. */
  timestamp: number
}

/** Antigüedad máxima de una lectura para considerarla. */
export const VENTANA_MS = 2 * 60 * 1000
/** Precisión suficiente para enviar de inmediato. */
export const PRECISION_OK_M = 50
/** Espera máxima por una lectura mejor al enviar. */
export const ESPERA_MAX_MS = 15000

function geolocalizacionSoportada(): boolean {
  return typeof navigator !== 'undefined' && 'geolocation' in navigator
}

function mejorDe(lecturas: LecturaGps[]): LecturaGps | null {
  const limite = Date.now() - VENTANA_MS
  let mejor: LecturaGps | null = null
  for (const l of lecturas) {
    if (l.timestamp >= limite && (mejor === null || l.precision < mejor.precision)) mejor = l
  }
  return mejor
}

/**
 * Sigue la posición con alta precisión y conserva la mejor lectura (menor `accuracy`)
 * de los últimos 2 minutos.
 */
export function useGps(activo: boolean) {
  const [estado, setEstado] = useState<EstadoGps>(() => (geolocalizacionSoportada() ? 'buscando' : 'no_soportado'))
  const [mejor, setMejor] = useState<LecturaGps | null>(null)
  const [intento, setIntento] = useState(0)
  const lecturas = useRef<LecturaGps[]>([])
  const oyentes = useRef(new Set<() => void>())

  useEffect(() => {
    if (!activo || !geolocalizacionSoportada()) return
    lecturas.current = []
    const idWatch = navigator.geolocation.watchPosition(
      (p) => {
        lecturas.current = [
          ...lecturas.current,
          { lat: p.coords.latitude, lon: p.coords.longitude, precision: p.coords.accuracy, timestamp: p.timestamp },
        ].filter((l) => l.timestamp >= Date.now() - VENTANA_MS)
        setMejor(mejorDe(lecturas.current))
        setEstado('listo')
        oyentes.current.forEach((f) => f())
      },
      (e) => {
        if (e.code === e.PERMISSION_DENIED) setEstado('denegado')
        else if (e.code === e.POSITION_UNAVAILABLE) setEstado('no_disponible')
        // Tiempo agotado: seguimos buscando.
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    )
    return () => navigator.geolocation.clearWatch(idWatch)
  }, [activo, intento])

  /** Vuelve a pedir la posición (por ejemplo, tras activar el permiso). */
  const reintentar = useCallback(() => {
    lecturas.current = []
    setMejor(null)
    setEstado(geolocalizacionSoportada() ? 'buscando' : 'no_soportado')
    setIntento((n) => n + 1)
  }, [])

  /**
   * Devuelve la lectura a usar al enviar: la mejor si ya tiene precisión suficiente; si no,
   * espera hasta `ESPERA_MAX_MS` una mejor y devuelve la mejor disponible (o null si no hay ninguna).
   */
  const obtenerLectura = useCallback((): Promise<LecturaGps | null> => {
    const actual = mejorDe(lecturas.current)
    if (actual && actual.precision <= PRECISION_OK_M) return Promise.resolve(actual)
    return new Promise((resolver) => {
      const terminar = () => {
        window.clearTimeout(temporizador)
        oyentes.current.delete(revisar)
        resolver(mejorDe(lecturas.current))
      }
      const revisar = () => {
        const m = mejorDe(lecturas.current)
        if (m && m.precision <= PRECISION_OK_M) terminar()
      }
      const temporizador = window.setTimeout(terminar, ESPERA_MAX_MS)
      oyentes.current.add(revisar)
    })
  }, [])

  return { estado, mejor, reintentar, obtenerLectura }
}
