import { useCallback, useEffect, useRef, useState } from 'react';
import { evaluateAlerts, inferDir, loadAlerts, makeAlertId, newAlert, saveAlerts, type PriceAlert } from './alerts';
import type { Candle } from './indicators';

export interface AlertNotice {
  id: string;
  text: string;
}

export type NotifPermission = NotificationPermission | 'unsupported';

const readPerm = (): NotifPermission => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);

export const alertText = (a: PriceAlert): string =>
  `${a.symbol}: el precio ${a.dir === 'above' ? 'ha subido hasta' : 'ha bajado hasta'} ${a.price}`;

/**
 * Estado y efectos de las alertas del símbolo activo.
 * Evalúa con el último cierre de `live` (el precio en vivo, no el del replay).
 */
export function useAlerts(symbol: string, live: Candle[]) {
  const price = live.length ? live[live.length - 1].close : null;

  const [st, setSt] = useState(() => ({ symbol, alerts: loadAlerts(localStorage, symbol) }));
  if (st.symbol !== symbol) setSt({ symbol, alerts: loadAlerts(localStorage, symbol) });
  const alerts = st.symbol === symbol ? st.alerts : [];
  const alertsRef = useRef(alerts);
  alertsRef.current = alerts;

  const [notices, setNotices] = useState<AlertNotice[]>([]);
  const [perm, setPerm] = useState<NotifPermission>(readPerm);
  const track = useRef<{ symbol: string; prev: number | null; armed: boolean }>({
    symbol,
    prev: null,
    armed: price === null,
  });

  const commit = useCallback(
    (next: PriceAlert[]) => {
      alertsRef.current = next;
      setSt({ symbol, alerts: next });
      saveAlerts(localStorage, symbol, next);
    },
    [symbol],
  );

  useEffect(() => {
    const t = track.current;
    if (t.symbol !== symbol) {
      // Al cambiar de símbolo `live` aún trae un instante las velas del anterior: no evaluar hasta verlo vacío.
      t.symbol = symbol;
      t.prev = null;
      t.armed = false;
    }
    if (price === null) {
      t.armed = true;
      t.prev = null;
      return;
    }
    if (!t.armed) return;
    const prev = t.prev;
    t.prev = price;
    const r = evaluateAlerts(alertsRef.current, symbol, prev, price, Date.now());
    if (!r.fired.length) return;
    commit(r.alerts);
    const shown: AlertNotice[] = [];
    for (const a of r.fired) {
      const text = alertText(a);
      let native = false;
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          new Notification('Alerta de precio', { body: text });
          native = true;
        } catch {
          native = false;
        }
      }
      if (!native) shown.push({ id: a.id, text });
    }
    if (shown.length) setNotices((n) => [...n, ...shown]);
  }, [symbol, price, commit]);

  /** Debe llamarse desde un gesto del usuario (clic): ahí se pide el permiso. */
  const add = useCallback(
    (level: number): boolean => {
      if (price === null || !Number.isFinite(level) || level <= 0) return false;
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        void Notification.requestPermission()
          .then(() => setPerm(readPerm()))
          .catch(() => setPerm(readPerm()));
      }
      commit([...alertsRef.current, newAlert(symbol, inferDir(level, price), level, Date.now(), makeAlertId())]);
      return true;
    },
    [price, symbol, commit],
  );

  const remove = useCallback((id: string) => commit(alertsRef.current.filter((a) => a.id !== id)), [commit]);
  const dismiss = useCallback((id: string) => setNotices((n) => n.filter((x) => x.id !== id)), []);

  return { alerts, price, perm, notices, add, remove, dismiss };
}

export type AlertsApi = ReturnType<typeof useAlerts>;
