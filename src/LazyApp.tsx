import { Component, lazy, Suspense, type ReactNode } from 'react';

// Las gráficas (y su librería) se descargan solo al entrar en ellas, no con la portada.
const App = lazy(() => import('./App').then((m) => ({ default: m.App })));

/** Sin red, o tras un despliegue, el chunk puede no llegar. `lazy` conserva el fallo: hay que recargar. */
class LoadBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="load-error">
        <p>No se han podido cargar las gráficas.</p>
        <button onClick={() => location.reload()}>Recargar</button>
      </div>
    );
  }
}

export function LazyApp() {
  return (
    <LoadBoundary>
      <Suspense fallback={<p role="status">Cargando…</p>}>
        <App />
      </Suspense>
    </LoadBoundary>
  );
}
