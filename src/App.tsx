import { LOCALE } from './format';
import { Capacitor } from '@capacitor/core';
import { Logo } from './Logo';
import { ExportMenu } from './ExportMenu';
import { useEffect, useRef, useState, type CSSProperties, useSyncExternalStore } from 'react';
import { Chart, type Tool } from './Chart';
import { CHART_TYPES, CHART_TYPE_LABELS, isChartType, subPaneLabels } from './chartTypes';
import { AlertsPanel } from './Alerts';
import { AlertNotices } from './AlertNotices';
import { useAlerts } from './useAlerts';
import { useWatchAlerts } from './watchAlerts';
import { useServerAlerts } from './alertSync';
import { INTERVAL_MS } from './binance';
import { Pane } from './Pane';
import { stockKey, fitInterval, intervalsFor } from './market';
import { usesApi } from './apiSource';
import { usesAlpha } from './alphavantage';
import { SettingsPanel } from './SettingsPanel';
import { StockKeyForm, TorontoNotice } from './StockKeyForm';
import { LimitNotice } from './LimitNotice';
import { ChartLoader } from './ChartLoader';
import { useCandles } from './useCandles';
import { useEur } from './fx';
import { isStockSymbol, isUsStockSymbol, stockParts } from './stockSymbol';
import { onSaveFailedChange, onSnapshotApplied, saveDrawingsTracked, saveFailed, saveSettingsTracked } from './backup';
import { createDriveClient, DriveError, syncWithDrive } from './drive';
import { downloadCanvasPng, downloadCsv, exportFileName } from './export';
import { LINE_KINDS } from './alerts';
import { drawingsKey, History, loadDrawings, type Drawing } from './drawings';
import { getToken, invalidateToken, isSignedIn, preloadGis, signIn, signOut } from './google-auth';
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
  adoptShared,
  isValidSymbol,
  loadSettings,
  MAX_EXTRA_PANES,
  normalizeSymbol,
  removeFromWatchlist,
  SETTINGS_KEY,
  type IndicatorToggles,
  type Settings,
} from './settings';
import { ScreenerView } from './ScreenerView';
import { Favorites } from './Favorites';
import { SymbolSearch } from './SymbolSearch';
import { QuoteSelect } from './QuoteSelect';
import { errMsg } from './errMsg';
import { tr } from './i18n';
import { onOpenSymbol } from './openSymbol';
import { Menu } from './Menu';
import { useBackClose } from './native-back';
import { focusAfterRemove } from './focusAfterRemove';

const TOOLS: readonly (readonly [Tool, string])[] = [
  ['cursor', 'Cursor'],
  ['trend', tr('Tendencia', 'Trend')],
  ['ray', tr('Rayo', 'Ray')],
  ['extended', tr('Línea ext.', 'Ext. line')],
  ['arrow', tr('Flecha', 'Arrow')],
  ['measure', tr('Medir', 'Measure')],
  ['hline', tr('Línea H', 'H line')],
  ['vline', tr('Línea V', 'V line')],
  ['rect', tr('Rectángulo', 'Rectangle')],
  ['fib', 'Fibonacci'],
  ['text', tr('Texto', 'Text')],
];

const INDICATOR_LABELS: readonly (readonly [keyof IndicatorToggles, string])[] = [
  ['sma20', 'SMA 20'],
  ['ema50', 'EMA 50'],
  ['boll', 'Bollinger'],
  ['volume', tr('Volumen', 'Volume')],
  ['rsi', 'RSI'],
  ['macd', 'MACD'],
  ['kdj', 'KDJ'],
  ['atr', 'ATR'],
  ['stoch', tr('Estocástico', 'Stochastic')],
  ['cci', 'CCI'],
  ['willr', 'Williams %R'],
  ['momentum', 'Momentum'],
  ['adx', 'ADX'],
];

const STATUS_LABELS: Record<string, string> = {
  connecting: tr('conectando', 'connecting'),
  open: tr('en vivo', 'live'),
  reconnecting: tr('reconectando', 'reconnecting'),
  closed: tr('sin conexión', 'offline'),
};

// En UTC, como el eje del gráfico.
const replayDate = (ms: number) =>
  `${new Date(ms).toLocaleString(LOCALE, { timeZone: 'UTC', dateStyle: 'short', timeStyle: 'short' })} UTC`;

export function App() {
  const [settings, setSettings] = useState<Settings>(() => loadSettings(localStorage));
  const [replay, setReplay] = useState<ReplayState>(idleReplay);
  const [drawings, setDrawings] = useState<Drawing[]>(() => loadDrawings(localStorage, settings.symbol));
  const [selected, setSelected] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>('cursor');
  const [sync, setSync] = useState<{ busy: boolean; msg: string | null }>({ busy: false, msg: null });
  const [showScreener, setShowScreener] = useState(false);
  /** La app abre en los favoritos; la web, en la gráfica. */
  const [home, setHome] = useState(() => Capacitor.isNativePlatform());
  /** Cambia al guardar una clave para volver a pedir las velas. */
  const [keyVersion, setKeyVersion] = useState(0);
  const { bars: live, error, status, needOlder } = useCandles(settings.symbol, settings.interval, keyVersion, {
    onReset: () => setReplay(exitReplay()),
    onCandle: (c) => setReplay((r) => pushLive(r, c)),
  });
  const alertsApi = useAlerts(settings.symbol, settings.interval, live);
  const watched = useWatchAlerts(settings.watchlist, settings.symbol);
  const synced = useServerAlerts();
  const history = useRef(new History()).current;
  const ivMs = INTERVAL_MS[settings.interval];
  const isStock = isStockSymbol(settings.symbol);
  const [hasKey, setHasKey] = useState(() => stockKey() !== '');
  const onKeySaved = () => {
    setHasKey(true);
    setKeyVersion((v) => v + 1);
  };
  const [showSettings, setShowSettings] = useState(false);
  /** Hay una clave que sirve para el valor abierto. */
  const stockReady = hasKey || usesApi(settings.symbol) || usesAlpha(settings.symbol);
  const onAlphaSaved = () => {
    // Alpha Vantage no tiene intradía: se ajustan las temporalidades abiertas.
    changeSymbol(settings.symbol);
    setKeyVersion((v) => v + 1);
  };
  useBackClose(Capacitor.isNativePlatform() && !home, () => setHome(true));
  useBackClose(showScreener, () => setShowScreener(false));
  useBackClose(showSettings, () => setShowSettings(false));
  /** En euros solo se mira: los dibujos y las alertas están guardados en dólares. */
  // La conversión a euros usa el cambio EUR/USD: solo vale para acciones de EE. UU.
  const eur = isUsStockSymbol(settings.symbol) && settings.stockCurrency === 'EUR';
  const fx = useEur(visibleBars(replay, live), settings.interval, eur);
  const bars = fx.bars;
  const unsaved = useSyncExternalStore(onSaveFailedChange, saveFailed);

  useEffect(() => {
    saveSettingsTracked(localStorage, settings, Date.now());
  }, [settings]);

  useEffect(() => {
    preloadGis();
  }, []);

  /* ---------- dibujos ---------- */

  useEffect(() => {
    setDrawings(loadDrawings(localStorage, settings.symbol));
    setSelected(null);
    // un dibujo a medias está anclado a precios del símbolo anterior
    setTool('cursor');
    history.clear();
  }, [settings.symbol, history]);

  // En EUR no se dibuja, venga el cambio de este selector, de otra pestaña o de una sincronización.
  useEffect(() => {
    if (!eur) return;
    setTool('cursor');
    setSelected(null);
  }, [eur]);

  // Una sincronización puede haber empezado en Home y terminar con las gráficas ya abiertas.
  useEffect(
    () =>
      onSnapshotApplied(() => {
        const s = loadSettings(localStorage);
        setSettings(s);
        setDrawings(loadDrawings(localStorage, s.symbol));
        setSelected(null);
        history.clear();
      }),
    [history],
  );

  // Lo guardado desde otra pestaña se recoge antes de que esta lo pise.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === SETTINGS_KEY) {
        setSettings((v) => adoptShared(v, loadSettings(localStorage)));
      } else if (e.key === drawingsKey(settings.symbol)) {
        setDrawings(loadDrawings(localStorage, settings.symbol));
        setSelected(null);
        history.clear();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [settings.symbol, history]);

  const commit = (next: Drawing[], key = '') => {
    history.remember(drawings, key);
    setDrawings(next);
    saveDrawingsTracked(localStorage, settings.symbol, next, Date.now());
    alertsApi.relink(next);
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

  const selectedLine = drawings.find((d) => d.id === selected && LINE_KINDS.includes(d.kind));
  const lineArmed = alertsApi.alerts.some((a) => a.line?.drawing === selected && a.firedAt === null);

  const undo = () => {
    const prev = history.undo(drawings);
    if (prev) {
      setDrawings(prev);
      saveDrawingsTracked(localStorage, settings.symbol, prev, Date.now());
      alertsApi.relink(prev);
    }
  };

  const redo = () => {
    const next = history.redo(drawings);
    if (next) {
      setDrawings(next);
      saveDrawingsTracked(localStorage, settings.symbol, next, Date.now());
      alertsApi.relink(next);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') return;
      // Con un diálogo modal abierto, los atajos no deben actuar sobre lo que queda detrás.
      if (t.closest?.('dialog[open]')) return;
      // En un desplegable, Supr y Retroceso no deben borrar dibujos; el resto de atajos sí valen.
      if (t.tagName === 'SELECT' && (e.key === 'Delete' || e.key === 'Backspace')) return;
      if (showSettings && e.key === 'Escape') {
        setShowSettings(false);
        return;
      }
      // Con el screener abierto la gráfica no se ve: los atajos no deben tocar sus dibujos.
      if (showScreener || home) {
        if (e.key === 'Escape') setShowScreener(false);
        return;
      }
      if (eur) return;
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

  // Al entrar o salir desaparece el botón pulsado: el foco pasa a su relevo en vez de perderse.
  const replayButton = useRef<HTMLButtonElement>(null);
  const wasReplaying = useRef(false);
  useEffect(() => {
    if (wasReplaying.current === replay.active) return;
    wasReplaying.current = replay.active;
    if (document.activeElement === document.body) replayButton.current?.focus();
  }, [replay.active]);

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
      interval: fitInterval(s, v.interval),
      extraIntervals: v.extraIntervals.map((iv) => fitInterval(s, iv)),
    }));
  };

  const openChart = (symbol: string) => {
    changeSymbol(symbol);
    setShowSettings(false);
    setHome(false);
  };

  const openChartRef = useRef(openChart);
  openChartRef.current = openChart;
  useEffect(
    () =>
      onOpenSymbol((symbol) => {
        setShowScreener(false);
        openChartRef.current(symbol);
      }),
    [],
  );

  const toggleIndicator = (k: keyof IndicatorToggles) =>
    setSettings((v) => ({ ...v, indicators: { ...v.indicators, [k]: !v.indicators[k] } }));

  const doSync = async () => {
    setSync({ busy: true, msg: null });
    try {
      if (!isSignedIn()) await signIn();
      await syncWithDrive(localStorage, createDriveClient(getToken), Date.now());
      setSync({ busy: false, msg: tr('Sincronizado', 'Synced') });
    } catch (e) {
      if (e instanceof DriveError && e.status === 401) {
        invalidateToken();
        setSync({ busy: false, msg: tr('La sesión de Google ha caducado. Pulsa de nuevo para volver a entrar.', 'Your Google session has expired. Sign in again to continue.') });
        return;
      }
      setSync({ busy: false, msg: errMsg(e) });
    }
  };

  const doSignOut = () => {
    signOut();
    setSync({ busy: false, msg: tr('Sesión cerrada. Tus datos siguen en este dispositivo.', 'Signed out. Your data is still on this device.') });
  };

  // En replay se ocultan: con datos en vivo enseñarían lo que pasa después del corte.
  const extras = replay.active ? [] : settings.extraIntervals;
  const setExtras = (next: Settings['extraIntervals']) => setSettings((v) => ({ ...v, extraIntervals: next }));

  const inWatch = settings.watchlist.includes(settings.symbol);

  const captureRef = useRef<(() => HTMLCanvasElement | null) | null>(null);
  const exportFailed = (e: unknown) => window.alert(`${tr('No se pudo exportar', 'Export failed')}: ${errMsg(e)}`);
  const exportCsv = () => {
    downloadCsv(bars, exportFileName(eur ? `${settings.symbol}-EUR` : settings.symbol, settings.interval, 'csv')).catch(exportFailed);
  };
  const exportPng = () => {
    const canvas = captureRef.current?.();
    if (!canvas) return;
    downloadCanvasPng(canvas, exportFileName(eur ? `${settings.symbol}-EUR` : settings.symbol, settings.interval, 'png')).catch(exportFailed);
  };

  return (
    <div className={showScreener ? 'app screener-open' : home ? 'app home-open' : 'app'}>
      <header className="bar">
        {Capacitor.isNativePlatform() ? (
          <button className="home-button" aria-label={tr('Inicio', 'Home')} onClick={() => setHome(true)}>
            <Logo />
          </button>
        ) : (
          <a className="home-link" href="#/" title={tr('Ir a la página principal', 'Go to the home page')}>
            <Logo />
          </a>
        )}
        {!home && <SymbolSearch value={settings.symbol} onSelect={changeSymbol} />}
        <QuoteSelect symbol={settings.symbol} onSelect={changeSymbol} />
        {isUsStockSymbol(settings.symbol) && (
          <select
            aria-label={tr('Moneda de la acción', 'Stock currency')}
            value={settings.stockCurrency}
            onChange={(e) => {
              const stockCurrency = e.target.value === 'EUR' ? 'EUR' : 'USD';
              setTool('cursor');
              setSelected(null);
              setSettings((s) => ({ ...s, stockCurrency }));
            }}
          >
            <option>USD</option>
            <option>EUR</option>
          </select>
        )}
        {eur && <span className="sync-msg">{tr('Dibujos y alertas, solo en USD', 'Drawings and alerts, USD only')}</span>}
        <div className="group intervals">
          {intervalsFor(settings.symbol).map((iv) => (
            <button
              key={iv}
              className={iv === settings.interval ? 'on' : ''}
              aria-pressed={iv === settings.interval}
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
            {tr('+ Gráfica', '+ Chart')}
          </button>
        )}
        <select
          aria-label={tr('Tipo de gráfico', 'Chart type')}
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
        <Menu label={tr('Indicadores', 'Indicators')}>
          {() =>
            INDICATOR_LABELS.map(([k, label]) => (
              <label key={k} className="chk">
                <input type="checkbox" checked={settings.indicators[k]} onChange={() => toggleIndicator(k)} />
                {label}
              </label>
            ))
          }
        </Menu>
        <ExportMenu disabled={bars.length === 0} onCsv={exportCsv} onPng={exportPng} />
        {/* En la app, Ajustes está en la pantalla de inicio. */}
        {!Capacitor.isNativePlatform() && (
          <button className={showSettings ? 'on' : ''} aria-expanded={showSettings} onClick={() => setShowSettings((v) => !v)}>
            {tr('Ajustes', 'Settings')}
          </button>
        )}
        <button onClick={() => setShowScreener(true)}>
          Screener
        </button>
        {replay.active ? (
          <span className="status replaying">replay · {replayDate(replay.full[replay.cut]?.time ?? 0)}</span>
        ) : (
          (!isStock || stockReady) && status !== 'polling' && <span className={`status ${status}`}>{STATUS_LABELS[status] ?? status}</span>
        )}
      </header>
      {showSettings && (
        <SettingsPanel hasKey={hasKey} onKeySaved={onKeySaved} onAlphaSaved={onAlphaSaved} sync={sync} onSync={doSync} signedIn={isSignedIn()} onSignOut={doSignOut} onClose={() => setShowSettings(false)} />
      )}

      <main className="main">
        <h1 className="sr-only">{tr('Gráfica de', 'Chart of')} {settings.symbol}</h1>
        <aside className="tools" aria-label={tr('Herramientas de dibujo', 'Drawing tools')}>
          {TOOLS.map(([t, label]) => (
            <button key={t} className={t === tool ? 'on' : ''} aria-pressed={t === tool} disabled={eur && t !== 'cursor'} onClick={() => setTool(t)}>
              {label}
            </button>
          ))}
          <hr />
          <button onClick={undo} disabled={eur || !history.canUndo()}>
            {tr('Deshacer', 'Undo')}
          </button>
          <button onClick={redo} disabled={eur || !history.canRedo()}>
            {tr('Rehacer', 'Redo')}
          </button>
          <button
            className={lineArmed ? 'on' : ''}
            aria-pressed={lineArmed}
            disabled={eur || !selectedLine}
            title={tr('Avisar cuando el precio cruce la línea seleccionada', 'Alert when the price crosses the selected line')}
            onClick={() => selectedLine && void alertsApi.toggleLine(selectedLine)}
          >
            {tr('Avisar', 'Alert')}
          </button>
          <button onClick={deleteSelected} disabled={!selected}>
            {tr('Borrar', 'Delete')}
          </button>
        </aside>

        <section className="chart" aria-label={tr('Gráfico', 'Chart')} style={{ '--subpanes': subPaneLabels(settings.indicators).length } as CSSProperties}>
            <div className={`panes n${extras.length + 1}`}>
              <div className="pane">
                <div className="pane-plot">
              {isStock && (!stockReady || (!usesAlpha(settings.symbol) && error?.includes(tr('Clave de Twelve Data no válida', 'Invalid Twelve Data key')))) ? (
                <>
                  {error && <div className="error" role="alert">{error}</div>}
                  <StockKeyForm onSaved={onKeySaved} replace={hasKey} symbol={settings.symbol} onOpen={changeSymbol} onAlphaSaved={onAlphaSaved} />
                </>
              ) : (
                error && (
                  <div className="error" role="alert">
                    {error}
                    {stockParts(settings.symbol)?.country === 'Canada' && !usesAlpha(settings.symbol) && /\bplan\b|not found|no tiene precios/i.test(error) && (
                      <div>
                        <TorontoNotice ticker={stockParts(settings.symbol)!.ticker} onOpen={changeSymbol} onAlphaSaved={onAlphaSaved} />
                      </div>
                    )}
                  </div>
                )
              )}
              {fx.error && <div className="error" role="alert">{fx.error}</div>}
              {unsaved && (
                <div className="error" role="alert">
                  {tr('No se han podido guardar los últimos cambios: el almacenamiento está lleno o bloqueado.', 'The latest changes could not be saved: storage is full or blocked.')}
                </div>
              )}
              {isStock && !usesAlpha(settings.symbol) && <LimitNotice />}
              {!error && !fx.error && (!isStock || stockReady) && (
                <ChartLoader key={`${settings.symbol}-${settings.interval}-${keyVersion}`} empty={(eur ? bars : live).length === 0} isStock={isStock && !usesAlpha(settings.symbol)} />
              )}
              <Chart
                bars={bars}
                ivMs={ivMs}
                indicators={settings.indicators}
                chartType={settings.chartType}
                drawings={eur ? [] : drawings}
                alerts={eur ? [] : alertsApi.alerts}
                selectedId={selected}
                tool={tool}
                onCreate={onCreate}
                onSelect={setSelected}
                onEdit={onEdit}
                onNeedOlder={() => {
                  if (!fx.noOlder) needOlder();
                }}
                captureRef={captureRef}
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
                  drawings={eur ? [] : drawings}
                  eur={eur}
                  onInterval={(next) => setExtras(extras.map((x, j) => (j === i ? next : x)))}
                  onClose={() => setExtras(extras.filter((_, j) => j !== i))}
                />
              ))}
            </div>
        </section>

        <aside className="watch" aria-label={tr('Lista de seguimiento', 'Watchlist')}>
          <h2>Watchlist</h2>
          <button
            onClick={() =>
              setSettings((v) => ({
                ...v,
                watchlist: inWatch ? removeFromWatchlist(v.watchlist, v.symbol) : addToWatchlist(v.watchlist, v.symbol),
              }))
            }
          >
            {inWatch ? tr('Quitar actual', 'Remove current') : tr('Añadir actual', 'Add current')}
          </button>
          <ul>
            {settings.watchlist.map((s) => (
              <li key={s} className={s === settings.symbol ? 'on' : ''}>
                <button className="link" aria-current={s === settings.symbol ? 'true' : undefined} onClick={() => changeSymbol(s)}>
                  {s}
                </button>
                <button
                  className="x"
                  aria-label={`${tr('Quitar', 'Remove')} ${s}`}
                  onClick={(e) => {
                    focusAfterRemove(e.currentTarget, ':scope > button');
                    setSettings((v) => ({ ...v, watchlist: removeFromWatchlist(v.watchlist, s) }));
                  }}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
          <AlertsPanel api={alertsApi} readOnly={eur} />
        </aside>
      </main>

      <AlertNotices
        notices={[...alertsApi.notices, ...watched.notices, ...synced.notices]}
        dismiss={(id) => {
          alertsApi.dismiss(id);
          watched.dismiss(id);
          synced.dismiss(id);
        }}
      />

      {home && !showScreener && (
        <Favorites symbols={settings.watchlist} current={settings.symbol} onSelect={openChart} onScreener={() => setShowScreener(true)} onSettings={() => setShowSettings((v) => !v)} />
      )}

      {showScreener && (
        <ScreenerView
          symbols={settings.watchlist.filter((s) => !isStockSymbol(s))}
          interval={settings.interval}
          current={settings.symbol}
          columns={settings.screenerColumns}
          onColumnsChange={(cols) => setSettings((v) => ({ ...v, screenerColumns: cols }))}
          onSelect={(s) => {
            openChart(s);
            setShowScreener(false);
          }}
          onClose={() => setShowScreener(false)}
        />
      )}

      <footer className="replay">
        {!replay.active ? (
          <button ref={replayButton} disabled={live.length < 2} onClick={() => setReplay(startReplay(live, Math.max(live.length - 100, 0), replay.speedIdx))}>
            Replay
          </button>
        ) : (
          <>
            <button aria-label={tr('Vela anterior', 'Previous candle')} onClick={() => setReplay((r) => stepReplay(r, -1))}>◀</button>
            <button ref={replayButton} onClick={() => setReplay((r) => togglePlay(r))}>{replay.playing ? tr('Pausa', 'Pause') : 'Play'}</button>
            <button aria-label={tr('Vela siguiente', 'Next candle')} onClick={() => setReplay((r) => stepReplay(r, 1))}>▶</button>
            <button aria-label={`${tr('Velocidad', 'Speed')} ${REPLAY_SPEEDS[replay.speedIdx]}x`} onClick={() => setReplay((r) => cycleSpeed(r))}>{REPLAY_SPEEDS[replay.speedIdx]}x</button>
            <input
              type="range"
              aria-label={tr('Posición de la reproducción', 'Replay position')}
              aria-valuetext={replayDate(replay.full[replay.cut]?.time ?? 0)}
              min={0}
              max={Math.max(replay.full.length - 2, 0)}
              value={Math.min(replay.cut, Math.max(replay.full.length - 2, 0))}
              onChange={(e) => setReplay((r) => setCut(r, Number(e.target.value)))}
            />
            <button onClick={() => setReplay(exitReplay())}>{tr('Salir', 'Exit')}</button>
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
