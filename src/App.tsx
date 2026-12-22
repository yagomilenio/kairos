import { Logo } from './Logo';
import { ExportMenu } from './ExportMenu';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chart, type Tool } from './Chart';
import { CHART_TYPES, CHART_TYPE_LABELS, isChartType } from './chartTypes';
import { AlertsPanel } from './Alerts';
import { useAlerts } from './useAlerts';
import {
  backfillLimit,
  INTERVAL_MS,
  minIntervalMs,
  mergeCandles,
} from './binance';
import { Pane } from './Pane';
import { fetchCandles, fetchOlderCandles, openCandleStream, stockKey, fitInterval, intervalsFor } from './market';
import { StockKeyForm } from './StockKeyForm';
import { LimitNotice } from './LimitNotice';
import { RateLimitError } from './rateLimit';
import { isStockSymbol } from './stockSymbol';
import type { Candle } from './indicators';
import { saveDrawingsTracked, saveSettingsTracked } from './backup';
import { createDriveClient, DriveError, syncWithDrive } from './drive';
import { downloadCanvasPng, downloadCsv, exportFileName } from './export';
import { History, loadDrawings, type Drawing } from './drawings';
import { getToken, invalidateToken, isSignedIn, preloadGis, signIn, syncAvailable } from './google-auth';
import {
  cycleSpeed,
  exitReplay,
  idleReplay,
  pushLive,
  REPLAY_SPEEDS,
  setCut,
  startReplay,
  stepReplay,
  tickMs,
  togglePlay,
  visibleBars,
  type ReplayState,
} from './replay';
import {
  addToWatchlist,
  isValidSymbol,
  loadSettings,
  MAX_EXTRA_PANES,
  normalizeSymbol,
  removeFromWatchlist,
  type IndicatorToggles,
  type Settings,
} from './settings';
import { ScreenerView } from './ScreenerView';
import { SymbolSearch } from './SymbolSearch';
import { rebaseToMain } from './compare';

const TOOLS: readonly (readonly [Tool, string])[] = [
  ['cursor', 'Cursor'],
  ['trend', 'Tendencia'],
  ['ray', 'Rayo'],
  ['extended', 'Línea ext.'],
  ['arrow', 'Flecha'],
  ['measure', 'Medir'],
  ['hline', 'Línea H'],
  ['vline', 'Línea V'],
  ['rect', 'Rectángulo'],
  ['fib', 'Fibonacci'],
  ['text', 'Texto'],
];

const INDICATOR_LABELS: readonly (readonly [keyof IndicatorToggles, string])[] = [
  ['sma20', 'SMA 20'],
  ['ema50', 'EMA 50'],
  ['boll', 'Bollinger'],
  ['volume', 'Volumen'],
  ['rsi', 'RSI'],
  ['macd', 'MACD'],
  ['kdj', 'KDJ'],
  ['atr', 'ATR'],
  ['stoch', 'Estocástico'],
  ['cci', 'CCI'],
  ['willr', 'Williams %R'],
  ['momentum', 'Momentum'],
  ['adx', 'ADX'],
];

const STATUS_LABELS: Record<string, string> = {
  connecting: 'conectando',
  open: 'en vivo',
  reconnecting: 'reconectando',
  closed: 'sin conexión',
};

export function App({ hideKeyNotice = false }: { hideKeyNotice?: boolean }) {
  const [settings, setSettings] = useState<Settings>(() => loadSettings(localStorage));
  const [live, setLive] = useState<Candle[]>([]);
  const [replay, setReplay] = useState<ReplayState>(idleReplay);
  const [status, setStatus] = useState('connecting');
  const [error, setError] = useState<string | null>(null);
  const [drawings, setDrawings] = useState<Drawing[]>(() => loadDrawings(localStorage, settings.symbol));
  const [selected, setSelected] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>('cursor');
  const [sync, setSync] = useState<{ busy: boolean; msg: string | null }>({ busy: false, msg: null });
  const [showScreener, setShowScreener] = useState(false);
  const [cmpInput, setCmpInput] = useState(settings.compareSymbol ?? '');
  const [compareLive, setCompareLive] = useState<Candle[]>([]);
  const [compareError, setCompareError] = useState<string | null>(null);

  const alertsApi = useAlerts(settings.symbol, live);
  const history = useRef(new History()).current;
  const liveRef = useRef(live);
  liveRef.current = live;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const loadingOlder = useRef(false);
  const compareLiveRef = useRef(compareLive);
  compareLiveRef.current = compareLive;
  const loadingOlderCmp = useRef(false);
  /** Vela de referencia del rebase: se fija una vez cargado el histórico y se reinicia al cambiar comparación o intervalo. */
  const compareAnchor = useRef<number | undefined>(undefined);
  const compareReady = useRef(false);

  const ivMs = INTERVAL_MS[settings.interval];
  const isStock = isStockSymbol(settings.symbol);
  const [hasKey, setHasKey] = useState(() => stockKey() !== '');
  /** Cambia al guardar una clave para volver a pedir las velas. */
  const [keyVersion, setKeyVersion] = useState(0);
  const onKeySaved = () => {
    setHasKey(true);
    setEditKey(false);
    setKeyVersion((v) => v + 1);
  };
  const [keyNotice, setKeyNotice] = useState(!hasKey && !hideKeyNotice);
  const [editKey, setEditKey] = useState(false);
  const bars = visibleBars(replay, live);

  useEffect(() => {
    saveSettingsTracked(localStorage, settings, Date.now());
  }, [settings]);

  useEffect(() => {
    preloadGis();
  }, []);

  /* ---------- carga de datos y stream ---------- */

  useEffect(() => {
    const ac = new AbortController();
    setLive([]);
    setReplay(exitReplay());
    setError(null);
    fetchCandles(settings.symbol, settings.interval, 1000, ac.signal)
      .then((rows) => setLive((b) => mergeCandles(rows, b)))
      .catch((e: unknown) => {
        // El límite de consultas tiene su propio aviso (LimitNotice).
        if (!ac.signal.aborted && !(e instanceof RateLimitError)) setError(e instanceof Error ? e.message : String(e));
      });
    const stream = openCandleStream(settings.symbol, settings.interval, {
      onEvent: (e) => {
        setLive((b) => mergeCandles(b, [e.candle]));
        setReplay((r) => pushLive(r, e.candle));
      },
      onStatus: (st) => {
        setStatus(st);
        // En acciones «polling» llega tras cada consulta correcta: el error anterior ya no vale.
        if (st === 'polling') setError(null);
      },
      onReconnect: () => {
        // El stream solo trae la vela en curso: se piden por REST las del corte.
        const last = liveRef.current[liveRef.current.length - 1];
        const limit = backfillLimit(last?.time, Date.now(), minIntervalMs(settings.interval));
        fetchCandles(settings.symbol, settings.interval, limit, ac.signal)
          .then((rows) => {
            if (ac.signal.aborted) return;
            setLive((b) => mergeCandles(b, rows));
            setReplay((r) => rows.reduce(pushLive, r));
          })
          .catch(() => {
            /* sin red otra vez: el siguiente corte volverá a intentarlo */
          });
      },
    });
    return () => {
      ac.abort();
      stream.close();
    };
  }, [settings.symbol, settings.interval, keyVersion]);

  /* ---------- símbolo comparado: histórico + stream propio ---------- */

  useEffect(() => {
    const sym = settings.compareSymbol;
    setCompareLive([]);
    setCompareError(null);
    compareAnchor.current = undefined;
    compareReady.current = false;
    loadingOlderCmp.current = false;
    if (!sym) return;
    const ac = new AbortController();
    fetchCandles(sym, settings.interval, 1000, ac.signal)
      .then((rows) => {
        compareReady.current = true;
        setCompareLive((b) => mergeCandles(rows, b));
      })
      .catch((e: unknown) => {
        if (!ac.signal.aborted && !(e instanceof RateLimitError)) setCompareError(`Comparación ${sym}: ${e instanceof Error ? e.message : String(e)}`);
      });
    const stream = openCandleStream(sym, settings.interval, {
      onEvent: (e) => setCompareLive((b) => mergeCandles(b, [e.candle])),
      onStatus: () => {},
    });
    return () => {
      ac.abort();
      stream.close();
    };
  }, [settings.symbol, settings.compareSymbol, settings.interval, keyVersion]);

  const compare = useMemo(() => {
    if (!settings.compareSymbol) return undefined;
    if (compareReady.current && compareAnchor.current === undefined) {
      const have = new Set(bars.map((b) => b.time));
      compareAnchor.current = compareLive.find((o) => have.has(o.time))?.time;
    }
    return rebaseToMain(bars, compareLive, compareAnchor.current);
  }, [settings.compareSymbol, bars, compareLive]);

  const needOlder = useCallback(() => {
    const first = liveRef.current[0];
    if (loadingOlder.current || !first) return;
    const { symbol, interval } = settingsRef.current;
    loadingOlder.current = true;
    fetchOlderCandles(symbol, interval, first.time)
      .then((rows) => {
        const s = settingsRef.current;
        if (rows.length > 0 && s.symbol === symbol && s.interval === interval) {
          setLive((b) => mergeCandles(rows, b));
        }
      })
      .catch(() => {})
      .finally(() => {
        loadingOlder.current = false;
      });

    // la comparación pagina a la vez, para que la línea no se quede sin datos a la izquierda
    const cmp = settingsRef.current.compareSymbol;
    const firstCmp = compareLiveRef.current[0];
    if (cmp && firstCmp && !loadingOlderCmp.current) {
      loadingOlderCmp.current = true;
      fetchOlderCandles(cmp, interval, firstCmp.time)
        .then((rows) => {
          const s = settingsRef.current;
          if (rows.length > 0 && s.compareSymbol === cmp && s.interval === interval) {
            setCompareLive((b) => mergeCandles(rows, b));
          }
        })
        .catch(() => {})
        .finally(() => {
          loadingOlderCmp.current = false;
        });
    }
  }, []);

  /* ---------- dibujos ---------- */

  useEffect(() => {
    setDrawings(loadDrawings(localStorage, settings.symbol));
    setSelected(null);
    history.clear();
  }, [settings.symbol, history]);

  const commit = (next: Drawing[], key = '') => {
    history.remember(drawings, key);
    setDrawings(next);
    saveDrawingsTracked(localStorage, settings.symbol, next, Date.now());
  };

  const onCreate = (d: Drawing) => {
    commit([...drawings, d]);
    setSelected(d.id);
    setTool('cursor');
  };

  const onEdit = (next: Drawing) => {
    commit(drawings.map((d) => (d.id === next.id ? next : d)));
  };

  const deleteSelected = () => {
    if (selected) {
      commit(drawings.filter((d) => d.id !== selected));
      setSelected(null);
    }
  };

  const undo = () => {
    const prev = history.undo(drawings);
    if (prev) {
      setDrawings(prev);
      saveDrawingsTracked(localStorage, settings.symbol, prev, Date.now());
    }
  };

  const redo = () => {
    const next = history.redo(drawings);
    if (next) {
      setDrawings(next);
      saveDrawingsTracked(localStorage, settings.symbol, next, Date.now());
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        deleteSelected();
      } else if (e.key === 'Escape') {
        setTool('cursor');
        setSelected(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /* ---------- replay ---------- */

  useEffect(() => {
    if (!replay.playing) return;
    const id = setInterval(() => setReplay((r) => stepReplay(r, 1)), tickMs(replay));
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replay.playing, replay.speedIdx]);

  /* ---------- ajustes ---------- */

  const changeSymbol = (raw: string) => {
    const s = normalizeSymbol(raw);
    if (!isValidSymbol(s)) return;
    setSettings((v) => ({
      ...v,
      symbol: s,
      compareSymbol: v.compareSymbol === s ? null : v.compareSymbol,
      interval: fitInterval(s, v.interval),
      extraIntervals: v.extraIntervals.map((iv) => fitInterval(s, iv)),
    }));
    if (settings.compareSymbol === s) setCmpInput('');
  };

  /** null quita la comparación. No se compara un símbolo consigo mismo. */
  const changeCompare = (raw: string | null) => {
    if (raw === null || raw.trim() === '') {
      setSettings((v) => ({ ...v, compareSymbol: null }));
      setCmpInput('');
      return;
    }
    const s = normalizeSymbol(raw);
    if (!isValidSymbol(s) || s === settings.symbol) return;
    setSettings((v) => ({ ...v, compareSymbol: s }));
    setCmpInput(s);
  };

  const toggleIndicator = (k: keyof IndicatorToggles) =>
    setSettings((v) => ({ ...v, indicators: { ...v.indicators, [k]: !v.indicators[k] } }));

  const doSync = async () => {
    setSync({ busy: true, msg: null });
    try {
      if (!isSignedIn()) await signIn();
      await syncWithDrive(localStorage, createDriveClient(getToken), Date.now());
      const s = loadSettings(localStorage);
      setSettings(s);
      setCmpInput(s.compareSymbol ?? '');
      setDrawings(loadDrawings(localStorage, s.symbol));
      setSelected(null);
      history.clear();
      setSync({ busy: false, msg: 'Sincronizado' });
    } catch (e) {
      if (e instanceof DriveError && e.status === 401) {
        invalidateToken();
        setSync({ busy: false, msg: 'La sesión de Google ha caducado. Pulsa de nuevo para volver a entrar.' });
        return;
      }
      setSync({ busy: false, msg: e instanceof Error ? e.message : String(e) });
    }
  };

  // En replay se ocultan: con datos en vivo enseñarían lo que pasa después del corte.
  const extras = replay.active ? [] : settings.extraIntervals;
  const setExtras = (next: Settings['extraIntervals']) => setSettings((v) => ({ ...v, extraIntervals: next }));

  const inWatch = settings.watchlist.includes(settings.symbol);

  const captureRef = useRef<(() => HTMLCanvasElement | null) | null>(null);
  const exportCsv = () => downloadCsv(bars, exportFileName(settings.symbol, settings.interval, 'csv'));
  const exportPng = () => {
    const canvas = captureRef.current?.();
    if (!canvas) return;
    void downloadCanvasPng(canvas, exportFileName(settings.symbol, settings.interval, 'png'));
  };

  return (
    <div className="app">
      <header className="bar">
        <a className="home-link" href="#/" title="Ir a la página principal">
          <Logo />
        </a>
        <SymbolSearch value={settings.symbol} onSelect={changeSymbol} />
        <div className="group">
          {intervalsFor(settings.symbol).map((iv) => (
            <button
              key={iv}
              className={iv === settings.interval ? 'on' : ''}
              onClick={() => setSettings((v) => ({ ...v, interval: iv }))}
            >
              {iv}
            </button>
          ))}
        </div>
        {!replay.active && (
          <button
            disabled={settings.extraIntervals.length >= MAX_EXTRA_PANES}
            onClick={() => setExtras([...settings.extraIntervals, settings.interval === '1d' ? '1h' : '1d'])}
          >
            + Gráfica
          </button>
        )}
        <select
          aria-label="Tipo de gráfico"
          value={settings.chartType}
          onChange={(e) => {
            const v = e.target.value;
            if (isChartType(v)) setSettings((s) => ({ ...s, chartType: v }));
          }}
        >
          {CHART_TYPES.map((t) => (
            <option key={t} value={t}>
              {CHART_TYPE_LABELS[t]}
            </option>
          ))}
        </select>
        <div className="group">
          <input
            aria-label="Comparar con"
            placeholder="Comparar con…"
            value={cmpInput}
            onChange={(e) => setCmpInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') changeCompare(cmpInput);
            }}
          />
          <button onClick={() => changeCompare(cmpInput)}>Comparar</button>
          {settings.compareSymbol && <button onClick={() => changeCompare(null)}>Quitar {settings.compareSymbol}</button>}
        </div>
        <details className="menu">
          <summary>Indicadores</summary>
          <div className="menu-body">
          {INDICATOR_LABELS.map(([k, label]) => (
            <label key={k} className="chk">
              <input type="checkbox" checked={settings.indicators[k]} onChange={() => toggleIndicator(k)} />
              {label}
            </label>
          ))}
          </div>
        </details>
        <ExportMenu disabled={bars.length === 0} onCsv={exportCsv} onPng={exportPng} />
        {syncAvailable() && (
          <div className="group">
            <button onClick={doSync} disabled={sync.busy}>
              {sync.busy ? 'Sincronizando…' : 'Sincronizar Drive'}
            </button>
            {sync.msg && <span className="sync-msg">{sync.msg}</span>}
          </div>
        )}
        <button className={editKey ? 'on' : ''} onClick={() => setEditKey((v) => !v)}>
          Clave de acciones
        </button>
        <button className={showScreener ? 'on' : ''} onClick={() => setShowScreener((v) => !v)}>
          Screener
        </button>
        {(!isStock || hasKey) && status !== 'polling' && <span className={`status ${status}`}>{STATUS_LABELS[status] ?? status}</span>}
      </header>
      {editKey && <StockKeyForm banner replace={hasKey} onSaved={onKeySaved} onDismiss={() => setEditKey(false)} />}
      {!editKey && keyNotice && !hasKey && !isStock && (
        <StockKeyForm
          banner
          onSaved={onKeySaved}
          onDismiss={() => setKeyNotice(false)}
        />
      )}

      <div className="main">
        <aside className="tools">
          {TOOLS.map(([t, label]) => (
            <button key={t} className={t === tool ? 'on' : ''} onClick={() => setTool(t)}>
              {label}
            </button>
          ))}
          <hr />
          <button onClick={undo} disabled={!history.canUndo()}>
            Deshacer
          </button>
          <button onClick={redo} disabled={!history.canRedo()}>
            Rehacer
          </button>
          <button onClick={deleteSelected} disabled={!selected}>
            Borrar
          </button>
        </aside>

        <section className="chart">
            <div className={`panes n${extras.length + 1}`}>
              <div className="pane">
                <div className="pane-plot">
              {isStock && (!hasKey || error?.includes('no válida')) ? (
                <>
                  {error && <div className="error">{error}</div>}
                  <StockKeyForm onSaved={onKeySaved} />
                </>
              ) : (
                error && <div className="error">{error}</div>
              )}
              {compareError && <div className="error">{compareError}</div>}
              {(isStock || isStockSymbol(settings.compareSymbol ?? '')) && <LimitNotice />}
              <Chart
                bars={bars}
                ivMs={ivMs}
                indicators={settings.indicators}
                chartType={settings.chartType}
                drawings={drawings}
                alerts={alertsApi.alerts}
                selectedId={selected}
                tool={tool}
                onCreate={onCreate}
                onSelect={setSelected}
                onEdit={onEdit}
                onNeedOlder={needOlder}
                captureRef={captureRef}
                compare={compare}
              />
                </div>
              </div>
              {extras.map((iv, i) => (
                <Pane
                  key={`${i}-${settings.symbol}-${iv}-${keyVersion}`}
                  symbol={settings.symbol}
                  interval={iv}
                  indicators={settings.indicators}
                  chartType={settings.chartType}
                  drawings={drawings}
                  onInterval={(next) => setExtras(extras.map((x, j) => (j === i ? next : x)))}
                  onClose={() => setExtras(extras.filter((_, j) => j !== i))}
                />
              ))}
            </div>
        </section>

        <aside className="watch">
          <h3>Watchlist</h3>
          <button
            onClick={() =>
              setSettings((v) => ({
                ...v,
                watchlist: inWatch ? removeFromWatchlist(v.watchlist, v.symbol) : addToWatchlist(v.watchlist, v.symbol),
              }))
            }
          >
            {inWatch ? 'Quitar actual' : 'Añadir actual'}
          </button>
          <ul>
            {settings.watchlist.map((s) => (
              <li key={s} className={s === settings.symbol ? 'on' : ''}>
                <button className="link" onClick={() => changeSymbol(s)}>
                  {s}
                </button>
                <button
                  className="x"
                  aria-label={`Quitar ${s}`}
                  onClick={() => setSettings((v) => ({ ...v, watchlist: removeFromWatchlist(v.watchlist, s) }))}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
          <AlertsPanel api={alertsApi} />
        </aside>
      </div>

      {showScreener && (
        <ScreenerView
          symbols={settings.watchlist.filter((s) => !isStockSymbol(s))}
          interval={settings.interval}
          current={settings.symbol}
          columns={settings.screenerColumns}
          onColumnsChange={(cols) => setSettings((v) => ({ ...v, screenerColumns: cols }))}
          onSelect={changeSymbol}
          onClose={() => setShowScreener(false)}
        />
      )}

      <footer className="replay">
        {!replay.active ? (
          <button onClick={() => setReplay(startReplay(live, Math.max(live.length - 100, 0), replay.speedIdx))}>
            Replay
          </button>
        ) : (
          <>
            <button onClick={() => setReplay((r) => stepReplay(r, -1))}>◀</button>
            <button onClick={() => setReplay((r) => togglePlay(r))}>{replay.playing ? 'Pausa' : 'Play'}</button>
            <button onClick={() => setReplay((r) => stepReplay(r, 1))}>▶</button>
            <button onClick={() => setReplay((r) => cycleSpeed(r))}>{REPLAY_SPEEDS[replay.speedIdx]}x</button>
            <input
              type="range"
              min={0}
              max={Math.max(replay.full.length - 2, 0)}
              value={Math.min(replay.cut, Math.max(replay.full.length - 2, 0))}
              onChange={(e) => setReplay((r) => setCut(r, Number(e.target.value)))}
            />
            <button onClick={() => setReplay(exitReplay())}>Salir</button>
          </>
        )}
        {/* Aviso del archivo NOTICE de lightweight-charts: su licencia pide mostrarlo. */}
        <span className="muted attribution">
          TradingView Lightweight Charts™ · Copyright (с) 2025{' '}
          <a href="https://www.tradingview.com/" target="_blank" rel="noopener">
            TradingView, Inc.
          </a>
        </span>
      </footer>
    </div>
  );
}
