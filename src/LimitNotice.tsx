import { tr } from './i18n';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { stockKey } from './market';
import { DAILY_QUOTA, usedToday, WARN_AT } from './quota';
import { getLimit, limitMessage, limitVisible, subscribeLimit } from './rateLimit';

/** Aviso del límite diario de consultas. El límite por minuto solo muestra la rueda de ChartLoader. */
export function LimitNotice() {
  const limit = useSyncExternalStore(subscribeLimit, getLimit);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!limit) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [limit]);

  if (!limit || limit.kind === 'minute' || !limitVisible(limit, stockKey(), now)) {
    const used = usedToday(localStorage, now);
    if (used < WARN_AT) return null;
    return (
      <div className="error limit" role="status">
        {tr(`Llevas ${used} de las ${DAILY_QUOTA} consultas de acciones de hoy. El cupo se renueva a las 00:00 UTC.`, `You have used ${used} of today's ${DAILY_QUOTA} stock requests. The quota resets at 00:00 UTC.`)}
      </div>
    );
  }
  return (
    <div className="error limit" role="status">
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <circle cx="8" cy="8" r="6.5" />
        <path d="M8 4.5V8l2.5 1.5" />
      </svg>
      {limitMessage(limit, now)}
    </div>
  );
}
