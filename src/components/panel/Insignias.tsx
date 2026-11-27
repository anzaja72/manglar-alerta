import type { EstadoReporte, Prioridad } from '../../lib/contrato'
import { ETIQUETA_ESTADO, ETIQUETA_PRIORIDAD, iconoCategoria } from '../../lib/panel/formato'
import { visualDeCategoria } from '../../lib/reportes/iconosCategoria'

/** Nivel de criticidad (ALTA / MEDIA / BAJA) con su puntaje 0–100. */
export function InsigniaCriticidad({ nivel, puntaje }: { nivel: Prioridad; puntaje: number }) {
  return (
    <span className="pn-crit" title={`Criticidad ${ETIQUETA_PRIORIDAD[nivel].toLowerCase()}, ${Math.round(puntaje)} de 100`}>
      <span className={`pn-nivel pn-nivel-${nivel}`}>{ETIQUETA_PRIORIDAD[nivel]}</span>
      <span className="pn-puntaje">{Math.round(puntaje)}/100</span>
    </span>
  )
}

/** Píldora de la maqueta: «Prioridad alta / media / baja» (en la ficha se conserva «Criticidad»). */
export function PildoraPrioridad({ nivel }: { nivel: Prioridad }) {
  return <span className={`pn-pild pn-pild-${nivel}`}>Prioridad {ETIQUETA_PRIORIDAD[nivel].toLowerCase()}</span>
}

export function PildoraEstado({ estado }: { estado: EstadoReporte }) {
  return <span className={`pn-pild pn-pild-est-${estado}`}>{ETIQUETA_ESTADO[estado]}</span>
}

export function InsigniaEstado({ estado }: { estado: EstadoReporte }) {
  return <span className={`pn-insignia pn-est-${estado}`}>{ETIQUETA_ESTADO[estado]}</span>
}

export function InsigniaDemo() {
  return <span className="pn-insignia pn-demo">DEMO</span>
}

/** Ícono Phosphor (duotone) de la categoría (mismo mapeo del flujo ciudadano); emoji si el código es desconocido. */
export function IconoCategoria({ codigo, grande }: { codigo: string; grande?: boolean }) {
  const visual = visualDeCategoria(codigo)
  const Icono = visual?.icono
  return (
    <span className={`pn-icono pn-icono-${visual?.tono ?? 'azul'} pn-cat-${codigo}${grande ? ' pn-icono-grande' : ''}`} aria-hidden="true">
      {Icono ? <Icono size={grande ? 32 : 26} weight="duotone" /> : iconoCategoria(codigo)}
    </span>
  )
}

export function BarraConfianza({ valor }: { valor: number }) {
  const v = Math.max(0, Math.min(100, Math.round(valor)))
  const nivel = v >= 70 ? 'alta' : v >= 40 ? 'media' : 'baja'
  return (
    <div className="pn-confianza">
      <div className="pn-barra" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v} aria-label="Confianza">
        <div className={`pn-barra-relleno pn-conf-${nivel}`} style={{ width: `${v}%` }} />
      </div>
      <strong className="pn-confianza-valor">{v}/100</strong>
    </div>
  )
}
