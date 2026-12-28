import type { Env } from '../services/api/src/http';

/** Variables de Netlify, con lo que aquí es obligatorio o cambia respecto al arranque local. */
export function netlifyEnv(env: Env = process.env): Env {
  // Sin base de datos las alertas se perderían cada vez que el servidor se duerme.
  if (!env.TURSO_DATABASE_URL || !env.TURSO_AUTH_TOKEN) throw new Error('Faltan TURSO_DATABASE_URL y TURSO_AUTH_TOKEN');
  // https://localhost es el origen de la app Android.
  return { ...env, CORS_ORIGINS: env.CORS_ORIGINS || 'https://localhost', ALERTS_FILE: undefined };
}
