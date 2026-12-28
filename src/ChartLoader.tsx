import { tr } from './i18n';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { stockKey } from './market';
import { getLimit, limitVisible, subscribeLimit } from './rateLimit';

export const SLOW_MS = 15_000;

interface Props {
  /** Todavía no hay velas que pintar. */
  empty: boolean;
  isStock: boolean;
}

/** Rueda de carga sobre una gráfica sin velas. Las que ya tienen datos no la muestran aunque haya que esperar al cupo. */
export function ChartLoader({ empty, isStock }: Props) {
  const limit = useSyncExternalStore(subscribeLimit, getLimit);
  const [now, setNow] = useState(Date.now);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!limit) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [limit]);

  const active = isStock && limit && limitVisible(limit, stockKey(), now) ? limit.kind : null;
  // Con el límite diario no hay nada en curso: de eso avisa LimitNotice.
  const loading = empty && active !== 'day' && active !== 'widgets';

  useEffect(() => {
    if (!loading) return;
    const id = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearTimeout(id);
      setSlow(false);
    };
  }, [loading]);

  if (!loading) return null;
  return (
    <div className="loader" role="status">
      <span className="spinner" aria-label={tr('Cargando', 'Loading')} role="img" />
      {slow && <p>{tr('Ten paciencia, está tardando más de lo normal.', 'Please wait, this is taking longer than usual.')}</p>}
    </div>
  );
}
