/** Escena común (cámara fija, luz ambiental y direccional) para el visor y las miniaturas. */
import { AmbientLight, Box3, DirectionalLight, Group, PerspectiveCamera, PMREMGenerator, Scene, Vector3, type Object3D, type WebGLRenderer, type WebGLRenderTarget } from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

export interface EscenaEspecie {
  scene: Scene
  camera: PerspectiveCamera
  /** Grupo que gira; contiene el modelo ya centrado y escalado. */
  pivote: Group
}

const ALTO_UTIL = 2.5
const DIST = 5.0
const ALTURA_CAMARA = 2.2
const FOV = 35

export function crearEscena(modelo: Object3D, anguloInicial = 0.6, aspecto = 1, texturizado = false): EscenaEspecie {
  const caja = new Box3().setFromObject(modelo)
  const centro = caja.getCenter(new Vector3())
  const tam = caja.getSize(new Vector3())
  // Escala: que quepa en alto y que al girar no se salga a los lados.
  const alcance = Math.hypot(tam.x, tam.z) / 2
  const anchoVisible = 2 * Math.hypot(DIST, ALTURA_CAMARA) * Math.tan((FOV / 2) * (Math.PI / 180)) * aspecto
  const k = Math.min(ALTO_UTIL / Math.max(tam.y, 0.001), (anchoVisible * 0.34) / Math.max(alcance, 0.001))
  const interior = new Group()
  interior.add(modelo)
  interior.position.copy(centro).negate()
  const pivote = new Group()
  pivote.add(interior)
  pivote.scale.setScalar(k)
  pivote.rotation.y = anguloInicial

  const scene = new Scene()
  scene.add(pivote)
  if (!texturizado) {
    scene.add(new AmbientLight(0xffffff, 1.1))
    const sol = new DirectionalLight(0xffffff, 2.2)
    sol.position.set(3, 5, 4)
    scene.add(sol)
    const relleno = new DirectionalLight(0xbfd9ff, 0.7)
    relleno.position.set(-4, 1, -3)
    scene.add(relleno)
  }

  const camera = new PerspectiveCamera(FOV, aspecto, 0.1, 50)
  camera.position.set(0, ALTURA_CAMARA, DIST)
  camera.lookAt(0, 0, 0)
  return { scene, camera, pivote }
}

/** Entorno de luz suave para modelos con textura (GLB). Quien lo crea debe llamar a dispose() en el resultado. */
export function crearEntorno(renderer: WebGLRenderer): WebGLRenderTarget {
  const sala = new RoomEnvironment()
  const generador = new PMREMGenerator(renderer)
  try {
    return generador.fromScene(sala, 0.04)
  } finally {
    generador.dispose()
    sala.dispose()
  }
}
