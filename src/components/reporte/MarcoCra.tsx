import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

/** Encabezado azul CRA, contenido y pie compartidos por /reportar y /seguimiento. */
export default function MarcoCra({ children }: { children: ReactNode }) {
  return (
    <div className="rep-marco">
      <header className="rep-encabezado">
        <div className="rep-encabezado-interior">
          <img src="/marca/logo_cra_blanco.png" alt="Corporación Autónoma Regional del Atlántico" className="rep-logo" width={806} height={828} />
          <div>
            <p className="rep-marca">Manglar Alerta</p>
            <p className="rep-marca-sub">Monitoreo ciudadano del manglar del Atlántico</p>
          </div>
        </div>
      </header>
      <main className="rep-contenido">{children}</main>
      <footer className="rep-pie">
        <p>Corporación Autónoma Regional del Atlántico · Monitoreo ciudadano</p>
        <Link to="/seguimiento" className="rep-pie-enlace">
          Consultar mis reportes
        </Link>
      </footer>
    </div>
  )
}
