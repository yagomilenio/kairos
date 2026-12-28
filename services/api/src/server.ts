import { startAlertChecks } from './alerts';
import { positiveInt } from './http';
import { createApiServer } from './node';

const env = process.env;
const { server, adapters, alerts } = createApiServer(env);
startAlertChecks(alerts, new Map(adapters.map((a) => [a.id, a])), positiveInt(env, 'ALERTS_CHECK_SECONDS', 0));

// Solo local salvo que se pida otra cosa con HOST.
const host = env.HOST ?? '127.0.0.1';
const port = positiveInt(env, 'PORT', 8787);
server.listen(port, host, () => console.log(`Kairos API en http://${host}:${port}`));
