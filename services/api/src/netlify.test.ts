import { describe, expect, it } from 'vitest';
import { netlifyEnv } from '../../../netlify/env';
import api from '../../../netlify/functions/api';

describe('netlifyEnv', () => {
  it('admite la app Android por defecto y respeta CORS_ORIGINS', () => {
    expect(netlifyEnv({}).CORS_ORIGINS).toBe('https://localhost');
    expect(netlifyEnv({ CORS_ORIGINS: 'https://kairos.example' }).CORS_ORIGINS).toBe('https://kairos.example');
  });
});

describe('Function de Netlify', () => {
  it('sirve la API con CORS para la app Android', async () => {
    const request = new Request('https://kairos.example/health', { headers: { origin: 'https://localhost' } });
    const response = await api(request, { ip: '203.0.113.1' });
    expect(await response.json()).toEqual({ status: 'ok' });
    expect(response.headers.get('access-control-allow-origin')).toBe('https://localhost');
  });
});
