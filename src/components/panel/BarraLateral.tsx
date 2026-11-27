import { CheckCircle, DownloadSimple, GraduationCap, Leaf, Megaphone, Plus, SlidersHorizontal, Stack, Warning, type Icon } from '@phosphor-icons/react'
import type { Vista } from '../../lib/panel/vistas'

const COMPONENTES: { vista: Vista; etiqueta: string; Icono: Icon }[] = [
  { vista: 'panel', etiqueta: 'Panel en vivo', Icono: Leaf },
  { vista: 'reportes', etiqueta: 'Reportes ciudadanos', Icono: Megaphone },
  { vista: 'alertas', etiqueta: 'Alertas prioritarias', Icono: Warning },
  { vista: 'validacion', etiqueta: 'Validación en campo', Icono: CheckCircle },
]

const HERRAMIENTAS: { vista: Vista; etiqueta: string; Icono: Icon }[] = [
  { vista: 'datos', etiqueta: 'Datos abiertos', Icono: DownloadSimple },
  { vista: 'capas', etiqueta: 'Capas INVEMAR', Icono: Stack },
  { vista: 'grupos', etiqueta: 'Colegios y grupos', Icono: GraduationCap },
]

function Grupo({ titulo, items, vista, onVista }: { titulo: string; items: typeof COMPONENTES; vista: Vista; onVista: (v: Vista) => void }) {
  return (
    <>
      <p className="pn-lat-titulo">{titulo}</p>
      <ul className="pn-lat-lista">
        {items.map(({ vista: v, etiqueta, Icono }) => (
          <li key={v}>
            <button type="button" className={`pn-lat-item${v === vista ? ' pn-lat-activo' : ''}`} aria-current={v === vista ? 'page' : undefined} onClick={() => onVista(v)} title={etiqueta}>
              <Icono size={22} weight="duotone" aria-hidden="true" />
              <span>{etiqueta}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

export function BarraLateral({ vista, onVista }: { vista: Vista; onVista: (v: Vista) => void }) {
  return (
    <nav className="pn-lat" aria-label="Secciones del panel">
      <div className="pn-lat-cab">
        <p className="pn-lat-nombre">Gestión Ambiental</p>
        <p className="pn-lat-sub">Manglar del Atlántico</p>
      </div>
      <Grupo titulo="Componentes" items={COMPONENTES} vista={vista} onVista={onVista} />
      <Grupo titulo="Herramientas" items={HERRAMIENTAS} vista={vista} onVista={onVista} />
      <div className="pn-lat-pie">
        <a className="pn-btn-primario pn-lat-registrar" href="/reportar" target="_blank" rel="noopener noreferrer" title="Registrar reporte (se abre en otra pestaña)">
          <Plus size={18} weight="bold" aria-hidden="true" />
          <span>Registrar Reporte</span>
        </a>
        <button type="button" className="pn-lat-ajustes" disabled title="Próximamente">
          <SlidersHorizontal size={18} weight="regular" aria-hidden="true" />
          <span>Ajustes</span>
        </button>
      </div>
    </nav>
  )
}
