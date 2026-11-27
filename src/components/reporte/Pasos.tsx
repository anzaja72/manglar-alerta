const ETIQUETAS = ['Qué viste', 'Foto', 'Enviar'] as const

/** Indicador de los 3 pasos del reporte. */
export default function Pasos({ actual }: { actual: number }) {
  return (
    <ol className="rep-pasos" aria-label={`Paso ${actual + 1} de ${ETIQUETAS.length}`}>
      {ETIQUETAS.map((texto, i) => (
        <li
          key={texto}
          className={`rep-paso ${i < actual ? 'rep-paso-hecho' : i === actual ? 'rep-paso-actual' : ''}`}
          aria-current={i === actual ? 'step' : undefined}
        >
          <span className="rep-paso-numero" aria-hidden="true">
            {i + 1}
          </span>
          <span className="rep-paso-texto">{texto}</span>
        </li>
      ))}
    </ol>
  )
}
