'use client';

import {
  IHandleErrors,
  IValidateResponses,
  SpotifyApi,
} from '@spotify/web-api-ts-sdk';
import {ProtectedAccessToken} from '../spotify-server/tokens';
import ProvidedAccessTokenStrategy from '../spotify-server/ProvidedAccessTokenStrategy';
import {createClient} from '../supabase/client';
import {getAuthCallbackUrl} from '../supabase/auth-callback-url';

export class RateLimitError extends Error {
  public status: number;
  public retryAfter: number;

  constructor(message: string, status: number, retryAfter: number) {
    super(message);
    this.name = 'RateLimitError';
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export class SpotifyUnavailableError extends Error {
  constructor() {
    super('Spotify is unavailable in this country');
    this.name = 'SpotifyUnavailableError';
  }
}

/** The token works but was granted without a scope this request needs. Signing
 *  in again with the current `SPOTIFY_SCOPES` fixes it. */
export class SpotifyInsufficientScopeError extends Error {
  constructor(body: string) {
    super(
      `Spotify token is missing a required scope; signing in again grants it. Body: ${body}`,
    );
    this.name = 'SpotifyInsufficientScopeError';
  }
}

export class MyResponseValidator implements IValidateResponses {
  public async validateResponse(response: Response): Promise<void> {
    switch (response.status) {
      case 401:
        throw new Error(
          'Bad or expired token. This can happen if the user revoked a token or the access token has expired. You should re-authenticate the user.',
        );
      case 403:
        const body = await response.text();
        if (body.includes('Spotify is unavailable in this country')) {
          throw new SpotifyUnavailableError();
        }
        if (body.includes('Insufficient client scope')) {
          throw new SpotifyInsufficientScopeError(body);
        }
        throw new Error(
          `Bad OAuth request (wrong consumer key, bad nonce, expired timestamp...). Unfortunately, re-authenticating the user won't help here. Body: ${body}`,
        );
      case 429:
        if (!response.headers.get('Retry-After')) {
          // This is a bug in Spotify's API. This header is missing from Access-Control-Expose-Headers
          // for this request
          // https://community.spotify.com/t5/Spotify-for-Developers/retry-after-header-not-accessible-in-web-app/td-p/5433144
        }
        const retryAfterHeader = response.headers.get('Retry-After') ?? '5';

        throw new RateLimitError(
          'The app has exceeded its rate limits.',
          429,
          parseInt(retryAfterHeader, 10),
        );
      default:
        if (!response.status.toString().startsWith('20')) {
          const body = await response.text();
          throw new Error(
            `Unrecognised response code: ${response.status} - ${response.statusText}. Body: ${body}`,
          );
        }
    }
  }
}

export class MyErrorHandler implements IHandleErrors {
  public async handleErrors(error: any): Promise<boolean> {
    if (error.message.includes('Bad or expired token')) {
      const supabase = createClient();
      await supabase.auth.signInWithOAuth({
        provider: 'spotify',
        options: {redirectTo: getAuthCallbackUrl()},
      });
      return true;
    }

    return false;
  }
}

async function fetchAccessToken(): Promise<ProtectedAccessToken | null> {
  const resp = await fetch('/api/spotify/access-token', {cache: 'no-store'});
  if (resp.status === 401) {
    return null;
  }
  if (!resp.ok) {
    throw new Error(
      `Spotify access token request failed with status ${resp.status}`,
    );
  }
  const json = await resp.json();
  return json as ProtectedAccessToken;
}

let cachedSharedSdk: SpotifyApi | null = null;

export async function getSpotifySdk(): Promise<SpotifyApi | null> {
  if (cachedSharedSdk) {
    return cachedSharedSdk;
  }
  const maybeAccessToken = await fetchAccessToken();

  if (!maybeAccessToken) {
    return null;
  }

  const strategy = new ProvidedAccessTokenStrategy(
    maybeAccessToken,
    async () => {
      console.log('Refreshing Spotify access token!');
      const token = await fetchAccessToken();

      if (!token) {
        throw new Error('Failed to refresh Spotify access token');
      }

      return token;
    },
  );

  cachedSharedSdk = new SpotifyApi(strategy, {
    responseValidator: new MyResponseValidator(),
    errorHandler: new MyErrorHandler(),
  });

  return cachedSharedSdk;
}
