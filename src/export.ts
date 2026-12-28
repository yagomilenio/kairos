import { tr } from './i18n';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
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

const toBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error(tr('No se pudo leer el fichero', 'Could not read the file')));
    reader.readAsDataURL(blob);
  });

/** El WebView de Android ignora los enlaces de descarga: se escribe en la caché y se abre «Compartir». */
async function shareBlob(blob: Blob, fileName: string): Promise<void> {
  const { uri } = await Filesystem.writeFile({ path: fileName, data: await toBase64(blob), directory: Directory.Cache });
  try {
    await Share.share({ title: fileName, files: [uri] });
  } catch (e) {
    // cerrar el menú de compartir sin elegir nada no es un fallo
    if (!/cancell?ed/i.test(e instanceof Error ? e.message : String(e))) throw e;
  }
}

/** Guarda un Blob: descarga en el navegador, menú «Compartir» en la app. */
export async function downloadBlob(blob: Blob, fileName: string): Promise<void> {
  if (Capacitor.isNativePlatform()) return shareBlob(blob, fileName);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCsv(bars: readonly Candle[], fileName: string): Promise<void> {
  return downloadBlob(new Blob([candlesToCsv(bars)], { type: 'text/csv;charset=utf-8' }), fileName);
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
      if (!blob) return reject(new Error(tr('No se pudo generar el PNG', 'Could not create the PNG')));
      downloadBlob(blob, fileName).then(resolve, reject);
    }, 'image/png');
  });
}
