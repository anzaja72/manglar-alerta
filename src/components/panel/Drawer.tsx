import { useEffect, type ReactNode } from 'react'
import { X } from '@phosphor-icons/react'

/** Panel lateral derecho deslizable (≈ 520 px; pantalla completa bajo 900 px) con overlay. */
export function Drawer({ titulo, onCerrar, children }: { titulo: string; onCerrar: () => void; children: ReactNode }) {
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCerrar()
    }
    window.addEventListener('keydown', alTeclear)
    return () => window.removeEventListener('keydown', alTeclear)
  }, [onCerrar])

  return (
    <div className="pn-drawer-fondo" onClick={onCerrar}>
      <aside className="pn-drawer" role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <header className="pn-drawer-cab">
          <h2>{titulo}</h2>
          <button type="button" className="pn-icon-btn" onClick={onCerrar} aria-label="Cerrar ficha" autoFocus>
            <X size={20} weight="bold" aria-hidden="true" />
          </button>
        </header>
        <div className="pn-drawer-cuerpo">{children}</div>
      </aside>
    </div>
  )
}
