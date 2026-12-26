// Iframe aislado y no el <script> de TradingView: el script correría en nuestro origen.
// El formato de esta URL no está documentado; si el panel sale vacío, revisarlo aquí.
const STOCK_SCREENER = `https://www.tradingview-widget.com/embed-widget/screener/?locale=es#${encodeURIComponent(
  JSON.stringify({
    width: '100%',
    height: '100%',
    market: 'spain',
    defaultColumn: 'overview',
    defaultScreen: 'general',
    showToolbar: true,
    colorTheme: 'light',
  }),
)}`;

export function Stocks() {
  return (
    <>
      <div className="screener-head">
        <span className="muted note">
          Datos con retraso de{' '}
          <a href="https://www.tradingview.com/" target="_blank" rel="noopener nofollow" style={{ color: 'inherit' }}>
            TradingView
          </a>
        </span>
      </div>
      <iframe
        title="Screener de acciones"
        src={STOCK_SCREENER}
        sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        className="screener-frame"
      />
    </>
  );
}
