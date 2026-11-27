import { CheckCircle, Copy, FloppyDisk, Warning } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Link } from 'react-router-dom'
import AyudaComunidad from './AyudaComunidad'
import EspecieDelManglar from './EspecieDelManglar'
import { respuestaDe } from '../../lib/reportes/cola'
import { agruparCodigo } from '../../lib/reportes/identidad'
import type { ResultadoEnvio } from '../../lib/reportes/tipos'
import type { EstadoCola } from '../../lib/reportes/useCola'

interface Props {
  id: string
  codigo: string
  resultado: ResultadoEnvio
  cola: EstadoCola
  onOtro: () => void
}

function mensajeManglar(dentro: boolean, distancia: number | null): string {
  if (dentro) return 'Tu reporte está dentro del manglar.'
  if (distancia !== null) return `Tu reporte está a ${Math.round(distancia)} m del manglar.`
  return 'Tu reporte quedó registrado fuera del manglar que tenemos mapeado.'
}

export default function PantallaExito({ id, codigo, resultado, cola, onOtro }: Props) {
  const [qr, setQr] = useState<string | null>(null)
  const [copiado, setCopiado] = useState<'si' | 'no' | null>(null)
  const enlace = `${location.origin}/seguimiento/${codigo}`

  useEffect(() => {
    let vigente = true
    QRCode.toDataURL(enlace, { margin: 1, width: 240 })
      .then((url) => {
        if (vigente) setQr(url)
      })
      .catch(() => {
        if (vigente) setQr(null)
      })
    return () => {
      vigente = false
    }
  }, [enlace])

  const entrada = cola.entradas.find((e) => e.id === id)
  const rechazado = entrada?.estado === 'rechazado' || resultado.tipo === 'rechazado'
  const respuesta = respuestaDe(id) ?? (resultado.tipo === 'enviado' ? resultado.respuesta : null)
  const enviado = !rechazado && (resultado.tipo === 'enviado' || (!entrada && respuesta !== null && respuesta !== undefined))

  async function copiar() {
    try {
      await navigator.clipboard.writeText(codigo)
      setCopiado('si')
    } catch {
      setCopiado('no')
    }
  }

  return (
    <div className="rep-exito">
      <section className="rep-tarjeta rep-tarjeta-exito">
        <div className={`rep-banda${rechazado ? ' rep-banda-alerta' : ' rep-banda-verde'}`}>
          <span className="rep-icono-circulo rep-icono-banda" aria-hidden="true">
            {rechazado ? <Warning size={26} weight="duotone" aria-hidden="true" /> : enviado ? <CheckCircle size={26} weight="duotone" aria-hidden="true" /> : <FloppyDisk size={26} weight="duotone" aria-hidden="true" />}
          </span>
          <h2 className="rep-banda-titulo" tabIndex={-1}>
            {rechazado ? 'No pudimos enviar tu reporte' : enviado ? '¡Gracias! Tu reporte llegó a la CRA' : '¡Gracias! Guardamos tu reporte'}
          </h2>
        </div>
        <div className="rep-tarjeta-cuerpo">
          {rechazado ? (
            <>
              <p role="alert" className="rep-error">
                {entrada?.ultimoError ?? (resultado.tipo === 'rechazado' ? resultado.mensaje : 'El servidor no aceptó el reporte.')}
              </p>
              <p>Revisa los datos e inténtalo de nuevo con un reporte nuevo.</p>
            </>
          ) : enviado ? (
            respuesta && <p>{mensajeManglar(respuesta.dentro_manglar, respuesta.distancia_borde_m)}</p>
          ) : (
            <>
              <p role="status" className="rep-aviso">
                Guardado en tu celular. Se enviará solo cuando tengas señal.
              </p>
              {resultado.tipo === 'pendiente' && resultado.mensaje && <p className="rep-ayuda">{resultado.mensaje}</p>}
            </>
          )}

          {!rechazado && (
            <>
              <p>Tu código de seguimiento:</p>
              <p className="rep-codigo">
                <span aria-hidden="true">{agruparCodigo(codigo)}</span>
                <span className="rep-sr">{codigo.split('').join(' ')}</span>
              </p>
              <button type="button" className="rep-boton rep-boton-secundario" onClick={() => void copiar()}>
                <Copy size={20} weight="bold" aria-hidden="true" /> Copiar código
              </button>
              <p role="status" className="rep-ayuda">
                {copiado === 'si' && 'Código copiado.'}
                {copiado === 'no' && 'No se pudo copiar. Anótalo o toma una captura de pantalla.'}
              </p>
              {qr && (
                <figure className="rep-qr">
                  <img src={qr} width={240} height={240} alt="Código QR para ver el estado de tu reporte" />
                  <figcaption>Escanéalo para ver el estado de tu reporte.</figcaption>
                </figure>
              )}
              <Link to={`/seguimiento/${codigo}`} className="rep-boton rep-boton-secundario">
                Ver el estado de mi reporte
              </Link>
            </>
          )}
        </div>
      </section>

      {!rechazado && (
        <>
          <EspecieDelManglar />
          <AyudaComunidad />
        </>
      )}

      <button type="button" className="rep-boton rep-boton-primario" onClick={onOtro}>
        Hacer otro reporte
      </button>
    </div>
  )
}
