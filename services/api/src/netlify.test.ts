import { describe, expect, it } from 'vitest';
import { netlifyEnv } from '../../../netlify/env';

const db = { TURSO_DATABASE_URL: 'libsql://demo.turso.io', TURSO_AUTH_TOKEN: 't' };

describe('netlifyEnv', () => {
  it('exige la base de datos', () => {
    expect(() => netlifyEnv({})).toThrow('TURSO_DATABASE_URL');
    expect(() => netlifyEnv({ TURSO_DATABASE_URL: db.TURSO_DATABASE_URL })).toThrow('TURSO_AUTH_TOKEN');
  });

  it('admite la app Android por defecto y respeta CORS_ORIGINS', () => {
    expect(netlifyEnv(db).CORS_ORIGINS).toBe('https://localhost');
    expect(netlifyEnv({ ...db, CORS_ORIGINS: 'https://kairos.example' }).CORS_ORIGINS).toBe('https://kairos.example');
  });

  it('no guarda las alertas en un archivo', () => {
    expect(netlifyEnv({ ...db, ALERTS_FILE: 'alerts.json' }).ALERTS_FILE).toBeUndefined();
  });
});
