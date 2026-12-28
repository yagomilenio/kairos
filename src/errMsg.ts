import { lang, tr, type Lang } from './i18n';
// fetch sin red lanza un TypeError en inglés, distinto en cada motor
const NETWORK = /failed to fetch|networkerror|load failed/i;

// El servidor responde en español. Se traduce por el texto: varios mensajes comparten code.
const SERVER: [RegExp, string][] = [
  [/^Demasiadas peticiones, prueba en un minuto$/, 'Too many requests, try again in a minute'],
  [/^Token de dispositivo no válido$/, 'Invalid device token'],
  [/^No se admiten más dispositivos$/, 'No more devices are accepted'],
  [/^Máximo de (\d+) alertas$/, 'Maximum of $1 alerts'],
  [/^No se admiten más alertas$/, 'No more alerts are accepted'],
  [/^No se pudieron guardar las alertas$/, 'Could not save the alerts'],
  [/^No existe esa alerta$/, 'That alert does not exist'],
  [/^No hay proveedores$/, 'No providers available'],
  [/^Ruta desconocida$/, 'Unknown route'],
  [/^Error interno$/, 'Internal error'],
  [/^Parámetro (\w+) no válido$/, 'Invalid $1 parameter'],
  [/^Proveedor no válido$/, 'Invalid provider'],
  [/^Símbolo no válido$/, 'Invalid symbol'],
  [/^Dirección no válida$/, 'Invalid direction'],
  [/^Precio no válido$/, 'Invalid price'],
  [/^Id de CoinGecko no válido$/, 'Invalid CoinGecko id'],
  [/^CoinGecko no ofrece velas: usa binance$/, 'CoinGecko has no candles: use binance'],
  [/^Símbolo de acción no válido: usa el prefijo de su mercado, como US: o ES:$/, 'Invalid stock symbol: use its market prefix, such as US: or ES:'],
  [/^Símbolo de cripto no válido$/, 'Invalid crypto symbol'],
  [/^Alpha Vantage solo sirve símbolos CA:$/, 'Alpha Vantage only serves CA: symbols'],
  [/^EODHD: se esperaba un símbolo (.+)$/, 'EODHD: expected a $1 symbol'],
  [/^El plan gratuito de EODHD no incluye intradía: solo 1d, 1w, 1M y 1y$/, 'The free EODHD plan has no intraday data: only 1d, 1w, 1M and 1y'],
  [/^(.+) no ofrece velas de (\w+)$/, '$1 has no $2 candles'],
  [/^(.+) no responde$/, '$1 is not responding'],
  [/^(.+) rechaza la clave del servidor$/, '$1 rejects the server key'],
  [/^El plan de (.+) no incluye este dato$/, 'The $1 plan does not include this data'],
  [/^(.+) no conoce el símbolo$/, '$1 does not know this symbol'],
  [/^Sin cuota de (.+)$/, '$1 quota exhausted'],
  [/^(.+) respondió con un error$/, '$1 returned an error'],
  [/^(.+) respondió (\d+)$/, '$1 responded $2'],
  [/^(.+) devolvió una respuesta no válida$/, '$1 returned an invalid response'],
  [/^(.+) no está configurado en el servidor$/, '$1 is not configured on the server'],
  [/^(.+) no tiene datos (?:para|de) este símbolo$/, '$1 has no data for this symbol'],
  [/^(.+) no tiene precio para este símbolo$/, '$1 has no price for this symbol'],
  [/^(.+) no tiene precios para este símbolo$/, '$1 has no prices for this symbol'],
];

/** Mensaje del servidor en el idioma pedido; lo que no se reconoce queda igual. */
export function serverMsg(message: string, to: Lang = lang): string {
  if (to === 'es') return message;
  const found = SERVER.find(([re]) => re.test(message));
  return found ? message.replace(found[0], found[1]) : message;
}

/** Texto de un error capturado, sea o no un Error. */
export const errMsg = (e: unknown): string => {
  if (e instanceof TypeError && NETWORK.test(e.message)) return tr('Sin conexión. Revisa tu red.', 'No connection. Check your network.');
  return e instanceof Error ? serverMsg(e.message) : String(e);
};
