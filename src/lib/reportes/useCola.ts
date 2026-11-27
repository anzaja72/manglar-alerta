import { useCallback, useEffect, useState } from 'react'
import { descartarEntrada, estaProcesando, listarCola, procesarCola, suscribirCola } from './cola'
import type { EntradaCola } from './tipos'

const CADA_MS = 30_000

/** Estado de la cola offline. Reintenta al cargar, al volver la señal y cada 30 s mientras haya pendientes. */
export function useCola() {
  const [entradas, setEntradas] = useState<EntradaCola[]>([])
  const [enviando, setEnviando] = useState(false)

  const refrescar = useCallback(async () => {
    const lista = await listarCola()
    setEntradas(lista)
    setEnviando(estaProcesando())
  }, [])

  useEffect(() => {
    const baja = suscribirCola(() => void refrescar())
    const alVolverLaSenal = () => void procesarCola()
    window.addEventListener('online', alVolverLaSenal)
    void listarCola().then(setEntradas)
    void procesarCola()
    const reloj = window.setInterval(() => {
      if (navigator.onLine) void procesarCola()
    }, CADA_MS)
    return () => {
      baja()
      window.removeEventListener('online', alVolverLaSenal)
      window.clearInterval(reloj)
    }
  }, [refrescar])

  return {
    entradas,
    pendientes: entradas.filter((e) => e.estado === 'pendiente'),
    rechazadas: entradas.filter((e) => e.estado === 'rechazado'),
    enviando,
    reintentarAhora: () => procesarCola(true),
    descartar: (id: string) => descartarEntrada(id),
  }
}

export type EstadoCola = ReturnType<typeof useCola>
