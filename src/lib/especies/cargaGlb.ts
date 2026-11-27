/** Carga de modelos GLB reales. Solo se importa desde el chunk perezoso de three (visor y miniaturas). */
import type { Group } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const descargas = new Map<string, Promise<ArrayBuffer>>()

/** Una sola petición por archivo, aunque lo pidan el visor y las miniaturas. Si falla, se puede reintentar. */
function descargar(url: string): Promise<ArrayBuffer> {
  let p = descargas.get(url)
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`No se pudo descargar ${url} (${r.status})`)
      return r.arrayBuffer()
    })
    p.catch(() => descargas.delete(url))
    descargas.set(url, p)
  }
  return p
}

/** Devuelve una escena nueva en cada llamada; quien la pide debe liberarla con liberarModelo. */
export async function cargarGlb(url: string): Promise<Group> {
  const datos = await descargar(url)
  const gltf = await new GLTFLoader().parseAsync(datos.slice(0), '')
  return gltf.scene
}
