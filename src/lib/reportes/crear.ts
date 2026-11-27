import { GRUPO_REGEX, rutaFoto, type CodigoCategoria, type CrearReporteArgs } from '../contrato'
import { encolar, procesarEntrada } from './cola'
import { generarCodigo, guardarMiReporte, nuevoIdReporte, obtenerDispositivoId } from './identidad'
import type { EntradaCola, FotoProcesada, Punto, ResultadoEnvio } from './tipos'

export const NOTA_MAX = 500

export interface DatosReporte {
  categoria: CodigoCategoria
  nota: string
  punto: Punto
  foto: FotoProcesada | null
  observadoEn: string
  grupo: string
}

/** Devuelve el código en mayúsculas, null si está vacío, o undefined si no es válido. */
export function normalizarGrupo(texto: string): string | null | undefined {
  const g = texto.trim().toUpperCase()
  if (g === '') return null
  return GRUPO_REGEX.test(g) ? g : undefined
}

const redondear = (n: number, decimales: number) => Number(n.toFixed(decimales))

/** Guarda SIEMPRE primero en la cola local y después intenta enviar. */
export async function crearYEnviar(d: DatosReporte): Promise<{ id: string; codigo: string; resultado: ResultadoEnvio }> {
  const grupo = normalizarGrupo(d.grupo)
  if (grupo === undefined) throw new Error('El código de colegio o grupo no es válido.')
  const id = nuevoIdReporte()
  const codigo = generarCodigo()
  const nota = d.nota.trim().slice(0, NOTA_MAX)
  const args: CrearReporteArgs = {
    p_id: id,
    p_codigo: codigo,
    p_categoria: d.categoria,
    p_nota: nota === '' ? null : nota,
    p_lon: redondear(d.punto.lon, 6),
    p_lat: redondear(d.punto.lat, 6),
    p_precision_m: d.punto.precision === null ? null : redondear(d.punto.precision, 1),
    p_origen: d.punto.origen,
    p_foto_path: d.foto ? rutaFoto(id) : null,
    p_dispositivo: obtenerDispositivoId(),
    p_observado_en: d.observadoEn,
    p_foto_sha256: d.foto ? d.foto.sha256 : null,
    p_grupo_codigo: grupo,
  }
  const entrada: EntradaCola = {
    id,
    args,
    foto: d.foto ? d.foto.blob : null,
    creadoLocal: new Date().toISOString(),
    fotoSubida: false,
    intentos: 0,
    estado: 'pendiente',
    ultimoError: null,
    proximoIntento: 0,
  }
  await encolar(entrada)
  guardarMiReporte(codigo, id, d.categoria)
  const resultado = await procesarEntrada(id, true)
  return { id, codigo, resultado }
}
