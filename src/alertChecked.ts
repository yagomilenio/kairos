import type { PriceAlert } from './alerts';
import { tr } from './i18n';

const when = (ms: number) => new Date(ms).toLocaleString(tr('es-ES', 'en-US'), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Última comprobación de una alerta activa; la del servidor aparte, porque su cupo se agota antes. */
export function checkedText(a: PriceAlert): string {
  const local = a.checkedAt === undefined ? tr('Sin comprobar todavía', 'Not checked yet') : `${tr('Comprobada', 'Checked')}: ${when(a.checkedAt)}`;
  return a.serverCheckedAt === undefined ? local : `${local} · ${tr('servidor', 'server')}: ${when(a.serverCheckedAt)}`;
}
