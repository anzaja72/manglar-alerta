import type { Categoria, CodigoCategoria } from '../../lib/contrato'
import { esCategoriaConEspecie } from '../../lib/especies/catalogo'
import { visualDeCategoria } from '../../lib/reportes/iconosCategoria'
import SelectorEspecie from './SelectorEspecie'

interface Props {
  categorias: Categoria[]
  valor: CodigoCategoria | null
  onCambio: (c: CodigoCategoria) => void
  especie: string | null
  onEspecie: (id: string | null) => void
}

export default function PasoCategoria({ categorias, valor, onCambio, especie, onEspecie }: Props) {
  return (
    <>
    <fieldset className="rep-fieldset">
      <legend className="rep-sr">Elige lo que viste</legend>
      <div className="rep-categorias">
        {categorias.map((c) => {
          const visual = visualDeCategoria(c.codigo)
          return (
          <label key={c.codigo} className="rep-categoria">
            <input
              type="radio"
              name="categoria"
              value={c.codigo}
              checked={valor === c.codigo}
              onChange={() => onCambio(c.codigo)}
              className="rep-radio-oculto"
            />
            <span className="rep-categoria-tarjeta">
              <span className={`rep-icono-circulo rep-categoria-icono${visual ? ` rep-tono-${visual.tono}` : ' rep-tono-azul'}`} aria-hidden="true">
                {visual ? <visual.icono size={28} weight="duotone" aria-hidden="true" /> : c.icono}
              </span>
              <span className="rep-categoria-nombre">{c.nombre}</span>
              <span className="rep-sr">{c.descripcion}</span>
            </span>
          </label>
          )
        })}
      </div>
      <p className="rep-categoria-detalle" aria-hidden="true">
        {categorias.find((c) => c.codigo === valor)?.descripcion ?? 'Toca lo que más se parezca a lo que viste.'}
      </p>
    </fieldset>
    {esCategoriaConEspecie(valor) && <SelectorEspecie key={valor} categoria={valor} valor={especie} onCambio={onEspecie} />}
    </>
  )
}
