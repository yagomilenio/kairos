/** Textos del asistente «Conecta tus datos», en el idioma del dispositivo. */
import type { CheckResult, Provider } from './keyCheck';

export type Lang = 'es' | 'en';

export const deviceLang = (): Lang => (navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en');

interface ProviderText {
  title: string;
  about: string;
  link: string;
  url: string;
  steps: string[];
  field: string;
  save: string;
  saved: (tail: string) => string;
}

interface Text {
  heading: string;
  intro: string;
  check: string;
  checking: string;
  change: string;
  cancel: string;
  remove: string;
  confirmRemove: string;
  missing: string;
  saveFailed: string;
  local: string;
  results: Record<CheckResult, string>;
  providers: Record<Provider, ProviderText>;
}

export const TEXT: Record<Lang, Text> = {
  es: {
    heading: 'Conecta tus datos',
    intro: 'Las criptomonedas funcionan sin configurar nada. Para las acciones, cada persona usa su propia clave del proveedor.',
    check: 'Probar',
    checking: 'Probando…',
    change: 'Cambiar clave',
    cancel: 'Cancelar',
    remove: 'Borrar',
    confirmRemove: 'Confirmar borrado',
    missing: 'Sin configurar.',
    saveFailed: 'No se pudo guardar la clave en este dispositivo.',
    local: 'Las claves se guardan solo en este dispositivo.',
    results: {
      ok: 'La clave funciona.',
      bad: 'El proveedor no reconoce la clave. Cópiala de nuevo entera.',
      limit: 'El cupo está agotado, así que no se puede comprobar ahora. La clave puede ser buena.',
      offline: 'No se ha podido conectar con el proveedor. Revisa la conexión.',
      provider: 'El proveedor ha respondido algo inesperado. Prueba más tarde.',
      format: 'Eso no parece una clave: sin espacios ni enlaces, y de 8 caracteres como mínimo.',
      unverifiable: 'Este proveedor no permite comprobar la clave: acepta cualquiera. Revisa que la hayas copiado entera.',
    },
    providers: {
      twelvedata: {
        title: 'Acciones de EE. UU. (Twelve Data)',
        about: 'Precios y gráficas. El plan gratuito admite 8 peticiones por minuto y 800 al día.',
        link: 'twelvedata.com',
        url: 'https://twelvedata.com/pricing',
        steps: ['Crea una cuenta (plan Basic, gratuito).', 'Entra en tu panel y abre la sección «API keys».', 'Copia la clave, pégala aquí y pulsa Guardar.'],
        field: 'Clave de Twelve Data',
        save: 'Guardar',
        saved: (tail) => `Clave de Twelve Data guardada (termina en ${tail}).`,
      },
      alphavantage: {
        title: 'Toronto (TSX): cierres (Alpha Vantage)',
        about: 'Solo cierres diarios, semanales y mensuales. El plan gratuito admite 25 peticiones al día.',
        link: 'alphavantage.co',
        url: 'https://www.alphavantage.co/support/#api-key',
        steps: ['Rellena el formulario para pedir una clave gratuita.', 'Copia la clave, pégala aquí y guárdala.'],
        field: 'Clave de Alpha Vantage',
        save: 'Guardar clave de Alpha Vantage',
        saved: (tail) => `Clave de Alpha Vantage guardada (termina en ${tail}).`,
      },
      eodhd: {
        title: 'Toronto (TSX): precio con retraso (EODHD)',
        about: 'Precio en Favoritos, alertas y widget; las gráficas no la usan. El plan gratuito admite 20 consultas al día.',
        link: 'eodhd.com',
        url: 'https://eodhd.com',
        steps: ['Crea una cuenta gratuita.', 'Copia la clave de API de tu panel, pégala aquí y guárdala.'],
        field: 'Clave de EODHD',
        save: 'Guardar clave de EODHD',
        saved: (tail) => `Clave de EODHD guardada (termina en ${tail}).`,
      },
    },
  },
  en: {
    heading: 'Connect your data',
    intro: 'Crypto works with no setup. For stocks, each person uses their own key from the provider.',
    check: 'Test',
    checking: 'Testing…',
    change: 'Change key',
    cancel: 'Cancel',
    remove: 'Delete',
    confirmRemove: 'Confirm delete',
    missing: 'Not set up.',
    saveFailed: 'The key could not be saved on this device.',
    local: 'Keys are stored only on this device.',
    results: {
      ok: 'The key works.',
      bad: 'The provider does not recognise this key. Copy the whole key again.',
      limit: 'The quota is used up, so the key cannot be tested now. It may still be valid.',
      offline: 'Could not reach the provider. Check your connection.',
      provider: 'The provider sent an unexpected reply. Try again later.',
      format: 'That does not look like a key: no spaces or links, and at least 8 characters.',
      unverifiable: 'This provider cannot test keys: it accepts any value. Check that you copied all of it.',
    },
    providers: {
      twelvedata: {
        title: 'US stocks (Twelve Data)',
        about: 'Prices and charts. The free plan allows 8 requests per minute and 800 per day.',
        link: 'twelvedata.com',
        url: 'https://twelvedata.com/pricing',
        steps: ['Create an account (free Basic plan).', 'Open the “API keys” section of your dashboard.', 'Copy the key, paste it here and press Save.'],
        field: 'Twelve Data key',
        save: 'Save',
        saved: (tail) => `Twelve Data key saved (ends in ${tail}).`,
      },
      alphavantage: {
        title: 'Toronto (TSX): closing prices (Alpha Vantage)',
        about: 'Daily, weekly and monthly closes only. The free plan allows 25 requests per day.',
        link: 'alphavantage.co',
        url: 'https://www.alphavantage.co/support/#api-key',
        steps: ['Fill in the form to request a free key.', 'Copy the key, paste it here and save it.'],
        field: 'Alpha Vantage key',
        save: 'Save Alpha Vantage key',
        saved: (tail) => `Alpha Vantage key saved (ends in ${tail}).`,
      },
      eodhd: {
        title: 'Toronto (TSX): delayed price (EODHD)',
        about: 'Price in Favourites, alerts and widget; charts do not use it. The free plan allows 20 requests per day.',
        link: 'eodhd.com',
        url: 'https://eodhd.com',
        steps: ['Create a free account.', 'Copy the API key from your dashboard, paste it here and save it.'],
        field: 'EODHD key',
        save: 'Save EODHD key',
        saved: (tail) => `EODHD key saved (ends in ${tail}).`,
      },
    },
  },
};
