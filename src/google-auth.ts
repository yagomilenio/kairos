import { tr } from './i18n';
/**
 * Autorización con Google Identity Services (token implícito, solo en memoria).
 * El token no se guarda en localStorage: al recargar la página hay que volver a pedirlo.
 * El client ID viene de VITE_GOOGLE_CLIENT_ID; sin él, la sincronización no está disponible.
 */

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const GIS_SRC = 'https://accounts.google.com/gsi/client';

interface TokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
}

interface TokenClient {
  requestAccessToken(overrides?: { prompt?: string }): void;
}

interface GoogleOAuth2 {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    callback: (r: TokenResponse) => void;
    error_callback?: (e: { type?: string; message?: string }) => void;
  }): TokenClient;
  revoke(token: string, done?: () => void): void;
}

declare global {
  interface Window {
    google?: { accounts?: { oauth2?: GoogleOAuth2 } };
  }
}

export const clientId = (): string | undefined => import.meta.env.VITE_GOOGLE_CLIENT_ID || undefined;
export const syncAvailable = (): boolean => clientId() !== undefined;

let token: { value: string; expiresAt: number } | null = null;
let loading: Promise<GoogleOAuth2> | null = null;

function loadGis(): Promise<GoogleOAuth2> {
  const ready = window.google?.accounts?.oauth2;
  if (ready) return Promise.resolve(ready);
  loading ??= new Promise<GoogleOAuth2>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = GIS_SRC;
    s.async = true;
    s.onload = () => {
      const o = window.google?.accounts?.oauth2;
      if (o) resolve(o);
      else {
        loading = null;
        s.remove();
        reject(new Error(tr('Google Identity Services no se inicializó', 'Google Identity Services did not initialise')));
      }
    };
    s.onerror = () => {
      loading = null;
      reject(new Error(tr('No se pudo cargar Google Identity Services', 'Could not load Google Identity Services')));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/**
 * Carga el script de Google en segundo plano. Hay que llamarla antes del clic: si signIn()
 * tuviera que esperar a la descarga del script, el navegador podría bloquear el popup por
 * haber perdido el gesto del usuario.
 */
export function preloadGis(): void {
  if (syncAvailable()) loadGis().catch(() => {});
}

/** Pide un token (abre el popup de Google). Debe llamarse desde un gesto del usuario. */
export async function signIn(): Promise<void> {
  const id = clientId();
  if (!id) throw new Error(tr('Falta VITE_GOOGLE_CLIENT_ID', 'VITE_GOOGLE_CLIENT_ID is missing'));
  const oauth = await loadGis();
  await new Promise<void>((resolve, reject) => {
    const client = oauth.initTokenClient({
      client_id: id,
      scope: DRIVE_SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) {
          reject(new Error(r.error_description || r.error || tr('Autorización rechazada', 'Authorisation denied')));
          return;
        }
        const secs = Number(r.expires_in);
        token = { value: r.access_token, expiresAt: Date.now() + (Number.isFinite(secs) ? secs : 3600) * 1000 };
        resolve();
      },
      error_callback: (e) => reject(new Error(e.message || e.type || tr('Autorización cancelada', 'Authorisation cancelled'))),
    });
    client.requestAccessToken();
  });
}

/** Token vigente (con 30 s de margen) o excepción si hay que volver a iniciar sesión. */
export function getToken(): string {
  if (!token || Date.now() > token.expiresAt - 30_000) {
    token = null;
    throw new Error(tr('Sesión de Google caducada', 'Google session expired'));
  }
  return token.value;
}

export const isSignedIn = (): boolean => token !== null && Date.now() <= token.expiresAt - 30_000;

/** Olvida el token sin revocarlo; se usa cuando Drive lo rechaza (401) antes de que caduque. */
export function invalidateToken(): void {
  token = null;
}

export function signOut(): void {
  const t = token?.value;
  token = null;
  if (t) window.google?.accounts?.oauth2?.revoke(t);
}
