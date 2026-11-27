import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { OAuthAuthorizationDetails } from '@supabase/supabase-js'
import { Login, PantallaMensaje } from '../components/panel/Login'
import { useSesion } from '../lib/panel/sesion'
import { supabase } from '../lib/supabase'
import './panel.css'

const idValido = /^[a-zA-Z0-9_-]{1,128}$/
const callbacks = new Set(['https://claude.ai', 'https://chatgpt.com', 'https://platform.openai.com'])

function redirigir(valor: string) {
  const url = new URL(valor)
  if (!callbacks.has(url.origin) || url.username || url.password) throw new Error('Callback OAuth inválido')
  window.location.assign(url.href)
}

function Solicitud({ id, email, salir }: { id: string; email: string; salir: () => Promise<void> }) {
  const detalle = useRef<ReturnType<typeof supabase.auth.oauth.getAuthorizationDetails> | null>(null)
  const [solicitud, setSolicitud] = useState<OAuthAuthorizationDetails | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let activa = true
    async function cargar() {
      detalle.current ??= supabase.auth.oauth.getAuthorizationDetails(id)
      const { data, error: fallo } = await detalle.current
      if (!activa) return
      if (fallo || !data) throw new Error('Solicitud OAuth no disponible')
      if ('redirect_url' in data) {
        redirigir(data.redirect_url)
        return
      }
      const { data: permitido } = await supabase.rpc('mcp_cliente_autorizado', { p_id: data.client.id })
      if (!activa) return
      if (permitido !== true) {
        setError('Este conector no está autorizado para acceder al panel.')
        return
      }
      setSolicitud(data)
    }
    void cargar().catch(() => {
      if (activa) setError('Este enlace ya no está disponible. Vuelve a conectar el panel desde ChatGPT o Claude.')
    })
    return () => { activa = false }
  }, [id])

  async function decidir(permitir: boolean) {
    setOcupado(true)
    setError(null)
    try {
      const opciones = { skipBrowserRedirect: true }
      const { data, error: fallo } = permitir
        ? await supabase.auth.oauth.approveAuthorization(id, opciones)
        : await supabase.auth.oauth.denyAuthorization(id, opciones)
      if (fallo || !data?.redirect_url) throw new Error('Consentimiento OAuth no disponible')
      redirigir(data.redirect_url)
    } catch {
      setError('No se pudo completar la solicitud. Intenta de nuevo o vuelve a abrir el conector.')
      setOcupado(false)
    }
  }

  if (!solicitud) return <PantallaMensaje titulo={error ? 'Conexión no disponible' : 'Cargando conexión…'} texto={error ?? undefined} error={!!error} />

  return (
    <div className="pn-acceso">
      <main className="pn-centro">
        <div className="pn-tarjeta pn-login">
          <h1>Conectar Manglar Alerta</h1>
          <p><strong>{solicitud.client.name || new URL(solicitud.redirect_uri).hostname}</strong> solicita acceso de lectura con tu cuenta {email}.</p>
          <p>El conector podrá consultar reportes ciudadanos, su criticidad y los tiempos de revisión para generar informes en el chat.</p>
          {error && <p className="pn-error" role="alert">{error}</p>}
          <button type="button" className="pn-btn-primario" disabled={ocupado} onClick={() => void decidir(true)}>Autorizar lectura</button>
          <button type="button" className="pn-boton" disabled={ocupado} onClick={() => void decidir(false)}>Rechazar</button>
          <button type="button" className="pn-boton" disabled={ocupado} onClick={() => void salir()}>Cambiar de cuenta</button>
        </div>
      </main>
    </div>
  )
}

export default function ConsentimientoMcp() {
  const [params] = useSearchParams()
  const id = params.get('authorization_id')
  const { estado, salir, reintentar } = useSesion()

  if (!id || !idValido.test(id)) return <PantallaMensaje titulo="Solicitud de conexión inválida" texto="Abre el conector desde ChatGPT o Claude." error />
  if (estado.tipo === 'sin_sesion') return <Login />
  if (estado.tipo === 'revisor') return <Solicitud key={`${id}:${estado.email}`} id={id} email={estado.email} salir={salir} />
  if (estado.tipo === 'no_revisor') {
    return <PantallaMensaje titulo="Acceso reservado a revisores" texto={estado.email} error acciones={[{ etiqueta: 'Cambiar de cuenta', onClick: () => void salir() }]} />
  }
  if (estado.tipo === 'error') {
    return <PantallaMensaje titulo="No se pudo verificar tu acceso" error acciones={[{ etiqueta: 'Reintentar', onClick: reintentar }]} />
  }
  return <PantallaMensaje titulo="Verificando tu cuenta…" />
}
