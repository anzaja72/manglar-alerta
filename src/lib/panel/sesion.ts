import { useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../supabase'
import { RPC } from '../contrato'

export type EstadoSesion =
  | { tipo: 'cargando' }
  | { tipo: 'sin_sesion' }
  | { tipo: 'verificando'; email: string }
  | { tipo: 'no_revisor'; email: string }
  | { tipo: 'error'; email: string; mensaje: string }
  | { tipo: 'revisor'; email: string }

interface Verificacion {
  uid: string
  resultado: 'revisor' | 'no_revisor' | 'error'
  mensaje: string
}

export function useSesion() {
  const [sesion, setSesion] = useState<Session | null | undefined>(undefined)
  const [verificacion, setVerificacion] = useState<Verificacion | null>(null)
  const [intento, setIntento] = useState(0)

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_evento, s) => setSesion(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const uid = sesion?.user.id
  useEffect(() => {
    if (!uid) return
    let vigente = true
    void supabase.rpc(RPC.esRevisor).then(({ data, error }) => {
      if (!vigente) return
      if (error) setVerificacion({ uid, resultado: 'error', mensaje: error.message })
      else setVerificacion({ uid, resultado: data === true ? 'revisor' : 'no_revisor', mensaje: '' })
    })
    return () => {
      vigente = false
    }
  }, [uid, intento])

  const reintentar = useCallback(() => {
    setVerificacion(null)
    setIntento((n) => n + 1)
  }, [])

  const salir = useCallback(async () => {
    await supabase.auth.signOut()
  }, [])

  let estado: EstadoSesion
  if (sesion === undefined) estado = { tipo: 'cargando' }
  else if (sesion === null) estado = { tipo: 'sin_sesion' }
  else {
    const email = sesion.user.email ?? ''
    if (verificacion?.uid !== sesion.user.id) estado = { tipo: 'verificando', email }
    else if (verificacion.resultado === 'revisor') estado = { tipo: 'revisor', email }
    else if (verificacion.resultado === 'no_revisor') estado = { tipo: 'no_revisor', email }
    else estado = { tipo: 'error', email, mensaje: verificacion.mensaje }
  }
  return { estado, salir, reintentar }
}
