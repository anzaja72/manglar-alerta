import { MagnifyingGlass, ShieldCheck, ShieldWarning, Tray, type Icon } from '@phosphor-icons/react'
import type { ConsultaReporte, EstadoReporte } from '../../lib/contrato'
import { formatearFecha } from '../../lib/reportes/formato'

type EstadoPaso = 'hecho' | 'actual' | 'pendiente'

interface Paso {
  clave: string
  texto: string
  fecha: string | null
  estado: EstadoPaso
  icono: Icon
  color: 'azul' | 'cian' | 'verde' | 'amarillo'
}

function fechaDe(c: ConsultaReporte, estado: EstadoReporte): string | null {
  const h = c.historial.find((x) => x.estado === estado)
  if (h) return h.fecha
  if (estado === 'recibido') return c.creado_en
  return null
}

function construirPasos(c: ConsultaReporte): Paso[] {
  const final = c.estado === 'validado' || c.estado === 'no_confirmado'
  const orden = c.estado === 'recibido' ? 0 : c.estado === 'en_revision' ? 1 : 2
  const estadoDe = (i: number): EstadoPaso => (i < orden ? 'hecho' : i === orden ? 'actual' : 'pendiente')
  const estadoFinal: EstadoReporte = c.estado === 'no_confirmado' ? 'no_confirmado' : 'validado'

  return [
    { clave: 'recibido', texto: 'Recibido', fecha: fechaDe(c, 'recibido'), estado: estadoDe(0), icono: Tray, color: 'azul' },
    { clave: 'en_revision', texto: 'En revisión', fecha: fechaDe(c, 'en_revision'), estado: estadoDe(1), icono: MagnifyingGlass, color: 'cian' },
    {
      clave: 'final',
      texto: c.estado === 'no_confirmado' ? 'No se pudo confirmar' : 'Validado',
      fecha: final ? (fechaDe(c, estadoFinal) ?? c.revisado_en) : null,
      estado: estadoDe(2),
      icono: c.estado === 'no_confirmado' ? ShieldWarning : ShieldCheck,
      color: c.estado === 'no_confirmado' ? 'amarillo' : 'verde',
    },
  ]
}

const ETIQUETA: Record<EstadoPaso, string> = { hecho: 'listo', actual: 'estado actual', pendiente: 'pendiente' }

export default function LineaTiempo({ consulta }: { consulta: ConsultaReporte }) {
  const pasos = construirPasos(consulta)
  return (
    <ol className="rep-tiempo">
      {pasos.map((p) => (
        <li
          key={p.clave}
          className={`rep-tiempo-paso rep-tiempo-${p.estado}`}
          aria-current={p.estado === 'actual' ? 'step' : undefined}
        >
          <span className={`rep-icono-circulo rep-tiempo-punto ${p.estado === 'pendiente' ? 'rep-tono-gris' : `rep-tono-${p.color}`}`} aria-hidden="true">
            <p.icono size={24} weight="duotone" aria-hidden="true" />
          </span>
          <div>
            <strong>{p.texto}</strong> <span className="rep-sr">({ETIQUETA[p.estado]})</span>
            {p.fecha && <div className="rep-ayuda">{formatearFecha(p.fecha)}</div>}
          </div>
        </li>
      ))}
    </ol>
  )
}
