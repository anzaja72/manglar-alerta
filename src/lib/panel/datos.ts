import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../supabase'
import { RPC, type ReportePanel } from '../contrato'

export type Conexion = 'conectando' | 'vivo' | 'reconectando'

const DEBOUNCE_MS = 500
const RESPALDO_MS = 15000
const RESALTE_MS = 8000

export interface DatosPanel {
  reportes: ReportePanel[]
  cargando: boolean
  error: string | null
  conexion: Conexion
  resaltados: ReadonlySet<string>
  aviso: ReportePanel | null
  refrescar: () => Promise<void>
}

export function usePanelDatos(): DatosPanel {
  const [reportes, setReportes] = useState<ReportePanel[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [conexion, setConexion] = useState<Conexion>('conectando')
  const [resaltados, setResaltados] = useState<ReadonlySet<string>>(new Set())
  const [aviso, setAviso] = useState<ReportePanel | null>(null)
  const conocidos = useRef<Set<string> | null>(null)
  const temporizadores = useRef<number[]>([])

  const refrescar = useCallback(async () => {
    const { data, error: fallo } = await supabase.rpc(RPC.panel, { p_desde: null })
    setCargando(false)
    if (fallo) {
      setError(fallo.message)
      return
    }
    setError(null)
    const lista = (data ?? []) as ReportePanel[]
    setReportes(lista)
    const previos = conocidos.current
    conocidos.current = new Set(lista.map((r) => r.id))
    if (!previos) return
    const nuevos = lista.filter((r) => !previos.has(r.id))
    if (nuevos.length === 0) return
    setAviso(nuevos[0])
    setResaltados((actual) => new Set([...actual, ...nuevos.map((r) => r.id)]))
    const ids = new Set(nuevos.map((r) => r.id))
    temporizadores.current.push(
      window.setTimeout(() => {
        setResaltados((actual) => new Set([...actual].filter((id) => !ids.has(id))))
        setAviso((a) => (a && ids.has(a.id) ? null : a))
      }, RESALTE_MS),
    )
  }, [])

  useEffect(() => {
    let pendiente: number | undefined
    const programar = () => {
      window.clearTimeout(pendiente)
      pendiente = window.setTimeout(() => void refrescar(), DEBOUNCE_MS)
    }
    const inicial = window.setTimeout(() => void refrescar(), 0)
    const canal = supabase
      .channel('reportes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reportes' }, programar)
      .subscribe((estado) => {
        if (estado === 'SUBSCRIBED') {
          setConexion('vivo')
          programar()
        } else setConexion('reconectando')
      })
    const lista = temporizadores.current
    return () => {
      window.clearTimeout(inicial)
      window.clearTimeout(pendiente)
      lista.forEach((t) => window.clearTimeout(t))
      void supabase.removeChannel(canal)
    }
  }, [refrescar])

  useEffect(() => {
    if (conexion === 'vivo') return
    const intervalo = window.setInterval(() => void refrescar(), RESPALDO_MS)
    return () => window.clearInterval(intervalo)
  }, [conexion, refrescar])

  return { reportes, cargando, error, conexion, resaltados, aviso, refrescar }
}
