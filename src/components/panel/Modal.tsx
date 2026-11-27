import { useEffect, type ReactNode } from 'react'

export function Modal({ titulo, onCerrar, ancho, children }: { titulo: string; onCerrar: () => void; ancho?: string; children: ReactNode }) {
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCerrar()
    }
    window.addEventListener('keydown', alTeclear)
    return () => window.removeEventListener('keydown', alTeclear)
  }, [onCerrar])

  return (
    <div className="pn-modal-fondo" onClick={onCerrar}>
      <div className="pn-modal" style={{ width: ancho }} role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <header className="pn-modal-cabecera">
          <h2>{titulo}</h2>
          <button type="button" className="pn-boton" onClick={onCerrar} aria-label="Cerrar">
            ✕
          </button>
        </header>
        <div className="pn-modal-cuerpo">{children}</div>
      </div>
    </div>
  )
}
