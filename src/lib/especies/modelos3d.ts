/** Modelos 3D procedurales de baja poligonal (sin archivos externos). Cada especie devuelve un THREE.Group. */
import {
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  Texture,
  TorusGeometry,
  Vector3,
} from 'three'

type V3 = [number, number, number]

function material(color: number): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, metalness: 0.02 })
}

function malla(geo: BufferGeometry, color: number, pos: V3, esc: V3 = [1, 1, 1], rot: V3 = [0, 0, 0]): Mesh {
  const m = new Mesh(geo, material(color))
  m.position.set(...pos)
  m.scale.set(...esc)
  m.rotation.set(...rot)
  return m
}

const esfera = (r: number, color: number, pos: V3, esc?: V3, rot?: V3) => malla(new SphereGeometry(r, 12, 8), color, pos, esc, rot)
const cilindro = (rt: number, rb: number, h: number, color: number, pos: V3, rot?: V3) =>
  malla(new CylinderGeometry(rt, rb, h, 10), color, pos, undefined, rot)
const toro = (R: number, t: number, color: number, pos: V3, rot?: V3) => malla(new TorusGeometry(R, t, 6, 14), color, pos, undefined, rot)

const ARRIBA = new Vector3(0, 1, 0)
function orientar(m: Mesh, a: V3, b: V3): Mesh {
  const A = new Vector3(...a)
  const dir = new Vector3(...b).sub(A)
  m.position.copy(A).addScaledVector(dir, 0.5)
  m.quaternion.copy(new Quaternion().setFromUnitVectors(ARRIBA, dir.clone().normalize()))
  return m
}
/** Tronco o varilla de a hacia b; r1 es el radio en a y r2 el radio en b. */
function varilla(a: V3, b: V3, r1: number, r2: number, color: number): Mesh {
  const largo = new Vector3(...b).distanceTo(new Vector3(...a))
  return orientar(new Mesh(new CylinderGeometry(r2, r1, largo, 8), material(color)), a, b)
}
/** Cono con la base en a y la punta en b. */
function punta(a: V3, b: V3, radioBase: number, color: number): Mesh {
  const largo = new Vector3(...b).distanceTo(new Vector3(...a))
  return orientar(new Mesh(new ConeGeometry(radioBase, largo, 8), material(color)), a, b)
}

/** Posiciones repetibles (sin azar) para repartir hojas y frutos. */
function pseudo(i: number, k: number): number {
  const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453
  return x - Math.floor(x)
}

function grupo(...piezas: Mesh[]): Group {
  const g = new Group()
  g.add(...piezas)
  return g
}

function disco(r: number, color: number, y = -0.05): Mesh {
  return cilindro(r, r, 0.1, color, [0, y, 0])
}

/* ---------------- Fauna ---------------- */

function colibriCienaguero(): Group {
  const g = grupo(
    esfera(0.5, 0x2e8b57, [0, 0, 0], [1.5, 0.7, 0.7]),
    esfera(0.42, 0x1f4fd8, [0.5, -0.1, 0], [1, 0.85, 0.9]),
    esfera(0.32, 0x1f4fd8, [0.95, 0.18, 0]),
    esfera(0.22, 0x1c6b52, [0.9, 0.38, 0], [1.2, 0.7, 1]),
    varilla([1.2, 0.18, 0], [2.2, 0.05, 0], 0.07, 0.025, 0x151515),
    esfera(0.06, 0x111111, [1.08, 0.3, 0.22]),
    esfera(0.06, 0x111111, [1.08, 0.3, -0.22]),
    esfera(0.55, 0x3aa56b, [-0.05, 0.4, 0.7], [1.3, 0.12, 0.6], [0.55, 0, 0.1]),
    esfera(0.55, 0x3aa56b, [-0.05, 0.4, -0.7], [1.3, 0.12, 0.6], [-0.55, 0, 0.1]),
    punta([-0.8, -0.05, 0], [-2, -0.3, 0.45], 0.13, 0x1a2b2b),
    punta([-0.8, -0.05, 0], [-2.1, -0.3, 0], 0.13, 0x1a2b2b),
    punta([-0.8, -0.05, 0], [-2, -0.3, -0.45], 0.13, 0x1a2b2b),
  )
  return g
}

function lisa(): Group {
  return grupo(
    esfera(0.6, 0xc9d3da, [0, 0, 0], [2.3, 0.8, 0.55]),
    esfera(0.6, 0x8fa3b0, [0, 0.22, 0], [2.2, 0.4, 0.5]),
    esfera(0.42, 0xc9d3da, [1.3, 0, 0], [1.1, 0.8, 0.6]),
    esfera(0.07, 0x111111, [1.55, 0.14, 0.2]),
    esfera(0.07, 0x111111, [1.55, 0.14, -0.2]),
    punta([-1.3, 0, 0], [-2.1, 0.6, 0], 0.2, 0xd4a52b),
    punta([-1.3, 0, 0], [-2.1, -0.6, 0], 0.2, 0xd4a52b),
    punta([0.3, 0.5, 0], [-0.1, 1.1, 0], 0.17, 0xd4a52b),
    punta([-0.7, 0.42, 0], [-1, 0.85, 0], 0.14, 0xd4a52b),
    punta([0.7, -0.25, 0.28], [0.2, -0.75, 0.55], 0.12, 0xd4a52b),
    punta([0.7, -0.25, -0.28], [0.2, -0.75, -0.55], 0.12, 0xd4a52b),
    toro(0.4, 0.035, 0x9fb0ba, [0.9, 0, 0], [0, Math.PI / 2, 0]),
    toro(0.45, 0.035, 0x9fb0ba, [0.2, 0, 0], [0, Math.PI / 2, 0]),
  )
}

function cangrejoAzul(): Group {
  const pieza: Mesh[] = [
    esfera(0.9, 0x4a62d6, [0, 0, 0], [1.4, 0.55, 1]),
    esfera(0.7, 0x8a8fe6, [0, 0.2, 0], [1.2, 0.35, 0.8]),
    // pinza grande a la derecha y pequeña a la izquierda
    varilla([0.8, 0, 0.7], [1.5, 0.1, 1.2], 0.14, 0.12, 0x6b7ee0),
    esfera(0.5, 0x6b7ee0, [1.7, 0.1, 1.55], [1, 0.7, 0.65]),
    punta([2.05, 0.1, 1.85], [2.3, 0.1, 2.35], 0.17, 0x5568d0),
    varilla([-0.8, 0, 0.7], [-1.4, 0.05, 1.15], 0.1, 0.09, 0x6b7ee0),
    esfera(0.25, 0x6b7ee0, [-1.6, 0.05, 1.4], [1, 0.7, 0.7]),
    punta([-1.8, 0.05, 1.55], [-1.95, 0.05, 1.85], 0.09, 0x5568d0),
    varilla([0.3, 0.35, 0.8], [0.3, 0.8, 0.95], 0.05, 0.05, 0x3a4cb0),
    varilla([-0.3, 0.35, 0.8], [-0.3, 0.8, 0.95], 0.05, 0.05, 0x3a4cb0),
    esfera(0.11, 0xf5f5f5, [0.3, 0.88, 0.97]),
    esfera(0.11, 0xf5f5f5, [-0.3, 0.88, 0.97]),
    esfera(0.05, 0x111111, [0.3, 0.9, 1.07]),
    esfera(0.05, 0x111111, [-0.3, 0.9, 1.07]),
  ]
  for (const lado of [1, -1]) {
    for (const z of [0.35, -0.05, -0.45]) {
      pieza.push(varilla([lado * 1.0, -0.05, z], [lado * 1.9, -0.15, z], 0.08, 0.07, 0x3f55c5))
      pieza.push(varilla([lado * 1.9, -0.15, z], [lado * 2.15, -0.95, z], 0.07, 0.04, 0x3f55c5))
    }
  }
  return grupo(...pieza)
}

function iguanaVerde(): Group {
  const pieza: Mesh[] = [
    esfera(0.55, 0x5aa02c, [0, 0, 0], [1.8, 0.6, 0.6]),
    esfera(0.36, 0x6bb336, [1.5, 0.2, 0], [1.3, 0.8, 0.8]),
    esfera(0.2, 0x8bc34a, [1.35, -0.2, 0], [0.9, 1, 0.8]),
    esfera(0.06, 0x111111, [1.65, 0.33, 0.24]),
    esfera(0.06, 0x111111, [1.65, 0.33, -0.24]),
    // patas
    varilla([0.6, -0.2, 0.3], [0.95, -0.6, 0.7], 0.1, 0.07, 0x4c8a22),
    varilla([0.6, -0.2, -0.3], [0.95, -0.6, -0.7], 0.1, 0.07, 0x4c8a22),
    varilla([-0.6, -0.2, 0.3], [-0.95, -0.6, 0.7], 0.1, 0.07, 0x4c8a22),
    varilla([-0.6, -0.2, -0.3], [-0.95, -0.6, -0.7], 0.1, 0.07, 0x4c8a22),
  ]
  // cresta de espinas en el lomo
  for (let i = 0; i < 8; i++) {
    const x = 1.0 - i * 0.3
    pieza.push(punta([x, 0.3, 0], [x - 0.05, 0.75, 0], 0.07, 0x2f6a14))
  }
  // cola con anillos alternados que se afina
  for (let i = 0; i < 9; i++) {
    const r = 0.3 * (1 - i / 10)
    const rs = 0.3 * (1 - (i + 1) / 10)
    pieza.push(cilindro(rs, r, 0.34, i % 2 === 0 ? 0x5aa02c : 0x2f6a14, [-1.0 - i * 0.32, -0.12 - i * 0.015, 0], [0, 0, Math.PI / 2]))
  }
  return grupo(...pieza)
}

function mapacheCangrejero(): Group {
  const pieza: Mesh[] = [
    esfera(0.6, 0x8a8f94, [0, 0, 0], [1.5, 0.85, 0.75]),
    esfera(0.46, 0x9aa0a6, [1.15, 0.3, 0]),
    esfera(0.3, 0x161616, [1.45, 0.38, 0], [0.55, 0.38, 1.35]),
    esfera(0.22, 0xe0e0e0, [1.6, 0.2, 0], [1.2, 0.7, 0.8]),
    esfera(0.06, 0x111111, [1.82, 0.22, 0]),
    esfera(0.14, 0x4a4a4a, [1.0, 0.8, 0.28]),
    esfera(0.14, 0x4a4a4a, [1.0, 0.8, -0.28]),
    esfera(0.05, 0xffffff, [1.6, 0.4, 0.2]),
    esfera(0.05, 0xffffff, [1.6, 0.4, -0.2]),
    // patas oscuras
    varilla([0.6, -0.3, 0.3], [0.7, -0.95, 0.3], 0.13, 0.1, 0x3a3a3a),
    varilla([0.6, -0.3, -0.3], [0.7, -0.95, -0.3], 0.13, 0.1, 0x3a3a3a),
    varilla([-0.6, -0.3, 0.3], [-0.7, -0.95, 0.3], 0.13, 0.1, 0x3a3a3a),
    varilla([-0.6, -0.3, -0.3], [-0.7, -0.95, -0.3], 0.13, 0.1, 0x3a3a3a),
  ]
  // cola con anillos gris y negro
  for (let i = 0; i < 7; i++) {
    const r = 0.26 * (1 - i / 14)
    pieza.push(cilindro(r, r, 0.3, i % 2 === 0 ? 0x8a8f94 : 0x1c1c1c, [-1.0 - i * 0.28, 0.1 + i * 0.04, 0], [0, 0, Math.PI / 2 - 0.15]))
  }
  return grupo(...pieza)
}

/* ---------------- Flora ---------------- */

function mangleRojo(): Group {
  const pieza: Mesh[] = [disco(1.5, 0x5a4a3a), varilla([0, 0.3, 0], [0, 1.9, 0], 0.2, 0.13, 0x7a4a2b)]
  // raíces zancudas en arco
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3
    const c = Math.cos(a)
    const s = Math.sin(a)
    pieza.push(varilla([0, 1.2, 0], [c * 0.7, 0.9, s * 0.7], 0.08, 0.07, 0x8b5a3c))
    pieza.push(varilla([c * 0.7, 0.9, s * 0.7], [c * 1.25, 0, s * 1.25], 0.07, 0.05, 0x8b5a3c))
  }
  // copa de hojas verdes brillantes
  const verdes = [0x2f8f3a, 0x3fae4a, 0x2a7d34]
  const pos: V3[] = [[0, 2.4, 0], [0.6, 2.1, 0.2], [-0.5, 2.15, 0.3], [0.1, 2.15, -0.6], [0.3, 2.7, 0.2], [-0.3, 2.65, -0.2]]
  pos.forEach((p, i) => pieza.push(esfera(0.55, verdes[i % 3], p, [1, 0.75, 1])))
  return grupo(...pieza)
}

function mangleNegro(): Group {
  const pieza: Mesh[] = [disco(1.7, 0x4a3b2e), varilla([0, 0, 0], [0, 2.2, 0], 0.22, 0.14, 0x8a8a85)]
  pieza.push(varilla([0, 1.7, 0], [0.7, 2.3, 0.2], 0.09, 0.06, 0x8a8a85))
  pieza.push(varilla([0, 1.6, 0], [-0.6, 2.25, -0.2], 0.09, 0.06, 0x8a8a85))
  // hojas ovaladas
  for (let i = 0; i < 16; i++) {
    const a = pseudo(i, 1) * Math.PI * 2
    const r = 0.2 + pseudo(i, 2) * 0.85
    pieza.push(esfera(0.3, i % 3 === 0 ? 0x5c8f5a : 0x3d7a3a, [Math.cos(a) * r, 2.3 + pseudo(i, 3) * 0.6, Math.sin(a) * r], [1.3, 0.35, 0.7], [0, a, 0.2]))
  }
  // neumatóforos: raíces verticales que salen del suelo
  for (let i = 0; i < 16; i++) {
    const a = pseudo(i, 4) * Math.PI * 2
    const r = 0.5 + pseudo(i, 5) * 0.95
    const h = 0.35 + pseudo(i, 6) * 0.35
    pieza.push(varilla([Math.cos(a) * r, 0, Math.sin(a) * r], [Math.cos(a) * r, h, Math.sin(a) * r], 0.045, 0.03, 0x6b5a48))
  }
  return grupo(...pieza)
}

function mangleBlanco(): Group {
  const pieza: Mesh[] = [
    varilla([0, 0, 0], [0, 1.4, 0], 0.2, 0.14, 0xa07850),
    varilla([0, 1.2, 0], [0.8, 2.0, 0.1], 0.1, 0.07, 0xa07850),
    varilla([0, 1.2, 0], [-0.7, 1.95, -0.2], 0.1, 0.07, 0xa07850),
    varilla([0, 1.3, 0], [0.1, 2.2, 0.6], 0.09, 0.06, 0xa07850),
  ]
  // hojas redondeadas
  for (let i = 0; i < 14; i++) {
    const a = pseudo(i, 7) * Math.PI * 2
    const r = 0.2 + pseudo(i, 8) * 0.9
    pieza.push(cilindro(0.34, 0.34, 0.05, i % 2 ? 0x8fbf4f : 0x9ccf5a, [Math.cos(a) * r, 1.9 + pseudo(i, 9) * 0.6, Math.sin(a) * r], [pseudo(i, 10) * 0.6, 0, pseudo(i, 11) * 0.6]))
  }
  // racimos de flores blancas
  for (let k = 0; k < 3; k++) {
    const x = -0.5 + k * 0.55
    pieza.push(varilla([x, 2.35, 0.2], [x, 1.85, 0.5], 0.025, 0.025, 0x7fae45))
    for (let j = 0; j < 5; j++) pieza.push(esfera(0.08, 0xffffff, [x + (j % 2 ? 0.07 : -0.07), 1.85 + j * 0.1, 0.5 + (j % 2 ? 0.05 : -0.05)]))
  }
  return grupo(...pieza)
}

function salicornia(): Group {
  const pieza: Mesh[] = [disco(1.5, 0xd9c9a3)]
  for (let t = 0; t < 7; t++) {
    const a = (t / 7) * Math.PI * 2
    const inc = 0.18 + (t % 3) * 0.08
    const n = 4 + (t % 3)
    const dx = Math.cos(a)
    const dz = Math.sin(a)
    for (let s = 0; s < n; s++) {
      const x = dx * (0.25 + s * inc * 0.55)
      const z = dz * (0.25 + s * inc * 0.55)
      const y = 0.15 + s * 0.34
      pieza.push(cilindro(0.1, 0.1, 0.3, 0x6fbf4a, [x, y + 0.15, z], [dz * inc, 0, -dx * inc]))
      pieza.push(esfera(0.13, 0x4d9a3a, [x, y + 0.33, z], [1, 0.4, 1]))
    }
  }
  return grupo(...pieza)
}

function batis(): Group {
  const pieza: Mesh[] = [disco(1.7, 0xd9c9a3)]
  for (let t = 0; t < 4; t++) {
    const a = (t / 4) * Math.PI * 2 + 0.4
    let p: V3 = [0, 0.1, 0]
    for (let s = 0; s < 4; s++) {
      const b: V3 = [p[0] + Math.cos(a + (s % 2) * 0.35) * 0.4, 0.1 + (s % 2) * 0.08, p[2] + Math.sin(a + (s % 2) * 0.35) * 0.4]
      pieza.push(varilla(p, b, 0.06, 0.055, 0xb5503c))
      pieza.push(esfera(0.07, 0xb5503c, b))
      // hojas carnosas y cortas que miran hacia arriba
      pieza.push(esfera(0.1, 0x9fb04a, [b[0], b[1] + 0.22, b[2]], [0.6, 2.2, 0.6]))
      pieza.push(esfera(0.1, 0xa8b84f, [b[0] + 0.08, b[1] + 0.18, b[2] + 0.07], [0.6, 1.9, 0.6], [0.4, 0, 0.5]))
      p = b
    }
  }
  return grupo(...pieza)
}

function verdolagaDeMar(): Group {
  const pieza: Mesh[] = [disco(1.6, 0xd9c9a3)]
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2
    const r = 0.35 + (i % 2) * 0.45
    pieza.push(varilla([0, 0.1, 0], [Math.cos(a) * r * 0.9, 0.18, Math.sin(a) * r * 0.9], 0.04, 0.035, 0xb86a5a))
    pieza.push(esfera(0.2, i % 3 === 0 ? 0x58b85c : 0x4caf50, [Math.cos(a) * r, 0.25, Math.sin(a) * r], [0.35, 0.25, 1.4], [0, -a + Math.PI / 2, 0]))
  }
  // flores rosas pequeñas
  const flores: V3[] = [[0.2, 0.5, 0.1], [-0.4, 0.5, -0.3], [0.5, 0.45, -0.5]]
  flores.forEach((p) => {
    pieza.push(varilla([p[0], 0.15, p[2]], p, 0.03, 0.025, 0x6aa85a))
    pieza.push(esfera(0.17, 0xe91e8c, [p[0], p[1] + 0.05, p[2]], [1, 0.45, 1]))
    pieza.push(esfera(0.06, 0xfff1a8, [p[0], p[1] + 0.12, p[2]]))
  })
  return grupo(...pieza)
}

function buchonDeAgua(): Group {
  const pieza: Mesh[] = [cilindro(1.7, 1.7, 0.08, 0x3b8fb8, [0, -0.1, 0])]
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    const c = Math.cos(a)
    const s = Math.sin(a)
    // bulbo inflado (flotador) y hoja redonda encima
    pieza.push(esfera(0.34, 0xa3d35a, [c * 0.55, 0.25, s * 0.55], [1, 1.3, 1]))
    pieza.push(cilindro(0.42, 0.42, 0.05, 0x4f9a3a, [c * 0.72, 0.78, s * 0.72], [s * 0.35, 0, -c * 0.35]))
    pieza.push(varilla([c * 0.5, -0.05, s * 0.5], [c * 0.6, -0.8, s * 0.6], 0.025, 0.012, 0x4a3b2e))
  }
  // espiga con flores lila y mancha amarilla
  pieza.push(varilla([0, 0.1, 0], [0, 1.5, 0], 0.05, 0.04, 0x5aa04a))
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    pieza.push(esfera(0.2, 0xb388eb, [Math.cos(a) * 0.22, 1.65, Math.sin(a) * 0.22], [1, 0.5, 1], [Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6]))
  }
  pieza.push(esfera(0.1, 0xffd54f, [0, 1.72, 0]))
  return grupo(...pieza)
}

function lentejaDeAgua(): Group {
  const pieza: Mesh[] = [cilindro(1.6, 1.6, 0.08, 0x3b8fb8, [0, -0.1, 0])]
  for (let i = 0; i < 46; i++) {
    const a = pseudo(i, 12) * Math.PI * 2
    const r = Math.sqrt(pseudo(i, 13)) * 1.4
    const t = 0.1 + pseudo(i, 14) * 0.08
    pieza.push(cilindro(t, t, 0.035, i % 3 === 0 ? 0x5fae32 : 0x7ac143, [Math.cos(a) * r, 0.0 + pseudo(i, 15) * 0.02, Math.sin(a) * r]))
  }
  // pares de hojitas unidas
  pieza.push(cilindro(0.13, 0.13, 0.035, 0x8bd04a, [0.05, 0.05, 0.05]))
  pieza.push(cilindro(0.13, 0.13, 0.035, 0x8bd04a, [-0.1, 0.05, -0.05]))
  return grupo(...pieza)
}

function lechugaDeAgua(): Group {
  const pieza: Mesh[] = [cilindro(1.7, 1.7, 0.08, 0x3b8fb8, [0, -0.1, 0])]
  // roseta: anillo exterior de hojas anchas y anillo interior más erguido
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2
    pieza.push(esfera(0.5, 0xb5e07a, [Math.cos(a) * 0.75, 0.22, Math.sin(a) * 0.75], [0.75, 0.2, 0.95], [0, -a, 0.35]))
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3
    pieza.push(esfera(0.42, 0xc8ea8e, [Math.cos(a) * 0.38, 0.5, Math.sin(a) * 0.38], [0.65, 0.2, 0.85], [0, -a, 0.8]))
  }
  pieza.push(esfera(0.2, 0xd9f2a8, [0, 0.45, 0]))
  return grupo(...pieza)
}

function uvaDePlaya(): Group {
  const pieza: Mesh[] = [
    varilla([0, 0, 0], [0, 1.2, 0], 0.22, 0.15, 0x7b5a3a),
    varilla([0, 1.0, 0], [0.7, 1.7, 0.1], 0.1, 0.07, 0x7b5a3a),
    varilla([0, 1.0, 0], [-0.7, 1.65, -0.1], 0.1, 0.07, 0x7b5a3a),
  ]
  // hojas grandes y redondas
  for (let i = 0; i < 9; i++) {
    const a = pseudo(i, 16) * Math.PI * 2
    const r = 0.2 + pseudo(i, 17) * 0.9
    pieza.push(cilindro(0.48, 0.48, 0.05, i % 2 ? 0x3f8f3a : 0x4aa044, [Math.cos(a) * r, 1.65 + pseudo(i, 18) * 0.55, Math.sin(a) * r], [pseudo(i, 19) * 0.7 - 0.3, 0, pseudo(i, 20) * 0.7 - 0.3]))
  }
  // racimos de frutos morados que cuelgan
  const racimos: V3[] = [[0.5, 1.6, 0.5], [-0.5, 1.5, 0.45], [0.1, 1.55, -0.6]]
  racimos.forEach((p) => {
    pieza.push(varilla(p, [p[0], p[1] - 0.15, p[2]], 0.03, 0.03, 0xb86a5a))
    for (let j = 0; j < 8; j++) {
      const a = (j / 8) * Math.PI * 2
      pieza.push(esfera(0.12, 0x6a1b9a, [p[0] + Math.cos(a) * 0.14, p[1] - 0.25 - (j % 4) * 0.1, p[2] + Math.sin(a) * 0.14]))
    }
  })
  return grupo(...pieza)
}

function icaco(): Group {
  const pieza: Mesh[] = [
    varilla([0, 0, 0], [0, 1.0, 0], 0.17, 0.12, 0x6b4a30),
    varilla([0, 0.8, 0], [0.6, 1.5, 0.1], 0.08, 0.06, 0x6b4a30),
    varilla([0, 0.8, 0], [-0.55, 1.45, -0.1], 0.08, 0.06, 0x6b4a30),
  ]
  // hojas ovaladas oscuras y brillantes
  for (let i = 0; i < 18; i++) {
    const a = pseudo(i, 21) * Math.PI * 2
    const r = 0.1 + pseudo(i, 22) * 0.95
    pieza.push(esfera(0.28, i % 2 ? 0x2e7d32 : 0x388e3c, [Math.cos(a) * r, 1.4 + pseudo(i, 23) * 0.7, Math.sin(a) * r], [1.1, 0.5, 0.8], [0, a, 0.25]))
  }
  // frutos redondos de rojo a morado
  const colores = [0xc62828, 0xad1457, 0x7b1fa2]
  for (let i = 0; i < 11; i++) {
    const a = pseudo(i, 24) * Math.PI * 2
    const r = 0.3 + pseudo(i, 25) * 0.7
    pieza.push(esfera(0.15, colores[i % 3], [Math.cos(a) * r, 1.45 + pseudo(i, 26) * 0.6, Math.sin(a) * r + 0.15]))
  }
  return grupo(...pieza)
}

function mangleZaragoza(): Group {
  const pieza: Mesh[] = [
    varilla([0, 0, 0], [0, 1.3, 0], 0.2, 0.12, 0x8d7b68),
    varilla([0, 1.0, 0], [0.7, 1.7, 0], 0.09, 0.06, 0x8d7b68),
    varilla([0, 1.0, 0], [-0.6, 1.65, 0.1], 0.09, 0.06, 0x8d7b68),
  ]
  // hojas angostas que salen de las puntas de las ramas
  const puntas: V3[] = [[0, 1.3, 0], [0.7, 1.7, 0], [-0.6, 1.65, 0.1]]
  puntas.forEach((p, k) => {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + k
      pieza.push(punta(p, [p[0] + Math.cos(a) * 0.5, p[1] + 0.35 + (i % 2) * 0.15, p[2] + Math.sin(a) * 0.5], 0.05, 0x7a9a4a))
    }
  })
  // frutos secos en espiral alrededor de una rama
  for (let j = 0; j < 14; j++) {
    const a = j * 0.9
    const y = 1.25 + j * 0.07
    pieza.push(esfera(0.1, j % 2 ? 0x8b4a2b : 0xa65b38, [0.7 + Math.cos(a) * 0.2, y + 0.3, Math.sin(a) * 0.2]))
  }
  return grupo(...pieza)
}

export const CONSTRUCTORES: Record<string, () => Group> = {
  'colibri-cienaguero': colibriCienaguero,
  lisa,
  'cangrejo-azul': cangrejoAzul,
  'iguana-verde': iguanaVerde,
  'mapache-cangrejero': mapacheCangrejero,
  'mangle-rojo': mangleRojo,
  'mangle-negro': mangleNegro,
  'mangle-blanco': mangleBlanco,
  salicornia,
  batis,
  'verdolaga-de-mar': verdolagaDeMar,
  'buchon-de-agua': buchonDeAgua,
  'lenteja-de-agua': lentejaDeAgua,
  'lechuga-de-agua': lechugaDeAgua,
  'uva-de-playa': uvaDePlaya,
  icaco,
  'mangle-zaragoza': mangleZaragoza,
}

/** Construye el modelo de una especie; null si el id no existe. */
export function crearModelo(id: string): Group | null {
  const f = Object.hasOwn(CONSTRUCTORES, id) ? CONSTRUCTORES[id] : null
  return f ? f() : null
}

/** Libera geometrías, materiales y texturas propios del modelo. */
export function liberarModelo(raiz: Group): void {
  const texturas = new Set<Texture>()
  raiz.traverse((o) => {
    if (o instanceof Mesh) {
      o.geometry.dispose()
      const materiales = Array.isArray(o.material) ? o.material : [o.material]
      for (const material of materiales) {
        for (const valor of Object.values(material)) {
          if (valor instanceof Texture) texturas.add(valor)
        }
        material.dispose()
      }
    }
  })
  for (const textura of texturas) textura.dispose()
  const imagenes = new Set([...texturas].map((textura) => textura.image))
  for (const imagen of imagenes) {
    if (typeof ImageBitmap !== 'undefined' && imagen instanceof ImageBitmap) imagen.close()
  }
}
