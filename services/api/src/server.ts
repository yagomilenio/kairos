import { positiveInt } from './http';
import { createApiServer } from './node';

const env = process.env;
const { server } = createApiServer(env);

// Solo local salvo que se pida otra cosa con HOST.
const host = env.HOST ?? '127.0.0.1';
const port = positiveInt(env, 'PORT', 8787);
server.listen(port, host, () => console.log(`Kairos API en http://${host}:${port}`));
