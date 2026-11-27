import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ArrowsClockwise, FileMagnifyingGlass, PaperPlaneRight, Sparkle, X } from '@phosphor-icons/react'
import { analizarMarkdown, idCorto, MAX_CARACTERES, MAX_MENSAJES, preguntarAlAsistente, type MensajeAsistente } from '../../lib/panel/asistente'

const SUGERENCIAS = [
  '¿Qué reportes de alta prioridad están sin revisar?',
  'Resume lo que pasó en las últimas 24 horas',
  '¿Cómo valido un reporte?',
  '¿Por qué un reporte tiene criticidad alta?',
  '¿Qué reportes salen en datos abiertos?',
  '¿Qué zona o grupo tiene más reportes?',
]

interface Turno extends MensajeAsistente {
  clave: number
  citados?: string[]
}

function Markdown({ texto }: { texto: string }) {
  const bloques = useMemo(() => analizarMarkdown(texto), [texto])
  return (
    <>
      {bloques.map((b, i) => {
        if (b.tipo === 'lista') {
          const Lista = b.ordenada ? 'ol' : 'ul'
          return (
            <Lista key={i} className={b.ordenada ? 'pn-as-lista pn-as-lista-num' : 'pn-as-lista'}>
              {b.items.map((item, j) => (
                <li key={j}>
                  <Tramos tramos={item} />
                </li>
              ))}
            </Lista>
          )
        }
        return (
          <p key={i}>
            {b.lineas.map((linea, j) => (
              <span key={j}>
                {j > 0 && <br />}
                <Tramos tramos={linea} />
              </span>
            ))}
          </p>
        )
      })}
    </>
  )
}

function Tramos({ tramos }: { tramos: { texto: string; negrita: boolean }[] }) {
  return (
    <>
      {tramos.map((t, i) => (t.negrita ? <strong key={i}>{t.texto}</strong> : <span key={i}>{t.texto}</span>))}
    </>
  )
}

interface Props {
  /** Ids completos de los reportes cargados en el panel (para habilitar los chips de cita). */
  idsConocidos: ReadonlySet<string>
  /** Abre la ficha de un reporte. */
  onVerReporte: (id: string) => void
  /** La ficha (drawer) está abierta: el asistente se acomoda a su izquierda en escritorio. */
  fichaAbierta: boolean
}

/** Asistente con IA para revisores: botón flotante y panel de chat. La conversación vive solo en memoria. */
export function Asistente({ idsConocidos, onVerReporte, fichaAbierta }: Props) {
  const [abierto, setAbierto] = useState(false)
  const [turnos, setTurnos] = useState<Turno[]>([])
  const [texto, setTexto] = useState('')
  const [pensando, setPensando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const idTitulo = useId()
  const idError = useId()
  const refBoton = useRef<HTMLButtonElement>(null)
  const refCampo = useRef<HTMLTextAreaElement>(null)
  const refLista = useRef<HTMLDivElement>(null)
  const refSiguiente = useRef(1)
  const refVivo = useRef(true)
  const refEpoca = useRef(0)
  const volverAlBoton = useRef(false)

  useEffect(() => {
    refVivo.current = true
    return () => {
      refVivo.current = false
    }
  }, [])

  // Foco: al abrir va al campo; al cerrar vuelve al botón flotante.
  useEffect(() => {
    if (abierto) refCampo.current?.focus()
    else if (volverAlBoton.current) {
      volverAlBoton.current = false
      refBoton.current?.focus()
    }
  }, [abierto])

  // Mantiene visible el último mensaje.
  useEffect(() => {
    const el = refLista.current
    if (el) el.scrollTop = el.scrollHeight
  }, [turnos, pensando, error, abierto])

  const cerrar = useCallback(() => {
    volverAlBoton.current = true
    setAbierto(false)
  }, [])

  async function enviar(contenido: string) {
    const limpio = contenido.trim()
    if (!limpio || pensando) return
    const turno: Turno = { clave: refSiguiente.current++, rol: 'usuario', texto: limpio.slice(0, MAX_CARACTERES) }
    const historial = [...turnos, turno]
    setTurnos(historial)
    setTexto('')
    setError(null)
    setPensando(true)
    const epoca = refEpoca.current
    const r = await preguntarAlAsistente(historial.slice(-MAX_MENSAJES).map(({ rol, texto: t }) => ({ rol, texto: t })))
    if (!refVivo.current || epoca !== refEpoca.current) return
    setPensando(false)
    if (r.ok) {
      setTurnos((t) => [...t, { clave: refSiguiente.current++, rol: 'asistente', texto: r.respuesta, citados: r.reportesCitados }])
    } else {
      // Se devuelve la pregunta al campo para poder reintentar sin reescribir.
      setTurnos((t) => t.filter((x) => x.clave !== turno.clave))
      setTexto(turno.texto)
      setError(r.mensaje)
      refCampo.current?.focus()
    }
  }

  function nuevaConversacion() {
    refEpoca.current++
    setTurnos([])
    setTexto('')
    setError(null)
    setPensando(false)
    refCampo.current?.focus()
  }

  function alTeclear(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void enviar(texto)
    }
  }

  function alTeclearPanel(e: KeyboardEvent<HTMLElement>) {
    if (e.key === 'Escape') {
      // Cierra solo el chat, no la ficha que pueda estar abierta detrás.
      e.nativeEvent.stopPropagation()
      cerrar()
    }
  }

  const claseRaiz = fichaAbierta ? 'pn-as pn-as-con-ficha' : 'pn-as'

  return (
    <div className={claseRaiz}>
      {!abierto && (
        <button ref={refBoton} type="button" className="pn-as-fab" onClick={() => setAbierto(true)} aria-haspopup="dialog">
          <Sparkle size={22} weight="duotone" aria-hidden="true" />
          <span>Asistente</span>
        </button>
      )}

      {abierto && (
        <section className="pn-as-panel" role="dialog" aria-labelledby={idTitulo} onKeyDown={alTeclearPanel}>
          <header className="pn-as-cab">
            <h2 id={idTitulo}>
              <Sparkle size={20} weight="duotone" aria-hidden="true" />
              <span>Asistente del panel · IA</span>
            </h2>
            <button type="button" className="pn-icon-btn" onClick={cerrar} aria-label="Cerrar el asistente">
              <X size={20} weight="bold" aria-hidden="true" />
            </button>
          </header>
          <p className="pn-as-aviso">Asistente con IA (NVIDIA Nemotron). Puede equivocarse: verifica en la ficha del reporte. No puede validar ni rechazar reportes.</p>

          <div className="pn-as-lista-msgs" ref={refLista} role="log" aria-label="Conversación con el asistente">
            {turnos.length === 0 && (
              <div className="pn-as-inicio">
                <p>Pregúntame por los reportes cargados o por cómo usar el panel.</p>
                <ul className="pn-as-sugerencias" aria-label="Preguntas sugeridas">
                  {SUGERENCIAS.map((s) => (
                    <li key={s}>
                      <button type="button" className="pn-as-sugerencia" onClick={() => void enviar(s)} disabled={pensando}>
                        {s}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {turnos.map((t) =>
              t.rol === 'usuario' ? (
                <div key={t.clave} className="pn-as-msg pn-as-msg-usuario">
                  <span className="pn-as-sr">Tú: </span>
                  {t.texto}
                </div>
              ) : (
                <div key={t.clave} className="pn-as-msg pn-as-msg-asistente">
                  <span className="pn-as-sr">Asistente: </span>
                  <Markdown texto={t.texto} />
                  {t.citados && t.citados.length > 0 && (
                    <ul className="pn-as-citas" aria-label="Reportes citados">
                      {t.citados.map((id) => {
                        const existe = idsConocidos.has(id)
                        return (
                          <li key={id}>
                            <button
                              type="button"
                              className="pn-as-cita"
                              disabled={!existe}
                              title={existe ? 'Abrir la ficha de este reporte' : 'Este reporte no está en los datos cargados'}
                              onClick={() => onVerReporte(id)}
                            >
                              <FileMagnifyingGlass size={18} weight="duotone" aria-hidden="true" />
                              Ver reporte {idCorto(id)}
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              ),
            )}

            <div className="pn-as-estado" role="status" aria-live="polite">
              {pensando && (
                <span className="pn-as-pensando">
                  <span className="pn-as-puntos" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  Pensando…
                </span>
              )}
            </div>
          </div>

          {error && (
            <p className="pn-as-error" role="alert" id={idError}>
              {error}
            </p>
          )}

          <form
            className="pn-as-form"
            onSubmit={(e) => {
              e.preventDefault()
              void enviar(texto)
            }}
          >
            <div className="pn-as-entrada">
              <label className="pn-as-sr" htmlFor={`${idTitulo}-campo`}>
                Escribe tu pregunta
              </label>
              <textarea
                id={`${idTitulo}-campo`}
                ref={refCampo}
                className="pn-as-campo"
                value={texto}
                maxLength={MAX_CARACTERES}
                rows={2}
                placeholder="Escribe tu pregunta…"
                onChange={(e) => setTexto(e.target.value)}
                onKeyDown={alTeclear}
                aria-describedby={error ? idError : undefined}
              />
              <button type="submit" className="pn-btn-primario pn-as-enviar" disabled={pensando || texto.trim() === ''} aria-label="Enviar pregunta">
                <PaperPlaneRight size={20} weight="fill" aria-hidden="true" />
              </button>
            </div>
            <div className="pn-as-pie">
              <span className="pn-as-contador" aria-live="off">
                {texto.length}/{MAX_CARACTERES.toLocaleString('es-CO')}
              </span>
              <button type="button" className="pn-as-nueva" onClick={nuevaConversacion} disabled={turnos.length === 0 && !pensando && !error && texto === ''}>
                <ArrowsClockwise size={18} weight="bold" aria-hidden="true" />
                Nueva conversación
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  )
}
