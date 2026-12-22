import { useEffect, useState, useSyncExternalStore } from 'react';
import { stockKey } from './market';
import { getLimit, limitMessage, limitVisible, subscribeLimit } from './rateLimit';

/** Aviso de límite de consultas, con cuenta atrás si es por minuto. Va sobre la gráfica, sin tapar las velas. */
export function LimitNotice() {
  const limit = useSyncExternalStore(subscribeLimit, getLimit);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    if (!limit) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [limit]);

  if (!limit || !limitVisible(limit, stockKey(), now)) return null;
  return (
    // «timer» evita que un lector de pantalla anuncie cada segundo de la cuenta atrás.
    <div className="error limit" role={limit.kind === 'day' ? 'status' : 'timer'}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <circle cx="8" cy="8" r="6.5" />
        <path d="M8 4.5V8l2.5 1.5" />
      </svg>
      {limitMessage(limit, now)}
    </div>
  );
}
