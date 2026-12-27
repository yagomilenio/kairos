import { tr } from './i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import { alphaStale } from './alphavantage';
import { saveAlertsTracked } from './backup';
import type { Interval } from './binance';
import { alertsKey, canCreateAlert, evaluateAlerts, inferDir, loadAlerts, makeAlertId, markChecked, newAlert, type PriceAlert } from './alerts';
import { exact } from './format';
import type { Candle } from './indicators';
import { symbolLabel } from './stockSymbol';
import { ALERTS_FIRED, ALERTS_SAVED, askAlertPermission, leftToPhone } from './widgetSync';

export interface AlertNotice {
  id: string;
  text: string;
}

export const alertText = (a: PriceAlert): string =>
  `${symbolLabel(a.symbol)}: ${a.dir === 'above' ? tr('el precio ha subido hasta', 'price rose to') : tr('el precio ha bajado hasta', 'price fell to')} ${exact(a.price)}`;

/**
 * Estado y efectos de las alertas del símbolo activo.
 * Evalúa con el último cierre de `live` (el precio en vivo, no el del replay), salvo que esté caducado.
 */
export function useAlerts(symbol: string, interval: Interval, live: Candle[]) {
  const price = live.length ? live[live.length - 1].close : null;

  // Fuera del efecto: una descarga nueva con el mismo precio también tiene que evaluarse.
  const stale = alphaStale(symbol, interval);

  const [st, setSt] = useState(() => ({ symbol, alerts: loadAlerts(localStorage, symbol) }));
  if (st.symbol !== symbol) setSt({ symbol, alerts: loadAlerts(localStorage, symbol) });
  const alerts = st.symbol === symbol ? st.alerts : [];
  const alertsRef = useRef(alerts);
  alertsRef.current = alerts;

  const [notices, setNotices] = useState<AlertNotice[]>([]);
  const track = useRef({ symbol, armed: price === null });

  const commit = useCallback(
    (next: PriceAlert[]) => {
      alertsRef.current = next;
      setSt({ symbol, alerts: next });
      saveAlertsTracked(localStorage, symbol, next);
      window.dispatchEvent(new Event(ALERTS_SAVED));
    },
    [symbol],
  );

  useEffect(() => {
    const reload = () => {
      const next = loadAlerts(localStorage, symbol);
      alertsRef.current = next;
      setSt({ symbol, alerts: next });
    };
    // Otra pestaña: sin releer, el siguiente guardado borraría sus alertas.
    const onStorage = (e: StorageEvent) => {
      if (e.key === alertsKey(symbol)) reload();
    };
    window.addEventListener(ALERTS_FIRED, reload);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(ALERTS_FIRED, reload);
      window.removeEventListener('storage', onStorage);
    };
  }, [symbol]);

  useEffect(() => {
    const t = track.current;
    if (t.symbol !== symbol) {
      // Al cambiar de símbolo `live` aún trae un instante las velas del anterior: no evaluar hasta verlo vacío.
      t.symbol = symbol;
      t.armed = false;
    }
    if (price === null) {
      t.armed = true;
      return;
    }
    if (!t.armed || stale || leftToPhone()) return;
    const r = evaluateAlerts(alertsRef.current, symbol, price, Date.now());
    const next = markChecked(r.alerts, Date.now());
    if (!r.fired.length) {
      // Solo la marca de comprobación: sin avisar de un cambio que dispare otra sincronización.
      alertsRef.current = next;
      setSt({ symbol, alerts: next });
      if (next.length) saveAlertsTracked(localStorage, symbol, next);
      return;
    }
    commit(next);
    const shown: AlertNotice[] = r.fired.map((a) => ({ id: a.id, text: alertText(a) }));
    setNotices((n) => [...n, ...shown]);
  }, [symbol, price, stale, commit]);

  const add = useCallback(
    (level: number): boolean => {
      if (price === null || !canCreateAlert(level, price)) return false;
      const now = Date.now();
      const created = newAlert(symbol, inferDir(level, price), level, now, makeAlertId());
      // El nivel se acaba de comparar con el precio actual: cuenta como comprobación.
      commit([...alertsRef.current, stale ? created : { ...created, checkedAt: now }]);
      askAlertPermission();
      return true;
    },
    [price, symbol, stale, commit],
  );

  const remove = useCallback((id: string) => commit(alertsRef.current.filter((a) => a.id !== id)), [commit]);
  const dismiss = useCallback((id: string) => setNotices((n) => n.filter((x) => x.id !== id)), []);

  return { alerts, price, notices, add, remove, dismiss };
}

export type AlertsApi = ReturnType<typeof useAlerts>;
