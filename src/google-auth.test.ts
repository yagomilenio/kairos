import { afterEach, describe, expect, it, vi } from 'vitest';
import { isSignedIn, signIn, signOut } from './google-auth';

describe('signOut', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('revoca el token y deja la sesión cerrada', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'id-de-prueba');
    const revoke = vi.fn();
    const initTokenClient = (config: { callback: (r: { access_token: string }) => void }) => ({
      requestAccessToken: () => config.callback({ access_token: 'abc' }),
    });
    vi.stubGlobal('window', { google: { accounts: { oauth2: { initTokenClient, revoke } } } });
    await signIn();
    expect(isSignedIn()).toBe(true);
    signOut();
    expect(revoke).toHaveBeenCalledWith('abc');
    expect(isSignedIn()).toBe(false);
  });
});

describe('carga de Google Identity Services', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('si el script carga sin inicializar, se puede reintentar', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'id-de-prueba');
    const scripts: { onload?: () => void }[] = [];
    vi.stubGlobal('window', {});
    vi.stubGlobal('document', {
      createElement: () => ({ remove: () => undefined }),
      head: { appendChild: (s: { onload?: () => void }) => void scripts.push(s) },
    });
    const auth = await import('./google-auth');
    for (const intento of [1, 2]) {
      const done = expect(auth.signIn()).rejects.toThrow('no se inicializó');
      expect(scripts).toHaveLength(intento);
      scripts[intento - 1].onload!();
      await done;
    }
  });
});
