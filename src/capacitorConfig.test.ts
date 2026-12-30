import { expect, it } from 'vitest';
import config from '../capacitor.config.json';

// El registro de Capacitor escribe en logcat los argumentos de cada llamada nativa, claves de proveedor incluidas.
it('Capacitor no registra las llamadas nativas', () => {
  expect(config.loggingBehavior).toBe('none');
});
