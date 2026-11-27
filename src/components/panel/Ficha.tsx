import { UserCircle } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import type { ReportePanel } from '../../lib/contrato'
import { formatearFecha, textoRetraso } from '../../lib/panel/formato'
import WaybackComparador from '../WaybackComparador'
import { BandaAccion, DesgloseCriticidad } from './Criticidad'
import { Decision } from './Decision'
import { Foto, Huella } from './Evidencia'
import { Historial } from './Historial'
import { BarraConfianza, IconoCategoria, InsigniaDemo, InsigniaEstado } from './Insignias'
import { Modal } from './Modal'

function Razones({ items }: { items: string[] }) {
  if (items.length === 0) return <p className="pn-suave">Sin razones registradas.</p>
  return (
    <ul className="pn-razones">
      {items.map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  )
}

function ChipZona({ reporte: r }: { reporte: ReportePanel }) {
  const z = r.zona_conservacion
  if (z?.accion && z.prioridad) {
    return (
      <span className={`pn-zona pn-zona-${z.prioridad}`}>
        {z.accion} · prioridad {z.prioridad}
      </span>
    )
  }
  return <span className="pn-zona pn-zona-ninguna">Sin zonificación cargada · respaldo INVEMAR</span>
}

function BloqueObservador({ reporte: r }: { reporte: ReportePanel }) {
  const alias = r.observador_alias ?? null
  const n = r.observador_reportes ?? 0
  const m = r.observador_validados ?? 0
  return (
    <section className="pn-bloque">
      <h3>Observador</h3>
      <div className="pn-observador">
        <UserCircle size={32} weight="duotone" aria-hidden="true" />
        <div>
          <strong>{alias ?? 'Reporte anónimo (sin cuenta)'}</strong>
          {alias && (
            <p className="pn-suave">
              {n} {n === 1 ? 'reporte' : 'reportes'} · {m} {m === 1 ? 'validado' : 'validados'}
            </p>
          )}
        </div>
      </div>
    </section>
  )
}

const NIVEL_UICN: Record<string, string> = { CR: 'En peligro crítico', EN: 'En peligro', VU: 'Vulnerable', NT: 'Casi amenazada' }

interface Props {
  reporte: ReportePanel
  onDecidido: () => Promise<void>
  /** Desplaza la ficha hasta el bloque de decisión al abrir. */
  enfocarDecision?: boolean
}

export function Ficha({ reporte: r, onDecidido, enfocarDecision }: Props) {
  const [satelite, setSatelite] = useState(false)
  const decision = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (enfocarDecision) decision.current?.scrollIntoView({ block: 'start' })
  }, [enfocarDecision])

  return (
    <article className="pn-ficha">
      <header className="pn-ficha-cabecera">
        <IconoCategoria codigo={r.categoria} grande />
        <div>
          <h2>{r.categoria_nombre}</h2>
          <div className="pn-fila">
            <InsigniaEstado estado={r.estado} />
            {r.es_demo && <InsigniaDemo />}
          </div>
        </div>
      </header>

      {r.es_demo && <p className="pn-aviso-demo">Reporte de demostración: no se exporta como dato abierto.</p>}

      <BandaAccion reporte={r} />
      <DesgloseCriticidad reporte={r} />

      {r.prioridad_razones.length > 0 && (
        <section className="pn-bloque">
          <h3>Otras razones del modelo</h3>
          <Razones items={r.prioridad_razones} />
        </section>
      )}

      <section className="pn-bloque">
        <h3>Confianza</h3>
        <BarraConfianza valor={r.confianza} />
        <Razones items={r.confianza_razones} />
        <p className="pn-corrobora">
          {r.corroboraciones > 0
            ? `Corroborado por ${r.corroboraciones} ${r.corroboraciones === 1 ? 'reporte cercano' : 'reportes cercanos'}`
            : 'Sin reportes cercanos que lo corroboren'}
        </p>
      </section>

      <section className="pn-bloque">
        <h3>Zona de conservación</h3>
        <div className="pn-fila">
          <ChipZona reporte={r} />
        </div>
      </section>

      {r.especies_zona.length > 0 && (
        <section className="pn-bloque">
          <h3>Especies amenazadas registradas en la zona</h3>
          <ul className="pn-especies">
            {r.especies_zona.map((e) => (
              <li key={e.especie}>
                <span className={`pn-uicn pn-uicn-${e.iucn}`} title={NIVEL_UICN[e.iucn]}>
                  {e.iucn}
                </span>
                <span>
                  {e.nombre} <em className="pn-suave">{e.especie}</em>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="pn-bloque">
        <h3>Evidencia</h3>
        <Foto path={r.foto_path} />
        <p className="pn-rotulo">Huella SHA-256 de la foto</p>
        <Huella reporte={r} />
      </section>

      <BloqueObservador reporte={r} />

      <section className="pn-bloque">
        <h3>Ubicación y tiempos</h3>
        <dl className="pn-datos">
          <dt>Observado</dt>
          <dd>{formatearFecha(r.observado_en)}</dd>
          <dt>Recibido</dt>
          <dd>
            {formatearFecha(r.creado_en)} <span className="pn-suave">({textoRetraso(r)})</span>
          </dd>
          <dt>Coordenadas</dt>
          <dd>
            {r.lat.toFixed(5)}, {r.lon.toFixed(5)}
          </dd>
          <dt>Precisión</dt>
          <dd>
            {r.precision_m !== null ? `±${Math.round(r.precision_m)} m` : 'No disponible'} · origen {r.origen_ubicacion === 'gps' ? 'GPS' : 'punto manual'}
          </dd>
          <dt>Manglar</dt>
          <dd>
            {r.dentro_manglar
              ? 'Dentro del manglar'
              : r.distancia_borde_m !== null
                ? `A ${Math.round(r.distancia_borde_m)} m del manglar`
                : 'Fuera del manglar'}
          </dd>
          {r.grupo_codigo && (
            <>
              <dt>Grupo</dt>
              <dd>{r.grupo_codigo}</dd>
            </>
          )}
        </dl>
      </section>

      {r.nota && (
        <section className="pn-bloque">
          <h3>Nota de la persona</h3>
          <blockquote className="pn-nota">{r.nota}</blockquote>
        </section>
      )}

      {r.decision_nota && (
        <section className="pn-bloque">
          <h3>Última nota del técnico</h3>
          <p>{r.decision_nota}</p>
        </section>
      )}

      <div ref={decision} className="pn-decision-ancla">
        <Decision reporte={r} onDecidido={onDecidido} />
      </div>
      <Historial id={r.id} version={`${r.estado}|${r.revisado_en ?? ''}`} />

      <button type="button" className="pn-btn pn-chico" onClick={() => setSatelite(true)}>
        Ver imagen satelital antes/después
      </button>
      {satelite && (
        <Modal titulo="Imagen satelital antes/después" ancho="min(70rem, 96vw)" onCerrar={() => setSatelite(false)}>
          <div className="pn-wayback">
            <WaybackComparador punto={{ lat: r.lat, lon: r.lon }} />
          </div>
        </Modal>
      )}
    </article>
  )
}
