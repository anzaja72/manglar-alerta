import WaybackComparador from '../components/WaybackComparador'

const CIENAGA_MALLORQUIN = { lat: 11.035, lon: -74.86 }

export default function DemoComparador() {
  return (
    <main className="panel">
      <h1 className="panel-titulo">Ciénaga de Mallorquín: antes y después</h1>
      <WaybackComparador punto={CIENAGA_MALLORQUIN} />
    </main>
  )
}
