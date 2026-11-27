import { CalendarCheck, ClipboardText, MapPinArea, Siren, type Icon } from '@phosphor-icons/react'
import { ACCIONES_SUGERIDAS, type AccionSugerida, type CriterioCriticidad, type ReportePanel } from '../../lib/contrato'
import { ETIQUETA_PRIORIDAD } from '../../lib/panel/formato'

const ICONO_ACCION: Record<AccionSugerida, Icon> = {
  operativo_inmediato: Siren,
  verificar_en_campo: MapPinArea,
  programar_verificacion: CalendarCheck,
  registrar_y_monitorear: ClipboardText,
}

/** Banda superior de la ficha: lo primero que ve el técnico es qué hacer. */
export function BandaAccion({ reporte: r }: { reporte: ReportePanel }) {
  const Icono = ICONO_ACCION[r.accion_sugerida] ?? ClipboardText
  return (
    <section className={`pn-accion pn-accion-${r.accion_sugerida}`} aria-label="Acción sugerida">
      <Icono size={44} weight="duotone" aria-hidden="true" />
      <div className="pn-accion-cuerpo">
        <p className="pn-accion-rotulo">Acción sugerida</p>
        <p className="pn-accion-texto">{ACCIONES_SUGERIDAS[r.accion_sugerida] ?? r.accion_sugerida}</p>
      </div>
      <div className="pn-accion-nivel">
        <span>Criticidad {ETIQUETA_PRIORIDAD[r.prioridad].toUpperCase()}</span>
        <strong>
          {Math.round(r.criticidad_puntaje)}
          <small>/100</small>
        </strong>
      </div>
    </section>
  )
}

function Criterio({ c }: { c: CriterioCriticidad }) {
  const maximo = c.peso * 100
  const ancho = maximo > 0 ? Math.max(0, Math.min(100, (c.aporte / maximo) * 100)) : 0
  return (
    <li className="pn-criterio">
      <div className="pn-criterio-cab">
        <span className="pn-criterio-nombre">{c.nombre}</span>
        <span className="pn-criterio-pts">
          <strong>+{c.aporte.toFixed(1)}</strong> de {Math.round(maximo)} pts
        </span>
      </div>
      <div className="pn-criterio-barra" role="meter" aria-label={c.nombre} aria-valuemin={0} aria-valuemax={Math.round(maximo)} aria-valuenow={Number(c.aporte.toFixed(1))}>
        <div style={{ width: `${ancho}%` }} />
      </div>
      <p className="pn-criterio-exp">{c.explicacion}</p>
    </li>
  )
}

/** «¿Por qué esta criticidad?»: una barra por criterio; la suma de aportes es el puntaje. */
export function DesgloseCriticidad({ reporte: r }: { reporte: ReportePanel }) {
  const desglose = r.criticidad_desglose ?? []
  return (
    <section className="pn-bloque">
      <h3>¿Por qué esta criticidad?</h3>
      {desglose.length === 0 ? (
        <p className="pn-suave">Sin desglose registrado.</p>
      ) : (
        <ul className="pn-criterios">
          {desglose.map((c) => (
            <Criterio key={c.criterio} c={c} />
          ))}
        </ul>
      )}
      <p className="pn-suma">
        <span>Suma de aportes</span>
        <strong>= {Math.round(r.criticidad_puntaje)}/100</strong>
      </p>
    </section>
  )
}
