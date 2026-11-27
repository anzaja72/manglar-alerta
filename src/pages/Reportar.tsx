import './reportar.css'
import { Camera, MagnifyingGlass, PaperPlaneTilt, type Icon } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import AvisoPunto from '../components/reporte/AvisoPunto'
import ColaPendientes from '../components/reporte/ColaPendientes'
import MarcoCra from '../components/reporte/MarcoCra'
import PantallaExito from '../components/reporte/PantallaExito'
import PasoCategoria from '../components/reporte/PasoCategoria'
import Pasos from '../components/reporte/Pasos'
import PasoFoto from '../components/reporte/PasoFoto'
import PasoNota from '../components/reporte/PasoNota'
import UbicacionAuto from '../components/reporte/UbicacionAuto'
import type { CodigoCategoria } from '../lib/contrato'
import { especiePorId, notaConEspecie } from '../lib/especies/catalogo'
import { crearYEnviar, normalizarGrupo } from '../lib/reportes/crear'
import { dentroDelAtlantico, MENSAJE_FUERA_DEL_ATLANTICO, textoPrecision } from '../lib/reportes/geo'
import type { FotoProcesada, ResultadoEnvio } from '../lib/reportes/tipos'
import { useCategorias } from '../lib/reportes/useCategorias'
import { useCola, type EstadoCola } from '../lib/reportes/useCola'
import { PRECISION_OK_M, useGps } from '../lib/reportes/useGps'

const TITULOS = ['¿Qué viste?', 'Foto', 'Enviar'] as const
const ICONOS: Icon[] = [MagnifyingGlass, Camera, PaperPlaneTilt]

interface Exito {
  id: string
  codigo: string
  resultado: ResultadoEnvio
}

type Gps = ReturnType<typeof useGps>

interface PropsFlujo {
  cola: EstadoCola
  gps: Gps
  onOtro: () => void
  onTerminado: () => void
}

function Flujo({ cola, gps, onOtro, onTerminado }: PropsFlujo) {
  const categorias = useCategorias()
  const [paso, setPaso] = useState(0)
  const [categoria, setCategoria] = useState<CodigoCategoria | null>(null)
  const [especie, setEspecie] = useState<string | null>(null)
  const [foto, setFoto] = useState<FotoProcesada | null>(null)
  const [observadoEn, setObservadoEn] = useState<string | null>(null)
  const [afinando, setAfinando] = useState(false)
  const [nota, setNota] = useState('')
  const [grupo, setGrupo] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState<Exito | null>(null)
  const titulo = useRef<HTMLHeadingElement>(null)

  const { estado: estadoGps, mejor, reintentar, obtenerLectura } = gps

  useEffect(() => {
    titulo.current?.focus()
  }, [paso])

  const grupoValido = normalizarGrupo(grupo) !== undefined
  const sinPermiso = estadoGps === 'denegado' || estadoGps === 'no_disponible' || estadoGps === 'no_soportado'
  const fueraDelAtlantico = mejor !== null && !dentroDelAtlantico(mejor.lat, mejor.lon)

  const Icono = ICONOS[paso]
  const ultimo = TITULOS.length - 1
  const puedeSeguir = paso === 0 ? categoria !== null : true

  function alElegirFoto(f: FotoProcesada | null) {
    setFoto(f)
    if (f) setObservadoEn(new Date().toISOString())
  }

  async function enviar() {
    if (!categoria || !grupoValido || sinPermiso || fueraDelAtlantico) return
    setEnviando(true)
    setError(null)
    try {
      const mejorActual = mejor
      setAfinando(mejorActual === null || mejorActual.precision > PRECISION_OK_M)
      const lectura = await obtenerLectura()
      setAfinando(false)
      if (!lectura) {
        setError('No pudimos obtener tu ubicación. Sal a un lugar abierto y vuelve a intentarlo.')
        return
      }
      if (!dentroDelAtlantico(lectura.lat, lectura.lon)) {
        setError(MENSAJE_FUERA_DEL_ATLANTICO)
        return
      }
      const resultado = await crearYEnviar({
          categoria,
          nota: notaConEspecie(especiePorId(especie), nota),
          punto: { lat: lectura.lat, lon: lectura.lon, precision: lectura.precision, origen: 'gps' },
          foto,
          observadoEn: foto && observadoEn ? observadoEn : new Date(lectura.timestamp).toISOString(),
          grupo,
        })
      setExito(resultado)
      onTerminado()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No pudimos guardar tu reporte. Inténtalo de nuevo.')
    } finally {
      setAfinando(false)
      setEnviando(false)
    }
  }

  if (exito) return <PantallaExito {...exito} cola={cola} onOtro={onOtro} />

  return (
    <form
      className="rep-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (paso === ultimo) void enviar()
        else if (puedeSeguir) setPaso(paso + 1)
      }}
      noValidate
    >
      <Pasos actual={paso} />
      <p className="rep-senal">Anónimo · Si pierdes la señal, se envía solo al volver</p>
      <section className="rep-tarjeta" aria-labelledby="rep-paso-titulo">
        <div className="rep-banda">
          <span className="rep-icono-circulo rep-icono-banda" aria-hidden="true">
            <Icono size={26} weight="duotone" aria-hidden="true" />
          </span>
          <h2 id="rep-paso-titulo" className="rep-banda-titulo" tabIndex={-1} ref={titulo}>
            {TITULOS[paso]}
          </h2>
        </div>
        <div className="rep-tarjeta-cuerpo">
      {paso === 0 && <PasoCategoria
          categorias={categorias}
          valor={categoria}
          onCambio={(c) => {
            if (c !== categoria) setEspecie(null)
            setCategoria(c)
          }}
          especie={especie}
          onEspecie={setEspecie}
        />}
      {paso === 1 && <PasoFoto foto={foto} onFoto={alElegirFoto} />}
      {paso === 2 && (
        <>
          <UbicacionAuto estado={estadoGps} lectura={mejor} onReintentar={reintentar} />
          <PasoNota nota={nota} grupo={grupo} onNota={setNota} onGrupo={setGrupo} />
        </>
      )}

      {error && (
        <p role="alert" className="rep-error">
          {error}
        </p>
      )}
        </div>
      </section>

      <div className="rep-navegacion">
        {paso > 0 && (
          <button type="button" className="rep-boton rep-boton-secundario" onClick={() => setPaso(paso - 1)} disabled={enviando}>
            Atrás
          </button>
        )}
        {paso === 1 && !foto && (
          <button type="button" className="rep-boton rep-boton-secundario" onClick={() => setPaso(2)}>
            Continuar sin foto
          </button>
        )}
        <button
          type="submit"
          className={`rep-boton ${paso === TITULOS.length - 1 ? 'rep-boton-confirmar' : 'rep-boton-primario'}`}
          disabled={!puedeSeguir || enviando || (paso === ultimo && (!grupoValido || sinPermiso || fueraDelAtlantico))}
        >
          {paso === ultimo
            ? afinando
              ? `Afinando tu ubicación…${mejor ? ` ${textoPrecision(mejor.precision)}` : ''}`
              : enviando
                ? 'Enviando…'
                : 'Enviar reporte'
            : 'Siguiente'}
        </button>
      </div>
      {paso === ultimo && (
        <p className="rep-privacidad">Tu reporte es anónimo: no pedimos ni guardamos tu nombre ni tu número.</p>
      )}
    </form>
  )
}

export default function Reportar() {
  const cola = useCola()
  const [intento, setIntento] = useState(0)
  const [gpsActivo, setGpsActivo] = useState(true)
  const gps = useGps(gpsActivo)

  return (
    <MarcoCra>
      <AvisoPunto />
      <ColaPendientes cola={cola} />
      <Flujo
        key={intento}
        cola={cola}
        gps={gps}
        onTerminado={() => setGpsActivo(false)}
        onOtro={() => {
          setIntento(intento + 1)
          setGpsActivo(true)
          gps.reintentar()
        }}
      />
    </MarcoCra>
  )
}
