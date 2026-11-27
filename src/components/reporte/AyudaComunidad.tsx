import { Check, UsersThree } from '@phosphor-icons/react'

const ACCIONES = ['Reporta lo que dañe el manglar', 'No tales ni rellenes', 'Comparte esto con tu comunidad']

export default function AyudaComunidad() {
  return (
    <section className="rep-tarjeta" aria-labelledby="rep-ayuda-titulo">
      <div className="rep-banda">
        <span className="rep-icono-circulo rep-icono-banda" aria-hidden="true">
          <UsersThree size={26} weight="duotone" aria-hidden="true" />
        </span>
        <h2 id="rep-ayuda-titulo" className="rep-banda-titulo">
          ¿Cómo podemos ayudar?
        </h2>
      </div>
      <ul className="rep-checks">
        {ACCIONES.map((a) => (
          <li key={a}>
            <span className="rep-check" aria-hidden="true">
              <Check size={16} weight="bold" aria-hidden="true" />
            </span>
            {a}
          </li>
        ))}
      </ul>
    </section>
  )
}
