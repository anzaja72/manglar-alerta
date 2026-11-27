import { useEffect, useRef } from 'react'
import { Bell, MagnifyingGlass, SignOut, User } from '@phosphor-icons/react'
import type { Conexion } from '../../lib/panel/datos'

interface Props {
  email: string
  busqueda: string
  onBusqueda: (q: string) => void
  nuevos: number
  conexion: Conexion
  onCampana: () => void
  onSalir: () => void
}

export function BarraSuperior({ email, busqueda, onBusqueda, nuevos, conexion, onCampana, onSalir }: Props) {
  const entrada = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        entrada.current?.focus()
      }
    }
    window.addEventListener('keydown', alTeclear)
    return () => window.removeEventListener('keydown', alTeclear)
  }, [])

  const vivo = conexion === 'vivo'
  return (
    <header className="pn-top">
      <div className="pn-marca">
        <img
          src="/marca/logo_cra.svg"
          alt="Corporación Autónoma Regional del Atlántico"
          className="pn-marca-logo"
          width={62}
          height={64}
        />
        <div className="pn-marca-texto">
          <p className="pn-marca-linea">
            <strong>Manglar Alerta • Panel</strong>
          </p>
          <p className="pn-marca-sub">Monitoreo ciudadano del manglar · Atlántico</p>
        </div>
      </div>

      <label className="pn-buscador">
        <MagnifyingGlass size={16} weight="bold" aria-hidden="true" />
        <input
          ref={entrada}
          type="search"
          placeholder="Buscar reporte o grupo…"
          aria-label="Buscar reporte o grupo"
          value={busqueda}
          onChange={(e) => onBusqueda(e.target.value)}
        />
        <kbd aria-hidden="true">⌘K</kbd>
      </label>

      <div className="pn-top-der">
        <span className={`pn-vivo ${vivo ? 'pn-vivo-on' : 'pn-vivo-off'}`} role="status">
          <i aria-hidden="true">●</i>
          {vivo ? 'EN VIVO' : 'Reconectando'}
        </span>
        <button type="button" className="pn-campana" onClick={onCampana} aria-label={`Reportes nuevos sin revisar: ${nuevos}`} title={`${nuevos} sin revisar`}>
          <Bell size={22} weight="regular" aria-hidden="true" />
          {nuevos > 0 && <span className="pn-campana-punto">{nuevos > 99 ? '99+' : nuevos}</span>}
        </button>
        <span className="pn-top-sep" aria-hidden="true" />
        <span className="pn-usuario" title={email}>
          <span className="pn-avatar" aria-hidden="true">
            <User size={16} weight="bold" aria-hidden="true" />
          </span>
          <span className="pn-email">{email}</span>
        </span>
        <button type="button" className="pn-icon-btn" onClick={onSalir} aria-label="Salir" title="Salir">
          <SignOut size={22} weight="regular" aria-hidden="true" />
        </button>
      </div>
    </header>
  )
}
