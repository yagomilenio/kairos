import { describe, expect, it } from 'vitest';
import { netlifyEnv } from '../../../netlify/env';

describe('netlifyEnv', () => {
  it('admite la app Android por defecto y respeta CORS_ORIGINS', () => {
    expect(netlifyEnv({}).CORS_ORIGINS).toBe('https://localhost');
    expect(netlifyEnv({ CORS_ORIGINS: 'https://kairos.example' }).CORS_ORIGINS).toBe('https://kairos.example');
  });
});
