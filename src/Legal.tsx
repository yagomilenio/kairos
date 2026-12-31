import { lang, tr } from './i18n';
import { useState } from 'react';

/** Privacidad y condiciones. El mismo contenido está en PRIVACY.md: cambiar los dos a la vez. */
export function Legal() {
  const [licenses, setLicenses] = useState('');
  // dentro de la app un enlace a un fichero propio sustituiría la interfaz por texto plano
  const load = () =>
    void fetch('./licencias.txt')
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then(setLicenses)
      .catch(() => setLicenses(tr('No se han podido cargar las licencias.', 'Could not load the licences.')));
  if (lang === 'en')
    return (
      <details className="legal">
        <summary>Privacy and terms</summary>
        <h4>Privacy</h4>
        <p>
          Kairos has no accounts, advertising or analytics, and works without a server of its own. If the version you use was built with an optional backend, active alerts (symbol, direction and price) are sent to that server with a random device identifier, and stock data is requested from it. The watchlist, settings, drawings, alerts and
          keys are stored on this device. On Android, the system backup may include them, except the keys,
          which are stored separately and left out. A key saved with an earlier version may still be included until the app
          manages to move it.
        </p>
        <p>To work, the app connects directly to these third parties, which receive your IP address and the data listed below:</p>
        <ul>
          <li>Binance and CoinGecko: the crypto data you look up.</li>
          <li>Twelve Data and Alpha Vantage: the symbols you look up and your key, only if you save it.</li>
          <li>EODHD: the symbols from Switzerland, Norway, Australia, Mexico, China, South Korea, Taiwan, Argentina, Chile and Peru (and, on Android, Toronto) you look up and your key, only if you save it. Requests for those ten markets go through the backend relay, which forwards the key and does not store it on disk.</li>
          <li>MansaAPI (African exchanges), through the backend relay: what you search for and your key, only if you save it. The relay forwards the key and does not store it on disk.</li>
          <li>SAHMK (Saudi Arabia), through the backend relay: the symbols or searches and your key, only if you save it. The relay forwards the key and does not store it on disk.</li>
          <li>Sparcero (EU and UK), through the backend relay: the symbols or searches and your key, only if you save it. The relay forwards the key and does not store it on disk.</li>
          <li>IndianAPI (India), through the backend relay: the symbols or searches and your key, only if you save it. The relay forwards the key and does not store it on disk.</li>
          <li>oanor (United Arab Emirates, South Africa, Hong Kong and New Zealand), through the backend relay: the symbols or searches and your key, only if you save it. The relay forwards the key and does not store it on disk.</li>
          <li>J-Quants (Japan): the symbols you look up and your key, only if you save it. It is not a direct connection: they go through the app server, which forwards them to J-Quants without storing them on disk.</li>
          <li>TradingView: the Spanish stock screener, embedded from its website, with its own cookies and terms.</li>
          <li>GitHub: the Android app checks for a new version and downloads the update from there.</li>
          <li>
            Google: only if sync is set up. Settings and drawings are saved in a private app folder in your
            Drive; keys are not uploaded.
          </li>
        </ul>
        <p>Whoever hosts the website may log visits under their own terms.</p>
        <p>To delete your data, clear the site or app data. The Drive copy is removed from Google Drive settings.</p>
        <details onToggle={(e) => e.currentTarget.open && load()}>
          <summary>Third-party library licences</summary>
          <pre>{licenses || 'Loading…'}</pre>
        </details>
        <h4>Terms</h4>
        <p>
          Data, indicators and alerts are for guidance only, may contain errors or delays and are not investment
          advice. Alerts may not arrive. The app is provided as is, without warranty. Each provider has its own
          terms and limits, and its keys are personal.
        </p>
        <p>
          Questions or problems:{' '}
          <a href="https://github.com/yagomilenio/kairos/issues" target="_blank" rel="noreferrer">
            Project on GitHub
          </a>
          . Do not post keys or personal data there.
        </p>
      </details>
    );
  return (
    <details className="legal">
      <summary>Privacidad y condiciones</summary>
      <h4>Privacidad</h4>
      <p>
        Kairos no tiene cuentas, publicidad ni analítica, y funciona sin servidor propio. Si la versión que usas se ha compilado con un backend opcional, las alertas activas (símbolo, dirección y precio) se envían a ese servidor con un identificador aleatorio del dispositivo, y las acciones se le piden a él. La watchlist, los ajustes, los dibujos, las alertas y
        las claves se guardan en este dispositivo. En Android, la copia de seguridad del sistema puede incluirlos, salvo las claves,
        que se guardan aparte y quedan fuera. Una clave guardada con una versión anterior puede seguir incluida hasta que la app
        consiga trasladarla.
      </p>
      <p>Para funcionar, la app se conecta directamente con estos terceros, que reciben tu dirección IP y lo que se indica:</p>
      <ul>
        <li>Binance y CoinGecko: los datos de cripto que se consultan.</li>
        <li>Twelve Data y Alpha Vantage: los símbolos consultados y tu clave, solo si la guardas.</li>
        <li>EODHD: los símbolos de Suiza, Noruega, Australia, México, China, Corea, Taiwán, Argentina, Chile y Perú (y, en Android, los de Toronto) consultados y tu clave, solo si la guardas. Las consultas de esos diez mercados pasan por el relé del backend, que reenvía la clave y no la guarda en disco.</li>
        <li>MansaAPI (bolsas africanas), a través del relé del backend: lo que buscas y tu clave, solo si la guardas. El relé reenvía la clave y no la guarda en disco.</li>
        <li>SAHMK (Arabia Saudí), a través del relé del backend: los símbolos o búsquedas y tu clave, solo si la guardas. El relé reenvía la clave y no la guarda en disco.</li>
        <li>Sparcero (UE y Reino Unido), a través del relé del backend: los símbolos o búsquedas y tu clave, solo si la guardas. El relé reenvía la clave y no la guarda en disco.</li>
        <li>IndianAPI (India), a través del relé del backend: los símbolos o búsquedas y tu clave, solo si la guardas. El relé reenvía la clave y no la guarda en disco.</li>
        <li>oanor (Emiratos, Sudáfrica, Hong Kong y Nueva Zelanda), a través del relé del backend: los símbolos o búsquedas y tu clave, solo si la guardas. El relé reenvía la clave y no la guarda en disco.</li>
        <li>J-Quants (Japón): los símbolos consultados y tu clave, solo si la guardas. No se conecta directamente: pasan por el servidor de la app, que los reenvía a J-Quants sin guardarlos en disco.</li>
        <li>TradingView: el screener de España, incrustado desde su web, con sus propias cookies y condiciones.</li>
        <li>GitHub: la app de Android consulta si hay una versión nueva y descarga de ahí la actualización.</li>
        <li>
          Google: solo si la sincronización está configurada. Se guardan los ajustes y los dibujos en una carpeta privada de la
          app en tu Drive; las claves no se suben.
        </li>
      </ul>
      <p>Quien aloje la web puede registrar las visitas según sus propias condiciones.</p>
      <p>Para borrar tus datos, borra los del sitio o la app. La copia de Drive se elimina desde los ajustes de Google Drive.</p>
      <details onToggle={(e) => e.currentTarget.open && load()}>
        <summary>Licencias de las bibliotecas de terceros</summary>
        <pre>{licenses || 'Cargando…'}</pre>
      </details>
      <h4>Condiciones</h4>
      <p>
        Los datos, indicadores y alertas son orientativos, pueden tener errores o retrasos y no son una recomendación de
        inversión. Las alertas pueden no llegar. La app se ofrece tal cual, sin garantías. Cada proveedor tiene sus propias
        condiciones y límites, y sus claves son personales.
      </p>
      <p>
        Dudas o problemas:{' '}
        <a href="https://github.com/yagomilenio/kairos/issues" target="_blank" rel="noreferrer">
          GitHub del proyecto
        </a>
        . No publiques ahí claves ni datos personales.
      </p>
    </details>
  );
}
