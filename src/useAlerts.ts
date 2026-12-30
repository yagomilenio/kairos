import { Capacitor } from '@capacitor/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { alphaStale } from './alphavantage';
import { nzxStale, usesNzx } from './nzxplorer';
import { saveAlertsTracked } from './backup';
import { INTERVAL_MS, type Interval } from './binance';
import { timeToIndex, type Drawing } from './drawings';
import { alertsKey, canCreateAlert, evaluateAlerts, inferDir, LINE_KINDS, lineLevel, loadAlerts, makeAlertId, markChecked, newAlert, type PriceAlert } from './alerts';
import { exact } from './format';
import { tr } from './i18n';
import type { Candle } from './indicators';
import { usesJQuants } from './jquants';
import { usedToday } from './quota';
import { usesOanor } from './oanor';
import { usesSahmk } from './sahmk';
import { isStockSymbol, symbolLabel } from './stockSymbol';
import { ALERTS_FIRED, ALERTS_SAVED, askAlertPermission, leftToPhone } from './widgetSync';
import { widgetBridge } from './widgetBridge';

export interface AlertNotice {
  id: string;
  text: string;
}

export const alertText = (a: PriceAlert): string =>
  a.line
    ? `${symbolLabel(a.symbol)}: ${tr('el precio ha cruzado tu línea', 'price crossed your line')}`
    : `${symbolLabel(a.symbol)}: ${a.dir === 'above' ? tr('el precio ha subido hasta', 'price rose to') : tr('el precio ha bajado hasta', 'price fell to')} ${exact(a.price)}`;

/**
 * Estado y efectos de las alertas del símbolo activo.
 * Evalúa con el último cierre de `live` (el precio en vivo, no el del replay), salvo que esté caducado.
 */
export function useAlerts(symbol: string, interval: Interval, live: Candle[]) {
  const price = live.length ? live[live.length - 1].close : null;

  // Fuera del efecto: una descarga nueva con el mismo precio también tiene que evaluarse.
  const stale = usesJQuants(symbol) || alphaStale(symbol, interval) || nzxStale(symbol);

  const [st, setSt] = useState(() => ({ symbol, alerts: loadAlerts(localStorage, symbol) }));
  if (st.symbol !== symbol) setSt({ symbol, alerts: loadAlerts(localStorage, symbol) });
  const alerts = st.symbol === symbol ? st.alerts : [];
  const liveRef = useRef(live);
  liveRef.current = live;
  /** Posición en el eje de la gráfica, la misma con la que se pintan los dibujos. */
  const axis = useCallback(() => {
    const times = liveRef.current.map((c) => c.time);
    return (t: number) => timeToIndex(times, INTERVAL_MS[interval], t);
  }, [interval]);
  const alertsRef = useRef(alerts);
  alertsRef.current = alerts;

  const [notices, setNotices] = useState<AlertNotice[]>([]);
  const track = useRef({ symbol, armed: price === null });

  /** Símbolo cuyo último guardado falló: releer borraría lo que solo está en memoria. */
  const unsaved = useRef<string | null>(null);

  const commit = useCallback(
    (next: PriceAlert[]) => {
      alertsRef.current = next;
      setSt({ symbol, alerts: next });
      unsaved.current = saveAlertsTracked(localStorage, symbol, next) ? null : symbol;
      window.dispatchEvent(new Event(ALERTS_SAVED));
    },
    [symbol],
  );

  useEffect(() => {
    const reload = () => {
      if (unsaved.current === symbol) return;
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
    const r = evaluateAlerts(alertsRef.current, symbol, price, Date.now(), axis());
    const next = markChecked(r.alerts, Date.now());
    if (!r.fired.length) {
      // Solo la marca de comprobación: sin avisar de un cambio que dispare otra sincronización.
      alertsRef.current = next;
      setSt({ symbol, alerts: next });
      if (next.length) unsaved.current = saveAlertsTracked(localStorage, symbol, next) ? null : symbol;
      return;
    }
    commit(next);
    const shown: AlertNotice[] = r.fired.map((a) => ({ id: a.id, text: alertText(a) }));
    setNotices((n) => [...n, ...shown]);
  }, [symbol, price, stale, commit, axis]);

  const adding = useRef(false);
  /** Comprueba que una alerta más no quite cupo a los widgets; avisa si no cabe. */
  const fits = useCallback(async (): Promise<boolean> => {
    if (Capacitor.getPlatform() !== 'android' || !isStockSymbol(symbol) || usesSahmk(symbol) || usesOanor(symbol) || usesNzx(symbol)) return true;
    if (adding.current) return false;
    adding.current = true;
    const ok = await widgetBridge
      .fitsAlert({ symbol, used: usedToday(localStorage, Date.now()) })
      .then((r) => r.fits)
      .catch(() => false);
    adding.current = false;
    // mientras se comprobaba se ha cambiado de símbolo
    if (track.current.symbol !== symbol) return false;
    setNotices((n) => n.filter((x) => x.id !== 'quota'));
    if (!ok) {
      const text = tr('No se puede crear la alerta: no queda cupo de consultas sin afectar a los widgets.', 'Cannot create the alert: there is no request quota left without affecting the widgets.');
      setNotices((n) => [...n, { id: 'quota', text }]);
    }
    return ok;
  }, [symbol]);

  const add = useCallback(
    async (level: number): Promise<boolean> => {
      if (price === null || !canCreateAlert(level, price) || !(await fits())) return false;
      const now = Date.now();
      const created = newAlert(symbol, inferDir(level, price), level, now, makeAlertId());
      // El nivel se acaba de comparar con el precio actual: cuenta como comprobación.
      commit([...alertsRef.current, stale ? created : { ...created, checkedAt: now }]);
      askAlertPermission();
      return true;
    },
    [price, symbol, stale, commit, fits],
  );

  /** La alerta de una línea en su posición actual, o null si el trazo no llega hasta ahora. */
  const lineAlert = useCallback(
    (d: Drawing): PriceAlert | null => {
      if (price === null || !LINE_KINDS.includes(d.kind)) return null;
      const line = { drawing: d.id, kind: d.kind, points: d.points };
      const level = lineLevel(line, axis(), Date.now());
      if (level === null || !canCreateAlert(level, price)) return null;
      return { ...newAlert(symbol, inferDir(level, price), level, Date.now(), makeAlertId()), line };
    },
    [price, symbol, axis],
  );

  /** Pone o quita el aviso de una línea; una alerta ya disparada se vuelve a armar. */
  const toggleLine = useCallback(
    async (d: Drawing) => {
      const rest = alertsRef.current.filter((a) => a.line?.drawing !== d.id);
      const armed = alertsRef.current.some((a) => a.line?.drawing === d.id && a.firedAt === null);
      if (armed) return commit(rest);
      const next = lineAlert(d);
      setNotices((n) => n.filter((x) => x.id !== 'line'));
      if (!next) {
        const text = tr('No se puede avisar: la línea no llega hasta ahora o el precio está justo en ella.', 'Cannot set the alert: the line does not reach the present or the price is right on it.');
        setNotices((n) => [...n, { id: 'line', text }]);
        return;
      }
      if (!(await fits())) return;
      commit([...alertsRef.current.filter((a) => a.line?.drawing !== d.id), next]);
      askAlertPermission();
    },
    [commit, fits, lineAlert],
  );

  /** Tras mover o borrar dibujos: sus avisos siguen a la línea o desaparecen con ella. */
  const relink = useCallback(
    (drawings: Drawing[]) => {
      let changed = false;
      const next = alertsRef.current.flatMap((a) => {
        if (!a.line) return [a];
        const d = drawings.find((x) => x.id === a.line?.drawing);
        if (d && JSON.stringify(d.points) === JSON.stringify(a.line.points)) return [a];
        changed = true;
        // una disparada no se rearma sola: volvería a gastar cupo sin comprobarlo
        const moved = d && a.firedAt === null ? lineAlert(d) : null;
        return moved ? [moved] : [];
      });
      if (changed) commit(next);
    },
    [commit, lineAlert],
  );

  const remove = useCallback((id: string) => commit(alertsRef.current.filter((a) => a.id !== id)), [commit]);
  const dismiss = useCallback((id: string) => setNotices((n) => n.filter((x) => x.id !== id)), []);

  return { alerts, price, notices, add, toggleLine, relink, remove, dismiss };
}

export type AlertsApi = ReturnType<typeof useAlerts>;
