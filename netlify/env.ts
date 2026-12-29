import type { Env } from '../services/api/src/http';

/** Variables de Netlify, con lo que aquí es obligatorio o cambia respecto al arranque local. */
export function netlifyEnv(env: Env = process.env): Env {
  // https://localhost es el origen de la app Android.
  return { ...env, CORS_ORIGINS: env.CORS_ORIGINS || 'https://localhost' };
}
