import { ArrowsClockwise, Bird, Fish, PawPrint, Shrimp, Tree, type Icon } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'

type Estado = 'peligro' | 'menor' | 'no_evaluado'

interface Especie {
  comun: string
  cientifico: string
  estado: Estado
  dato: string
  icono: Icon
}

const ESTADOS: Record<Estado, string> = {
  peligro: 'En Peligro',
  menor: 'Preocupación Menor',
  no_evaluado: 'No evaluado',
}

const ESPECIES: Especie[] = [
  { comun: 'Colibrí cienaguero', cientifico: 'Chrysuronia lilliae', estado: 'peligro', dato: 'Solo vive en los manglares del Caribe colombiano.', icono: Bird },
  { comun: 'Lisa', cientifico: 'Mugil incilis', estado: 'menor', dato: 'Sus crías crecen entre las raíces.', icono: Fish },
  { comun: 'Cangrejo azul', cientifico: 'Cardisoma guanhumi', estado: 'no_evaluado', dato: 'Migra al mar en lluvias para soltar sus larvas.', icono: Shrimp },
  { comun: 'Iguana verde', cientifico: 'Iguana iguana', estado: 'menor', dato: 'Vive en las ramas del manglar.', icono: Tree },
  { comun: 'Mapache cangrejero', cientifico: 'Procyon cancrivorus', estado: 'menor', dato: 'Se alimenta de cangrejos.', icono: PawPrint },
]

const CADA_MS = 8000

/** Tarjeta que rota entre especies del manglar; sin fotos. */
export default function EspecieDelManglar() {
  const [i, setI] = useState(() => Math.floor(Math.random() * ESPECIES.length))

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = window.setInterval(() => setI((n) => (n + 1) % ESPECIES.length), CADA_MS)
    return () => window.clearInterval(t)
  }, [i])

  const e = ESPECIES[i]
  const Icono = e.icono
  return (
    <section className="rep-tarjeta" aria-labelledby="rep-especie-titulo">
      <div className="rep-banda rep-banda-verde">
        <span className="rep-icono-circulo rep-icono-banda" aria-hidden="true">
          <Bird size={26} weight="duotone" aria-hidden="true" />
        </span>
        <h2 id="rep-especie-titulo" className="rep-banda-titulo">
          Conoce una especie del manglar
        </h2>
      </div>
      <div className="rep-tarjeta-cuerpo rep-especie">
        <span className="rep-icono-circulo rep-icono-grande rep-tono-cian" aria-hidden="true">
          <Icono size={32} weight="duotone" aria-hidden="true" />
        </span>
        <div className="rep-especie-datos" aria-live="polite">
          <p className="rep-especie-nombre">{e.comun}</p>
          <p className="rep-especie-cientifico">
            <i>{e.cientifico}</i>
          </p>
          <span className={`rep-insignia rep-insignia-${e.estado}`}>{ESTADOS[e.estado]}</span>
          <p className="rep-especie-dato">{e.dato}</p>
        </div>
      </div>
      <div className="rep-tarjeta-pie">
        <button type="button" className="rep-boton rep-boton-secundario rep-boton-chico" onClick={() => setI((i + 1) % ESPECIES.length)}>
          <ArrowsClockwise size={20} weight="bold" aria-hidden="true" /> Otra especie
        </button>
      </div>
    </section>
  )
}
