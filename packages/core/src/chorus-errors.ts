export const CHORUS_UNAVAILABLE_MESSAGE =
  'Failed to fetch charts from Chorus, try again later';

/**
 * Thrown when the Chorus/Encore API is unreachable or keeps answering with a
 * server error after every retry. This is an outage on their side, not a bug
 * in this app, so callers surface it to the user and skip error reporting.
 */
export class ChorusUnavailableError extends Error {
  readonly status: number | undefined;

  constructor(status?: number, options?: {cause?: unknown}) {
    super(CHORUS_UNAVAILABLE_MESSAGE, options);
    this.name = 'ChorusUnavailableError';
    this.status = status;
  }
}

export function isChorusUnavailableError(error: unknown): boolean {
  return (
    error instanceof ChorusUnavailableError ||
    (error instanceof Error && error.name === 'ChorusUnavailableError')
  );
}

/**
 * Thrown when Encore answers with an error that a retry will not fix: a 4xx,
 * which usually means the API no longer accepts a request this app sends, or
 * a 504, a search that ran too long. Unlike an outage, this is ours to fix,
 * so the message carries Encore's own explanation for the error report.
 */
export class ChorusResponseError extends Error {
  readonly status: number;

  constructor(status: number, detail: string) {
    super(`Chorus responded ${status}${detail ? `: ${detail}` : ''}`);
    this.name = 'ChorusResponseError';
    this.status = status;
  }
}

/** A {@link ChorusResponseError} with the reason Encore gave in its body. */
export async function chorusResponseError(
  response: Response,
): Promise<ChorusResponseError> {
  let detail = response.statusText;
  try {
    const text = await response.text();
    try {
      const message: unknown = JSON.parse(text)?.message;
      detail = Array.isArray(message) ? message.join('; ') : String(message);
    } catch {
      detail = text;
    }
  } catch {
    // The status alone still says what failed.
  }
  return new ChorusResponseError(response.status, detail.slice(0, 300));
}
