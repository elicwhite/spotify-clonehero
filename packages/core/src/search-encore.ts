import {ChartResponseEncore} from './chartSelection';
import {ChorusUnavailableError} from './chorus-errors';

// https://docs.enchor.us/share/t5o47xcvg9/p/chorus-encore-api-mw9yIWymT0
const API_URL = 'https://api.enchor.us/v1';
const SEARCH_URL = `${API_URL}/search`;
const ADVANCED_SEARCH_URL = `${API_URL}/search/advanced`;

/** Retries after the initial attempt, so at most 4 requests are made. */
export const ENCORE_MAX_RETRIES = 3;
const ENCORE_RETRY_BASE_MS = 1000;

export type EncoreResponse = {
  found: number;
  out_of: number;
  data: ChartResponseEncore[];
};

function delay(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * The wait that a 503 asks for, in milliseconds, or 0 when it names none.
 * Encore sends it as `X-Search-Backoff-Ms` and as `Retry-After` in seconds.
 */
function requestedBackoffMs(response: Response): number {
  const backoffMs = Number(response.headers.get('X-Search-Backoff-Ms'));
  if (Number.isFinite(backoffMs) && backoffMs > 0) return backoffMs;
  const retryAfterSeconds = Number(response.headers.get('Retry-After'));
  if (Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0) {
    return retryAfterSeconds * 1000;
  }
  return 0;
}

/**
 * POSTs to the Encore API, retrying server errors (5xx) and network failures
 * with exponential backoff, and waiting at least as long as a 503 asks.
 * Rate limits (429), other 4xx responses, and 504 are returned as-is so
 * callers can handle them: Encore sends 504 for a search that runs too long,
 * and the same search would run too long again. A request that never
 * succeeds throws a {@link ChorusUnavailableError}.
 */
async function postEncore(url: string, body: Object): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    let response: Response;

    try {
      response = await fetch(url, {
        headers: {
          accept: 'application/json, text/plain, */*',
          'accept-language': 'en-US,en;q=0.9',
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
        method: 'POST',
      });
    } catch (error) {
      if (attempt >= ENCORE_MAX_RETRIES) {
        throw new ChorusUnavailableError(undefined, {cause: error});
      }
      await delay(ENCORE_RETRY_BASE_MS * 2 ** attempt);
      continue;
    }

    if (response.status < 500 || response.status === 504) {
      return response;
    }

    if (attempt >= ENCORE_MAX_RETRIES) {
      throw new ChorusUnavailableError(response.status);
    }

    console.log(
      `Chorus responded ${response.status}, retrying (attempt ${attempt + 1} of ${ENCORE_MAX_RETRIES})`,
    );
    await delay(
      Math.max(
        ENCORE_RETRY_BASE_MS * 2 ** attempt,
        requestedBackoffMs(response),
      ),
    );
  }
}

export async function searchEncore(
  search: string,
  instrument: undefined | null | string,
  page: number = 1,
): Promise<EncoreResponse> {
  const response = await postEncore(SEARCH_URL, {
    search: search,
    page: page,
    instrument: instrument ?? null,
    difficulty: null,
    drumType: null,
    source: 'api',
    ...(instrument === 'drums' ? {drumsReviewed: false} : {}),
  });

  return processResponse(response);
}

async function processResponse(response: Response) {
  if (!response.ok) {
    throw new Error(
      `Search failed with status ${response.status}: ${response.statusText}`,
    );
  }

  const json = await response.json();
  return {
    ...json,
    data: json.data.map((chart: ChartResponseEncore) => ({
      ...chart,
      file: `https://files.enchor.us/${chart.md5}.sng`,
    })),
  };
}

export async function searchAdvanced(options: Object): Promise<EncoreResponse> {
  const response = await fetchAdvanced(options);
  return processResponse(response);
}

/**
 * Advanced search. Every filter is optional, so only the filters a caller
 * passes are sent.
 */
export async function fetchAdvanced(options: Object) {
  return await postEncore(ADVANCED_SEARCH_URL, {
    source: 'api',
    per_page: 250,
    ...options,
  });
}
