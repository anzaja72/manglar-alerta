/** Miniaturas estáticas de cada modelo: un solo renderer temporal que se libera al terminar (evita un contexto WebGL por tarjeta). */
import { NeutralToneMapping, WebGLRenderer } from 'three'
import { cargarGlb } from './cargaGlb'
import { especiePorId } from './catalogo'
import { crearEntorno, crearEscena } from './escena'
import { crearModelo, liberarModelo } from './modelos3d'

/**
 * Dibuja primero las miniaturas procedurales y las entrega con alActualizar; después descarga los GLB de las
 * especies que lo tienen y redibuja solo esas. Si un GLB falla, queda la miniatura procedural.
 * Lanza si WebGL no está disponible.
 */
export async function generarMiniaturas(
  ids: string[],
  alActualizar: (fotos: Record<string, string>) => void,
  vigente: () => boolean,
  lado = 168,
): Promise<void> {
  const canvas = document.createElement('canvas')
  canvas.width = lado
  canvas.height = lado
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(1)
  renderer.setSize(lado, lado, false)
  const salida: Record<string, string> = {}
  let entorno: ReturnType<typeof crearEntorno> | undefined
  try {
    for (const id of ids) {
      const modelo = crearModelo(id)
      if (!modelo) continue
      const e = crearEscena(modelo, 0.7, 1)
      renderer.render(e.scene, e.camera)
      salida[id] = canvas.toDataURL('image/png')
      liberarModelo(e.pivote)
    }
    if (!vigente()) return
    alActualizar({ ...salida })

    const conGlb = ids.flatMap((id) => {
      const url = especiePorId(id)?.glb
      return url ? [{ id, url }] : []
    })
    const cargados = await Promise.allSettled(conGlb.map((g) => cargarGlb(g.url)))
    renderer.toneMapping = NeutralToneMapping
    for (const [i, r] of cargados.entries()) {
      if (r.status !== 'fulfilled') continue
      const modelo = r.value
      if (!vigente()) {
        liberarModelo(modelo)
        continue
      }
      try {
        entorno ??= crearEntorno(renderer)
        const e = crearEscena(modelo, especiePorId(conGlb[i].id)?.giroInicial ?? 0.7, 1, true)
        e.scene.environment = entorno.texture
        renderer.render(e.scene, e.camera)
        salida[conGlb[i].id] = canvas.toDataURL('image/png')
      } finally {
        liberarModelo(modelo)
      }
    }
    if (vigente()) alActualizar({ ...salida })
  } finally {
    entorno?.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
}
