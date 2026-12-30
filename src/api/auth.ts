import { osmAuth, OSMAuthError } from 'osm-auth';
import type { OsmUser } from '../types/surveillance';

export const DEFAULT_OSM_API_URL = 'https://master.apis.dev.openstreetmap.org';

let authInstance: osmAuth | null = null;
let authConfigKey = '';
let inflightCallbackPromise: Promise<{ handled: boolean; error?: string }> | null = null;

export function getOsmApiUrl(): string {
  const configured = import.meta.env.VITE_OSM_API_URL?.trim();
  if (!configured) {
    return DEFAULT_OSM_API_URL;
  }
  return configured.replace(/\/+$/, '');
}

export function isDevSandbox(): boolean {
  return getOsmApiUrl().includes('dev.openstreetmap.org');
}

export function getOAuthBaseUrl(): string {
  return isDevSandbox() ? getOsmApiUrl() : 'https://www.openstreetmap.org';
}

export function isAuthConfigured(): boolean {
  return Boolean(import.meta.env.VITE_OSM_CLIENT_ID?.trim());
}

export function getRedirectUri(): string {
  const configured = import.meta.env.VITE_OSM_REDIRECT_URI?.trim();
  if (configured) {
    return configured;
  }
  return `${window.location.origin}${window.location.pathname}`;
}

function getAuthInstance(): osmAuth | null {
  const clientId = import.meta.env.VITE_OSM_CLIENT_ID?.trim();
  if (!clientId) {
    return null;
  }

  const oauthUrl = getOAuthBaseUrl();
  const apiUrl = getOsmApiUrl();
  const redirectUri = getRedirectUri();
  const key = `${oauthUrl}|${apiUrl}|${clientId}|${redirectUri}`;

  if (authInstance && authConfigKey === key) {
    return authInstance;
  }

  authInstance = new osmAuth({
    url: oauthUrl,
    apiUrl,
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: 'read_prefs write_api',
    singlepage: true,
    auto: false,
  });
  authConfigKey = key;
  return authInstance;
}

function requireAuthInstance(): osmAuth {
  const auth = getAuthInstance();
  if (!auth) {
    throw new Error(
      'OpenStreetMap OAuth is not configured. Set VITE_OSM_CLIENT_ID to enable editing.',
    );
  }
  return auth;
}

function cleanOAuthQueryParams(): void {
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`);
}

function formatAuthError(error: unknown): string {
  if (error instanceof OSMAuthError) {
    return error.message || `OSM authentication error (${error.code})`;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

export function isAuthenticated(): boolean {
  const auth = getAuthInstance();
  return auth ? auth.authenticated() : false;
}

export async function login(): Promise<void> {
  const auth = requireAuthInstance();
  try {
    await auth.authenticateAsync();
  } catch (error) {
    throw new Error(formatAuthError(error), { cause: error });
  }
}

export function logout(): void {
  const auth = getAuthInstance();
  auth?.logout();
}

export function completeAuthCallbackIfPresent(): Promise<{
  handled: boolean;
  error?: string;
}> {
  if (inflightCallbackPromise) {
    return inflightCallbackPromise;
  }

  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const oauthError = params.get('error');

  if (code === null && oauthError === null) {
    return Promise.resolve({ handled: false });
  }

  if (oauthError !== null) {
    const description = params.get('error_description');
    cleanOAuthQueryParams();
    return Promise.resolve({
      handled: true,
      error: description || oauthError,
    });
  }

  const state = params.get('state') ?? undefined;
  const auth = getAuthInstance();
  if (!auth) {
    cleanOAuthQueryParams();
    return Promise.resolve({
      handled: true,
      error: 'OpenStreetMap OAuth is not configured. Set VITE_OSM_CLIENT_ID to complete login.',
    });
  }

  // Deduplicate single-use PKCE code exchange (e.g. React 19 StrictMode double mount).
  inflightCallbackPromise = (async () => {
    try {
      await new Promise<void>((resolve, reject) => {
        auth.bootstrapToken(
          code ?? '',
          (err) => {
            if (err) {
              reject(err);
            } else {
              resolve();
            }
          },
          state,
        );
      });
      return { handled: true };
    } catch (error) {
      return {
        handled: true,
        error: formatAuthError(error),
      };
    } finally {
      cleanOAuthQueryParams();
      inflightCallbackPromise = null;
    }
  })();

  return inflightCallbackPromise;
}

export async function authenticatedRequest(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: string,
  contentType = 'text/xml; charset=utf-8',
): Promise<string> {
  const auth = requireAuthInstance();
  if (!auth.authenticated()) {
    throw new Error('You must sign in with OpenStreetMap before making changes.');
  }

  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers['Content-Type'] = contentType;
  }

  let response: Response;
  try {
    response = await auth.fetch(`${getOsmApiUrl()}${path}`, {
      method,
      headers,
      body,
    });
  } catch (error) {
    if (error instanceof OSMAuthError) {
      throw new Error(formatAuthError(error), { cause: error });
    }
    throw error;
  }

  const responseText = await response.text();
  if (!response.ok) {
    const detail = responseText.trim();
    throw new Error(
      `OSM API ${method} ${path} failed with HTTP ${response.status}${detail ? `: ${detail}` : ''}`,
    );
  }

  return responseText;
}

export async function fetchCurrentUser(): Promise<OsmUser | null> {
  const xmlText = await authenticatedRequest('GET', '/api/0.6/user/details');
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  const userEl = doc.querySelector('user');
  if (!userEl) {
    return null;
  }

  const id = userEl.getAttribute('id')?.trim();
  const displayName = userEl.getAttribute('display_name')?.trim();
  if (!id || !displayName) {
    return null;
  }

  return { id, displayName };
}
