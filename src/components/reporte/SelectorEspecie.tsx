import { Component, lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from 'react'
import { Question } from '@phosphor-icons/react'
import { especiePorId, especiesDeCategoria, type CategoriaConEspecie, type FichaEspecie } from '../../lib/especies/catalogo'
import { visualDeCategoria } from '../../lib/reportes/iconosCategoria'

// three solo se descarga cuando este bloque aparece (caza o tala).
const VisorEspecie = lazy(() => import('./VisorEspecie'))

interface Props {
  categoria: CategoriaConEspecie
  valor: string | null
  onCambio: (id: string | null) => void
}

const TEXTOS: Record<CategoriaConEspecie, { titulo: string; ayuda: string }> = {
  caza: { titulo: '¿Qué animal viste?', ayuda: 'Es opcional. Toca un animal para verlo en 3D y arrástralo para girarlo.' },
  tala: { titulo: '¿Qué planta viste?', ayuda: 'Es opcional. Toca una planta para verla en 3D y arrástrala para girarla.' },
}

function IconoRespaldo({ categoria, tam }: { categoria: CategoriaConEspecie; tam: number }) {
  const Icono = visualDeCategoria(categoria)?.icono ?? Question
  return <Icono size={tam} weight="duotone" aria-hidden="true" />
}

/** Si el visor 3D no se puede descargar o falla, se muestra el ícono de la categoría. */
class Respaldo extends Component<{ fallback: ReactNode; children: ReactNode }, { fallo: boolean }> {
  state = { fallo: false }
  static getDerivedStateFromError() {
    return { fallo: true }
  }
  render() {
    return this.state.fallo ? this.props.fallback : this.props.children
  }
}

function Vista3D({ categoria, especieId }: { categoria: CategoriaConEspecie; especieId: string }) {
  const [fallo, setFallo] = useState<string | null>(null)
  const alFallar = useCallback(() => setFallo(especieId), [especieId])
  const nombre = especiePorId(especieId)?.nombre ?? ''
  const respaldo = (
    <div className="rep-visor-respaldo" aria-hidden="true">
      <IconoRespaldo categoria={categoria} tam={56} />
      <span>{nombre}</span>
    </div>
  )
  if (fallo === especieId) return respaldo
  return (
    <Respaldo key={especieId} fallback={respaldo}>
      <Suspense fallback={<div className="rep-visor-respaldo" aria-hidden="true">Cargando modelo…</div>}>
        <VisorEspecie especieId={especieId} onFallo={alFallar} />
      </Suspense>
    </Respaldo>
  )
}

const ETIQUETAS_FICHA: [keyof FichaEspecie, string][] = [
  ['familia', 'Familia'],
  ['descripcion', 'Descripción'],
  ['habitat', 'Hábitat'],
  ['distribucion', 'Distribución'],
  ['importancia', 'Importancia ecológica'],
  ['adaptacion', 'Adaptación'],
]

function FichaDeEspecie({ ficha }: { ficha: FichaEspecie }) {
  return (
    <section className="rep-ficha" aria-label="Sobre esta especie">
      <p className="rep-ficha-titulo">Sobre esta especie</p>
      <dl>
        {ETIQUETAS_FICHA.map(([clave, etiqueta]) => (
          <div key={clave}>
            <dt>{etiqueta}</dt> <dd>{ficha[clave]}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

export default function SelectorEspecie({ categoria, valor, onCambio }: Props) {
  const especies = especiesDeCategoria(categoria)
  const elegida = especiePorId(valor)
  const [fotos, setFotos] = useState<Record<string, string>>({})

  // Miniaturas: un renderer temporal las dibuja y se libera. Primero salen las procedurales y, cuando
  // terminan de descargarse, las de las especies con GLB. Si falla, quedan los íconos o las procedurales.
  useEffect(() => {
    let vigente = true
    const ids = especiesDeCategoria(categoria).map((e) => e.id)
    import('../../lib/especies/miniaturas')
      .then((m) => m.generarMiniaturas(ids, (f) => setFotos(f), () => vigente))
      .catch(() => undefined)
    return () => {
      vigente = false
    }
  }, [categoria])

  const t = TEXTOS[categoria]
  return (
    <fieldset className="rep-fieldset rep-especies">
      <legend className="rep-especies-titulo">{t.titulo}</legend>
      <p className="rep-especies-ayuda">{t.ayuda}</p>

      <div className="rep-visor-panel">
        {elegida ? (
          <>
            <div className="rep-visor-marco">
              <Vista3D categoria={categoria} especieId={elegida.id} />
            </div>
            <p className="rep-visor-datos">
              <strong>{elegida.nombre}</strong> <i>{elegida.cientifico}</i>
              {elegida.uicn && <span className="rep-uicn">{elegida.uicn}</span>}
              <span className="rep-visor-rasgo">{elegida.rasgo}</span>
              {!elegida.glb && <span className="rep-visor-rasgo">Vista ilustrativa</span>}
            </p>
            {elegida.ficha && <FichaDeEspecie ficha={elegida.ficha} />}
          </>
        ) : (
          <p className="rep-visor-vacio">
            <IconoRespaldo categoria={categoria} tam={36} />
            <span>Aquí verás el modelo 3D de lo que elijas.</span>
          </p>
        )}
      </div>

      <div className="rep-especies-grid">
        {especies.map((e) => {
          const foto = fotos[e.id]
          return (
            <button
              key={e.id}
              type="button"
              className="rep-especie-btn"
              data-especie={e.id}
              aria-pressed={valor === e.id}
              onClick={() => onCambio(e.id)}
            >
              <span className="rep-especie-img" aria-hidden="true">
                {foto ? <img src={foto} alt="" width={84} height={84} draggable={false} /> : <IconoRespaldo categoria={categoria} tam={36} />}
              </span>
              <span className="rep-especie-nombre">{e.nombre}</span>
              <i className="rep-especie-cient">{e.cientifico}</i>
            </button>
          )
        })}
        <button
          type="button"
          className="rep-especie-btn"
          data-especie="ninguna"
          aria-pressed={valor === null}
          onClick={() => onCambio(null)}
        >
          <span className="rep-especie-img" aria-hidden="true">
            <Question size={36} weight="duotone" aria-hidden="true" />
          </span>
          <span className="rep-especie-nombre">No estoy seguro</span>
          <span className="rep-especie-cient">Sin especie</span>
        </button>
      </div>
    </fieldset>
  )
}
