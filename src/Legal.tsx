import { useState } from 'react';

/** Privacidad y condiciones. El mismo contenido está en PRIVACY.md: cambiar los dos a la vez. */
export function Legal() {
  const [licenses, setLicenses] = useState('');
  // dentro de la app un enlace a un fichero propio sustituiría la interfaz por texto plano
  const load = () =>
    void fetch('./licencias.txt')
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then(setLicenses)
      .catch(() => setLicenses('No se han podido cargar las licencias.'));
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
        <li>EODHD (solo la app de Android): los símbolos de Toronto consultados y tu clave, solo si la guardas.</li>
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
