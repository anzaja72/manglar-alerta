import './reportar.css'
import { useCallback, useEffect, useState } from 'react'
import { ClipboardText } from '@phosphor-icons/react'
import { Link, useParams } from 'react-router-dom'
import BuscadorCodigo from '../components/reporte/BuscadorCodigo'
import ColaPendientes from '../components/reporte/ColaPendientes'
import LineaTiempo from '../components/reporte/LineaTiempo'
import MarcoCra from '../components/reporte/MarcoCra'
import ListaMisReportes from '../components/reporte/ListaMisReportes'
import { CODIGO_REGEX, RPC, type ConsultaReporte } from '../lib/contrato'
import { agruparCodigo, normalizarCodigo } from '../lib/reportes/identidad'
import { useCola } from '../lib/reportes/useCola'
import { supabase } from '../lib/supabase'

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'ok'; consulta: ConsultaReporte }
  | { tipo: 'no_existe' }
  | { tipo: 'error'; mensaje: string }

function comoConsulta(datos: unknown): ConsultaReporte | null {
  const d = Array.isArray(datos) ? datos[0] : datos
  if (typeof d !== 'object' || d === null) return null
  const c = d as Partial<ConsultaReporte>
  if (typeof c.estado !== 'string' || typeof c.creado_en !== 'string') return null
  return { ...(c as ConsultaReporte), historial: Array.isArray(c.historial) ? c.historial : [] }
}

function Consulta({ codigo, enCola }: { codigo: string; enCola: boolean }) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' })
  const [intento, setIntento] = useState(0)

  const consultar = useCallback(async () => {
    try {
      const { data, error } = await supabase.rpc(RPC.consultar, { p_codigo: codigo })
      if (error) return { tipo: 'error', mensaje: 'No pudimos consultar el estado ahora. Revisa tu conexión e inténtalo de nuevo.' } as const
      const consulta = comoConsulta(data)
      return consulta ? ({ tipo: 'ok', consulta } as const) : ({ tipo: 'no_existe' } as const)
    } catch {
      return { tipo: 'error', mensaje: 'No pudimos consultar el estado ahora. Revisa tu conexión e inténtalo de nuevo.' } as const
    }
  }, [codigo])

  useEffect(() => {
    let vigente = true
    void consultar().then((r) => {
      if (vigente) setEstado(r)
    })
    return () => {
      vigente = false
    }
  }, [consultar, intento])

  return (
    <section className="rep-bloque" aria-live="polite" aria-busy={estado.tipo === 'cargando'}>
      <p>
        Código: <strong className="rep-codigo-chico">{agruparCodigo(codigo)}</strong>
      </p>
      {estado.tipo === 'cargando' && <p>Buscando tu reporte…</p>}
      {estado.tipo === 'no_existe' &&
        (enCola ? (
          <p className="rep-aviso">Tu reporte todavía no se ha enviado. Está guardado en tu celular y se enviará cuando tengas señal.</p>
        ) : (
          <p className="rep-aviso">No encontramos ese código. Revisa que esté bien escrito.</p>
        ))}
      {estado.tipo === 'error' && (
        <>
          <p role="alert" className="rep-error">
            {estado.mensaje}
          </p>
          <button
            type="button"
            className="rep-boton rep-boton-secundario"
            onClick={() => {
              setEstado({ tipo: 'cargando' })
              setIntento(intento + 1)
            }}
          >
            Reintentar
          </button>
        </>
      )}
      {estado.tipo === 'ok' && (
        <>
          <p>
            Categoría: <strong>{estado.consulta.categoria_nombre}</strong>
          </p>
          <LineaTiempo consulta={estado.consulta} />
          {estado.consulta.decision_nota && (
            <div className="rep-respuesta">
              <h3 className="rep-subtitulo">Respuesta de la CRA</h3>
              <p>{estado.consulta.decision_nota}</p>
            </div>
          )}
        </>
      )}
    </section>
  )
}

export default function Seguimiento() {
  const { codigo: parametro } = useParams()
  const cola = useCola()
  const codigo = parametro ? normalizarCodigo(parametro) : ''
  const valido = CODIGO_REGEX.test(codigo)
  const enCola = cola.entradas.some((e) => e.args.p_codigo === codigo)

  return (
    <MarcoCra>
      <section className="rep-tarjeta" aria-labelledby="rep-seg-titulo">
        <div className="rep-banda">
          <span className="rep-icono-circulo rep-icono-banda" aria-hidden="true">
            <ClipboardText size={26} weight="duotone" aria-hidden="true" />
          </span>
          <h1 id="rep-seg-titulo" className="rep-banda-titulo">
            Seguimiento de tu reporte
          </h1>
        </div>
        <div className="rep-tarjeta-cuerpo">
          <BuscadorCodigo key={codigo} inicial={codigo} />
        </div>
      </section>
      {codigo !== '' && !valido && (
        <p role="alert" className="rep-error">
          Ese código no tiene el formato correcto. Debe tener 10 letras y números.
        </p>
      )}
      {valido && <Consulta key={codigo} codigo={codigo} enCola={enCola} />}
      <ColaPendientes cola={cola} detalle />
      <ListaMisReportes version={cola.entradas.length} />
      <Link to="/reportar" className="rep-boton rep-boton-primario">
        Hacer un reporte nuevo
      </Link>
    </MarcoCra>
  )
}
