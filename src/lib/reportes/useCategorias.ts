import { useEffect, useState } from 'react'
import { CATEGORIAS, type Categoria } from '../contrato'
import { supabase } from '../supabase'

const CODIGOS = new Set<string>(CATEGORIAS.map((c) => c.codigo))

/** Lee `categorias` de Supabase; si falla o viene incompleta, usa la copia local. */
export function useCategorias(): Categoria[] {
  const [categorias, setCategorias] = useState<Categoria[]>(CATEGORIAS)

  useEffect(() => {
    let vigente = true
    void (async () => {
      try {
        const { data, error } = await supabase
          .from('categorias')
          .select('codigo,nombre,descripcion,severidad,icono,orden')
          .eq('activa', true)
          .order('orden')
        if (error || !Array.isArray(data) || !vigente) return
        const validas = (data as Categoria[]).filter((c) => CODIGOS.has(c.codigo) && c.nombre && c.icono)
        if (validas.length === CATEGORIAS.length) setCategorias(validas)
      } catch {
        // Sin conexión: se queda la copia local.
      }
    })()
    return () => {
      vigente = false
    }
  }, [])

  return categorias
}
