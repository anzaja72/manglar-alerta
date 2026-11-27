import './panel.css'
import { Login, PantallaMensaje } from '../components/panel/Login'
import { PanelVista } from '../components/panel/PanelVista'
import { usePanelDatos } from '../lib/panel/datos'
import { useSesion } from '../lib/panel/sesion'

function Tablero({ email, onSalir }: { email: string; onSalir: () => void }) {
  const datos = usePanelDatos()
  return <PanelVista email={email} onSalir={onSalir} datos={datos} />
}

export default function Panel() {
  const { estado, salir, reintentar } = useSesion()
  const cerrar = () => void salir()

  switch (estado.tipo) {
    case 'cargando':
      return <PantallaMensaje titulo="Cargando…" />
    case 'sin_sesion':
      return <Login />
    case 'verificando':
      return <PantallaMensaje titulo="Verificando permisos…" />
    case 'no_revisor':
      return (
        <PantallaMensaje
          titulo="Sin acceso"
          texto="Tu cuenta no tiene permisos de revisor"
          error
          acciones={[{ etiqueta: 'Salir', onClick: cerrar }]}
        />
      )
    case 'error':
      return (
        <PantallaMensaje
          titulo="No se pudo verificar tu cuenta"
          texto={estado.mensaje}
          error
          acciones={[
            { etiqueta: 'Reintentar', onClick: reintentar },
            { etiqueta: 'Salir', onClick: cerrar },
          ]}
        />
      )
    case 'revisor':
      return <Tablero email={estado.email} onSalir={cerrar} />
  }
}
