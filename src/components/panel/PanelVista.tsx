import { useCallback, useMemo, useState } from 'react'
import { ClockCounterClockwise } from '@phosphor-icons/react'
import type { ReportePanel } from '../../lib/contrato'
import type { Conexion } from '../../lib/panel/datos'
import { aplicarFiltros, coincideBusqueda, FILTROS_VACIOS, type FiltrosPanel } from '../../lib/panel/filtros'
import { compararReportes, ETIQUETA_PRIORIDAD } from '../../lib/panel/formato'
import { TITULO_VISTA, type Vista } from '../../lib/panel/vistas'
import { BarraLateral } from './BarraLateral'
import { Asistente } from './Asistente'
import { BarraSuperior } from './BarraSuperior'
import { Contadores } from './Contadores'
import { DatosAbiertos } from './DatosAbiertos'
import { Drawer } from './Drawer'
import { Etapas } from './Etapas'
import { Ficha } from './Ficha'
import { Filtros } from './Filtros'
import { TarjetasReportes, TablaReportes } from './ListaReportes'
import { TarjetaMapa } from './TarjetaMapa'
import { VistaCapas, VistaGrupos } from './Vistas'

export interface DatosVista {
  reportes: ReportePanel[]
  cargando: boolean
  error: string | null
  conexion: Conexion
  resaltados: ReadonlySet<string>
  aviso: ReportePanel | null
  refrescar: () => Promise<void>
}

const LIMITE_RECIENTES = 8

/** Pantalla del tablero del técnico; recibe los datos ya cargados (en vivo). */
export function PanelVista({ email, onSalir, datos }: { email: string; onSalir: () => void; datos: DatosVista }) {
  const { reportes, cargando, error, conexion, resaltados, aviso, refrescar } = datos
  const [vista, setVista] = useState<Vista>('panel')
  const [filtros, setFiltros] = useState<FiltrosPanel>(FILTROS_VACIOS)
  const [busqueda, setBusqueda] = useState('')
  const [seleccionado, setSeleccionado] = useState<string | null>(null)
  const [abierto, setAbierto] = useState(false)
  const [irADecision, setIrADecision] = useState(false)

  const buscados = useMemo(() => reportes.filter((r) => coincideBusqueda(r, busqueda)), [reportes, busqueda])
  const visibles = useMemo(() => aplicarFiltros(buscados, filtros).sort(compararReportes), [buscados, filtros])
  const recientes = useMemo(() => [...visibles].sort((a, b) => b.creado_en.localeCompare(a.creado_en)).slice(0, LIMITE_RECIENTES), [visibles])
  const alertas = useMemo(() => buscados.filter((r) => r.prioridad === 'alta').sort(compararReportes), [buscados])
  const cola = useMemo(() => buscados.filter((r) => r.estado === 'recibido' || r.estado === 'en_revision').sort(compararReportes), [buscados])
  const nuevos = useMemo(() => reportes.filter((r) => r.estado === 'recibido').length, [reportes])
  const ultimo = useMemo(() => aviso ?? reportes.reduce<ReportePanel | null>((a, r) => (!a || r.creado_en > a.creado_en ? r : a), null), [aviso, reportes])
  const ficha = reportes.find((r) => r.id === seleccionado)
  const idsConocidos = useMemo(() => new Set(reportes.map((r) => r.id)), [reportes])

  const seleccionar = useCallback((id: string, decision = false) => {
    setSeleccionado(id)
    setIrADecision(decision)
    setAbierto(true)
  }, [])

  function ir(v: Vista, patch?: Partial<FiltrosPanel>) {
    setVista(v)
    if (patch) setFiltros({ ...FILTROS_VACIOS, ...patch })
  }

  const comun = { total: reportes.length, cargando, resaltados, seleccionado, onSeleccionar: (id: string) => seleccionar(id) }
  const encabezado = TITULO_VISTA[vista]
  const conEtapas = vista === 'panel' || vista === 'validacion' || vista === 'datos'

  return (
    <div className="pn">
      <BarraSuperior email={email} busqueda={busqueda} onBusqueda={setBusqueda} nuevos={nuevos} conexion={conexion} onCampana={() => ir('validacion')} onSalir={onSalir} />
      <BarraLateral vista={vista} onVista={(v) => setVista(v)} />

      <main className="pn-main">
        <div className="pn-main-int">
          {conEtapas ? (
            <Etapas vista={vista} onVista={(v) => ir(v)} />
          ) : (
            <header className="pn-pagina-cab">
              <h1>{encabezado.titulo}</h1>
              <p className="pn-suave">{encabezado.subtitulo}</p>
            </header>
          )}

          {error && (
            <p className="pn-error" role="alert">
              No se pudieron actualizar los reportes: {error}
            </p>
          )}
          {aviso && vista !== 'panel' && (
            <button type="button" className="pn-aviso pn-aviso-nuevo pn-aviso-fijo" role="alert" key={aviso.id} onClick={() => seleccionar(aviso.id)}>
              Nuevo reporte: {aviso.categoria_nombre} — prioridad {ETIQUETA_PRIORIDAD[aviso.prioridad].toLowerCase()}
            </button>
          )}

          {vista === 'panel' && (
            <>
              <Contadores
                reportes={reportes}
                conexion={conexion}
                onTotal={() => ir('reportes', {})}
                onNuevos={() => ir('reportes', { estado: 'recibido' })}
                onAlta={() => ir('alertas')}
                onValidados={() => ir('reportes', { estado: 'validado' })}
              />
              <TarjetaMapa reportes={visibles} resaltados={resaltados} seleccionado={seleccionado} onSeleccionar={(id) => seleccionar(id)} ultimo={ultimo} nuevoAhora={aviso !== null} />
              <section className="pn-card" aria-label="Reportes recientes">
                <header className="pn-card-cab pn-card-cab-filtros">
                  <h2 className="pn-card-titulo">
                    <ClockCounterClockwise size={18} weight="duotone" aria-hidden="true" /> Reportes recientes
                  </h2>
                  <Filtros valor={filtros} onChange={setFiltros} />
                </header>
                <TarjetasReportes reportes={recientes} {...comun} />
                {visibles.length > recientes.length && (
                  <button type="button" className="pn-ver-todos" onClick={() => ir('reportes')}>
                    Ver los {visibles.length} reportes →
                  </button>
                )}
              </section>
            </>
          )}

          {vista === 'reportes' && (
            <section className="pn-card">
              <header className="pn-card-cab pn-card-cab-filtros">
                <h2 className="pn-card-titulo">
                  {visibles.length} de {reportes.length} reportes
                </h2>
                <Filtros valor={filtros} onChange={setFiltros} />
              </header>
              <TablaReportes reportes={visibles} {...comun} />
            </section>
          )}

          {vista === 'alertas' && (
            <section className="pn-card">
              <TarjetasReportes reportes={alertas} {...comun} detalle />
            </section>
          )}

          {vista === 'validacion' && (
            <section className="pn-card">
              <header className="pn-card-cab">
                <h2 className="pn-card-titulo">{cola.length} por revisar (recibidos y en revisión)</h2>
              </header>
              <TablaReportes reportes={cola} {...comun} conDecision onDecidir={(id) => seleccionar(id, true)} />
            </section>
          )}

          {vista === 'datos' && <DatosAbiertos />}
          {vista === 'capas' && <VistaCapas />}
          {vista === 'grupos' && (
            <VistaGrupos
              reportes={reportes}
              onGrupo={(codigo) => {
                setBusqueda('')
                ir('reportes', { grupo: codigo })
              }}
            />
          )}
        </div>
      </main>

      <Asistente idsConocidos={idsConocidos} onVerReporte={(id) => seleccionar(id)} fichaAbierta={abierto && !!ficha} />

      {abierto && ficha && (
        <Drawer titulo="Ficha del reporte" onCerrar={() => setAbierto(false)}>
          <Ficha key={ficha.id} reporte={ficha} onDecidido={refrescar} enfocarDecision={irADecision} />
        </Drawer>
      )}
    </div>
  )
}
