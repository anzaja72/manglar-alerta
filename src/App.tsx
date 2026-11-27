import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import Reportar from './pages/Reportar'
import Seguimiento from './pages/Seguimiento'

const Panel = lazy(() => import('./pages/Panel'))
const ConsentimientoMcp = lazy(() => import('./pages/ConsentimientoMcp'))
const DemoComparador = lazy(() => import('./pages/DemoComparador'))

export default function App() {
  return (
    <Suspense fallback={<p className="cargando">Cargando…</p>}>
    <Routes>
      <Route path="/" element={<Navigate to="/reportar" replace />} />
      <Route path="/reportar" element={<Reportar />} />
      <Route path="/panel" element={<Panel />} />
      <Route path="/oauth/consent" element={<ConsentimientoMcp />} />
      <Route path="/seguimiento" element={<Seguimiento />} />
      <Route path="/seguimiento/:codigo" element={<Seguimiento />} />
      <Route path="/demo/comparador" element={<DemoComparador />} />
      <Route path="*" element={<Navigate to="/reportar" replace />} />
    </Routes>
    </Suspense>
  )
}
