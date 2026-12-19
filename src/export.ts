import type { Candle } from './indicators';

export const CSV_HEADER = 'time,open,high,low,close,volume';

/**
 * Velas en CSV: una fila por vela, con el tiempo de apertura en ISO 8601 (UTC).
 * Los números se escriben tal cual vienen, sin redondear. Lanza RangeError si alguna vela tiene un tiempo no válido.
 */
export function candlesToCsv(bars: readonly Candle[]): string {
  const rows = bars.map((b) => [new Date(b.time).toISOString(), b.open, b.high, b.low, b.close, b.volume].join(','));
  return [CSV_HEADER, ...rows].join('\n') + '\n';
}

/** Nombre de archivo seguro: SIMBOLO_intervalo_AAAAMMDD.ext (la fecha es la de la exportación, en UTC). */
export function exportFileName(symbol: string, interval: string, ext: 'csv' | 'png', now: Date = new Date()): string {
  const safeSymbol = symbol.replace(/[^A-Za-z0-9_-]/g, '').toUpperCase() || 'chart';
  const safeInterval = interval.replace(/[^A-Za-z0-9_-]/g, '') || 'iv';
  const day = now.toISOString().slice(0, 10).replace(/-/g, '');
  return `${safeSymbol}_${safeInterval}_${day}.${ext}`;
}

/** Dispara la descarga de un Blob en el navegador. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCsv(bars: readonly Candle[], fileName: string): void {
  downloadBlob(new Blob([candlesToCsv(bars)], { type: 'text/csv;charset=utf-8' }), fileName);
}

/**
 * Junta capas de canvas en una sola imagen, con la primera como base y el tamaño de esta.
 * Las capas siguientes se escalan al tamaño de la base, porque el canvas de dibujos y el de la
 * librería pueden tener resoluciones distintas según el devicePixelRatio.
 */
export function mergeLayers(layers: readonly HTMLCanvasElement[]): HTMLCanvasElement | null {
  const [base, ...rest] = layers;
  if (!base) return null;
  const out = document.createElement('canvas');
  out.width = base.width;
  out.height = base.height;
  const ctx = out.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(base, 0, 0);
  for (const l of rest) ctx.drawImage(l, 0, 0, out.width, out.height);
  return out;
}

export function downloadCanvasPng(canvas: HTMLCanvasElement, fileName: string): Promise<void> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) return reject(new Error('No se pudo generar el PNG'));
      downloadBlob(blob, fileName);
      resolve();
    }, 'image/png');
  });
}
