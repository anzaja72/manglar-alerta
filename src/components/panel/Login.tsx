import { useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { mensajeError } from '../../lib/panel/formato'

function Marca() {
  return (
    <div className="pn-login-marca">
      <img src="/marca/logo_cra.svg" alt="Corporación Autónoma Regional del Atlántico" className="pn-login-logo" width={201} height={207} />
      <div>
        <p className="pn-login-nombre">Manglar Alerta • Panel</p>
        <p className="pn-login-sub">Monitoreo ciudadano del manglar · Atlántico</p>
      </div>
    </div>
  )
}

export function Login() {
  const [email, setEmail] = useState('')
  const [clave, setClave] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    setError(null)
    const { error: fallo } = await supabase.auth.signInWithPassword({ email: email.trim(), password: clave })
    if (fallo) setError(fallo.message === 'Invalid login credentials' ? 'Correo o contraseña incorrectos.' : mensajeError(fallo))
    setEnviando(false)
  }

  return (
    <div className="pn-acceso">
      <main className="pn-centro">
        <form className="pn-tarjeta pn-login" onSubmit={(e) => void enviar(e)}>
          <Marca />
          <h1>Ingreso de revisores</h1>
          <p className="pn-suave">Acceso solo para revisores autorizados de la CRA</p>
          <label>
            Correo
            <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label>
            Contraseña
            <input type="password" autoComplete="current-password" required value={clave} onChange={(e) => setClave(e.target.value)} />
          </label>
          {error && (
            <p className="pn-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="pn-btn-primario" disabled={enviando}>
            {enviando ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
      </main>
    </div>
  )
}

export function PantallaMensaje({
  titulo,
  texto,
  error,
  acciones,
}: {
  titulo: string
  texto?: string
  error?: boolean
  acciones?: { etiqueta: string; onClick: () => void }[]
}) {
  return (
    <div className="pn-acceso">
      <main className="pn-centro">
        <div className="pn-tarjeta pn-login" role={error ? 'alert' : 'status'}>
          <Marca />
          <h1>{titulo}</h1>
          {texto && <p className={error ? 'pn-error' : 'pn-suave'}>{texto}</p>}
          {acciones?.map((a) => (
            <button key={a.etiqueta} type="button" className="pn-boton" onClick={a.onClick}>
              {a.etiqueta}
            </button>
          ))}
        </div>
      </main>
    </div>
  )
}
