import { createApiServer } from '../../services/api/src/node';
import { netlifyEnv } from '../env';

export default createApiServer(netlifyEnv(), { clientHeader: 'x-nf-client-connection-ip' }).server;

// Fráncfort porque Binance rechaza las IP de EE. UU.; una sola instancia porque límites y caché van en memoria.
export const config = { region: 'fra', scale: { max: 1 } };
