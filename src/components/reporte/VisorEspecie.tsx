import { useEffect, useRef } from 'react'
import { NeutralToneMapping, WebGLRenderer, type Group } from 'three'
import { cargarGlb } from '../../lib/especies/cargaGlb'
import { especiePorId } from '../../lib/especies/catalogo'
import { crearEntorno, crearEscena, type EscenaEspecie } from '../../lib/especies/escena'
import { crearModelo, liberarModelo } from '../../lib/especies/modelos3d'

interface Props {
  especieId: string
  /** Se llama si WebGL no está disponible o falla; el padre muestra el respaldo. */
  onFallo: () => void
}

/** Canvas de three con cámara fija y rotación lenta; se detiene mientras el dedo arrastra. */
export default function VisorEspecie({ especieId, onFallo }: Props) {
  const contenedor = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = contenedor.current
    if (!el) return
    let vigente = true
    let visor: ReturnType<typeof montarVisor> | undefined

    // Se muestra enseguida el modelo procedural; si la especie tiene GLB, lo reemplaza cuando termina de cargar.
    const procedural = crearModelo(especieId)
    if (!procedural) {
      onFallo()
      return
    }
    try {
      visor = montarVisor(el, procedural, onFallo)
    } catch {
      onFallo()
      return
    }
    const url = especiePorId(especieId)?.glb
    if (url) {
      cargarGlb(url)
        .then((glb) => {
          if (!vigente || !visor) {
            liberarModelo(glb)
            return
          }
          try {
            visor.reemplazar(glb)
          } catch {
            // Si no se puede mostrar el GLB, se queda el procedural.
          }
        })
        .catch(() => undefined)
    }
    return () => {
      vigente = false
      visor?.limpiar()
    }
  }, [especieId, onFallo])

  return <div ref={contenedor} className="rep-visor" />
}

function montarVisor(el: HTMLDivElement, modeloInicial: Group, onFallo: () => void) {
  let renderer: WebGLRenderer
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true })
  } catch (error) {
    liberarModelo(modeloInicial)
    throw error
  }
  const aspectoInicial = () => (el.clientWidth && el.clientHeight ? el.clientWidth / el.clientHeight : 1.7)
  let actual: EscenaEspecie = crearEscena(modeloInicial, 0.6, aspectoInicial())
  let entorno: ReturnType<typeof crearEntorno> | undefined
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  const canvas = renderer.domElement
  canvas.setAttribute('aria-hidden', 'true')
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:pan-y;cursor:grab'
  el.appendChild(canvas)

  /** Cambia el modelo procedural por el GLB (con textura) conservando el giro actual. */
  const reemplazar = (glb: Group) => {
    try {
      entorno ??= crearEntorno(renderer)
      const nueva = crearEscena(glb, actual.pivote.rotation.y, aspectoInicial(), true)
      nueva.scene.environment = entorno.texture
      renderer.toneMapping = NeutralToneMapping
      const vieja = actual
      actual = nueva
      liberarModelo(vieja.pivote)
    } catch (error) {
      liberarModelo(glb)
      throw error
    }
  }

  const ajustar = () => {
    const w = el.clientWidth
    const h = el.clientHeight
    if (w === 0 || h === 0) return
    renderer.setSize(w, h, false)
    actual.camera.aspect = w / h
    actual.camera.updateProjectionMatrix()
  }
  ajustar()
  const observador = new ResizeObserver(ajustar)
  observador.observe(el)

  const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  let arrastrando = false
  let ultimoX = 0
  const alBajar = (e: PointerEvent) => {
    arrastrando = true
    ultimoX = e.clientX
    canvas.setPointerCapture(e.pointerId)
    canvas.style.cursor = 'grabbing'
  }
  const alMover = (e: PointerEvent) => {
    if (!arrastrando) return
    actual.pivote.rotation.y += (e.clientX - ultimoX) * 0.012
    ultimoX = e.clientX
  }
  const alSoltar = () => {
    arrastrando = false
    canvas.style.cursor = 'grab'
  }
  const alPerder = (e: Event) => {
    e.preventDefault()
    onFallo()
  }
  canvas.addEventListener('pointerdown', alBajar)
  canvas.addEventListener('pointermove', alMover)
  canvas.addEventListener('pointerup', alSoltar)
  canvas.addEventListener('pointercancel', alSoltar)
  canvas.addEventListener('webglcontextlost', alPerder)

  let cuadro = 0
  let antes = performance.now()
  const bucle = (ahora: number) => {
    const dt = Math.min((ahora - antes) / 1000, 0.1)
    antes = ahora
    if (!arrastrando && !quieto) actual.pivote.rotation.y += dt * 0.6
    renderer.render(actual.scene, actual.camera)
    cuadro = requestAnimationFrame(bucle)
  }
  cuadro = requestAnimationFrame(bucle)

  const limpiar = () => {
    cancelAnimationFrame(cuadro)
    observador.disconnect()
    canvas.removeEventListener('pointerdown', alBajar)
    canvas.removeEventListener('pointermove', alMover)
    canvas.removeEventListener('pointerup', alSoltar)
    canvas.removeEventListener('pointercancel', alSoltar)
    canvas.removeEventListener('webglcontextlost', alPerder)
    liberarModelo(actual.pivote)
    entorno?.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
    canvas.remove()
  }
  return { reemplazar, limpiar }
}
