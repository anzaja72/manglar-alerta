import { useEffect, useState } from 'react'

/** Marca de tiempo que se renueva cada minuto, para textos tipo "hace 5 min". */
export function useAhora(cadaMs = 30000): number {
  const [ahora, setAhora] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setAhora(Date.now()), cadaMs)
    return () => window.clearInterval(id)
  }, [cadaMs])
  return ahora
}
